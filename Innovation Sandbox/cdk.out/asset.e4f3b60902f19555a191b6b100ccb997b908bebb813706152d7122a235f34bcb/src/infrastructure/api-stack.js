"use strict";
/**
 * CDK Stack for API Gateway and Lambda integration
 *
 * Requirements: 1.1, 5.1, 6.1
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.SandboxApiStack = void 0;
const cdk = __importStar(require("aws-cdk-lib"));
const apigateway = __importStar(require("aws-cdk-lib/aws-apigateway"));
const lambda = __importStar(require("aws-cdk-lib/aws-lambda"));
const iam = __importStar(require("aws-cdk-lib/aws-iam"));
const dynamodb = __importStar(require("aws-cdk-lib/aws-dynamodb"));
const cognito = __importStar(require("aws-cdk-lib/aws-cognito"));
/**
 * CDK Stack that creates API Gateway REST API and Lambda functions
 * for the Innovation Sandbox system.
 */
class SandboxApiStack extends cdk.Stack {
    api;
    provisionLambda;
    inventoryLambda;
    extensionLambda;
    budgetAlertLambda;
    cleanupLambda;
    requestLambda;
    settingsLambda;
    userLambda;
    scpLambda;
    scpAiLambda;
    courseLambda;
    coursesTable;
    labLambda;
    labsTable;
    labStatusSyncLambda;
    assignmentLambda;
    assignmentsTable;
    usageReportLambda;
    loginTrackingLambda;
    loginsTable;
    constructor(scope, id, props) {
        super(scope, id, props);
        // Create IAM role for Lambda functions with DynamoDB access
        const lambdaRole = new iam.Role(this, 'SandboxLambdaRole', {
            assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
            managedPolicies: [
                iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
            ],
        });
        // Grant DynamoDB permissions
        props.sandboxTable.grantReadWriteData(lambdaRole);
        // Add Organizations permissions for provisioning
        lambdaRole.addToPolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: [
                'organizations:CreateAccount',
                'organizations:DescribeAccount',
                'organizations:MoveAccount',
                'organizations:ListAccounts',
                'organizations:ListAccountsForParent',
            ],
            resources: ['*'],
        }));
        // Add Budgets permissions
        lambdaRole.addToPolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: [
                'budgets:CreateBudget',
                'budgets:ModifyBudget',
                'budgets:ViewBudget',
            ],
            resources: ['*'],
        }));
        // Add SNS permissions for notifications
        if (props.userNotificationTopic) {
            props.userNotificationTopic.grantPublish(lambdaRole);
        }
        if (props.adminNotificationTopic) {
            props.adminNotificationTopic.grantPublish(lambdaRole);
        }
        // Common Lambda environment variables
        const commonEnv = {
            SANDBOX_TABLE_NAME: props.sandboxTable.tableName,
            USER_NOTIFICATION_TOPIC_ARN: props.userNotificationTopic?.topicArn ?? '',
            ADMIN_NOTIFICATION_TOPIC_ARN: props.adminNotificationTopic?.topicArn ?? '',
        };
        // Provision Lambda - POST /sandboxes
        // Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1
        this.provisionLambda = new lambda.Function(this, 'ProvisionHandler', {
            runtime: lambda.Runtime.NODEJS_18_X,
            handler: 'src/handlers/provision-handler.handler',
            code: lambda.Code.fromAsset('dist'),
            role: lambdaRole,
            timeout: cdk.Duration.seconds(60),
            memorySize: 256,
            environment: {
                ...commonEnv,
                ROLE_CREATOR_ARN: props.roleCreatorLambda?.functionArn ?? '',
                AWS_ACCOUNT_ID: cdk.Aws.ACCOUNT_ID,
            },
            description: 'Handles sandbox provisioning requests',
        });
        // Grant permission to invoke role creator
        if (props.roleCreatorLambda) {
            props.roleCreatorLambda.grantInvoke(this.provisionLambda);
        }
        // Inventory Lambda - GET /sandboxes, GET /admin/sandboxes
        // Requirements: 6.1, 6.2, 6.4
        this.inventoryLambda = new lambda.Function(this, 'InventoryHandler', {
            runtime: lambda.Runtime.NODEJS_18_X,
            handler: 'src/handlers/inventory-handler.handler',
            code: lambda.Code.fromAsset('dist'),
            role: lambdaRole,
            timeout: cdk.Duration.seconds(15),
            memorySize: 256,
            environment: commonEnv,
            description: 'Handles sandbox inventory queries',
        });
        // Extension Lambda - POST /sandboxes/{id}/extend
        // Requirements: 5.1, 5.2, 5.3, 5.4
        this.extensionLambda = new lambda.Function(this, 'ExtensionHandler', {
            runtime: lambda.Runtime.NODEJS_18_X,
            handler: 'src/handlers/extension-handler.handler',
            code: lambda.Code.fromAsset('dist'),
            role: lambdaRole,
            timeout: cdk.Duration.seconds(15),
            memorySize: 256,
            environment: commonEnv,
            description: 'Handles lease extension requests',
        });
        // Budget Alert Lambda - SNS trigger
        // Requirements: 2.2, 2.3, 2.5
        this.budgetAlertLambda = new lambda.Function(this, 'BudgetAlertHandler', {
            runtime: lambda.Runtime.NODEJS_18_X,
            handler: 'src/handlers/budget-alert-handler.handler',
            code: lambda.Code.fromAsset('dist'),
            role: lambdaRole,
            timeout: cdk.Duration.seconds(30),
            memorySize: 256,
            environment: commonEnv,
            description: 'Handles budget alert notifications',
        });
        // Cleanup Lambda - EventBridge trigger
        // Requirements: 4.1, 4.2, 4.3, 4.4
        this.cleanupLambda = new lambda.Function(this, 'CleanupHandler', {
            runtime: lambda.Runtime.NODEJS_18_X,
            handler: 'src/handlers/cleanup-handler.handler',
            code: lambda.Code.fromAsset('dist'),
            role: lambdaRole,
            timeout: cdk.Duration.minutes(5),
            memorySize: 512,
            environment: commonEnv,
            description: 'Handles scheduled sandbox cleanup',
        });
        // Request Handler - Approval workflow
        this.requestLambda = new lambda.Function(this, 'RequestHandler', {
            runtime: lambda.Runtime.NODEJS_18_X,
            handler: 'src/handlers/request-handler.handler',
            code: lambda.Code.fromAsset('dist'),
            role: lambdaRole,
            timeout: cdk.Duration.seconds(60),
            memorySize: 256,
            environment: {
                ...commonEnv,
                REQUESTS_TABLE_NAME: props.requestsTable.tableName,
                ROLE_CREATOR_ARN: props.roleCreatorLambda?.functionArn ?? '',
                AWS_ACCOUNT_ID: cdk.Aws.ACCOUNT_ID,
            },
            description: 'Handles sandbox request approval workflow',
        });
        // Grant request handler permissions
        props.requestsTable.grantReadWriteData(this.requestLambda);
        if (props.roleCreatorLambda) {
            props.roleCreatorLambda.grantInvoke(this.requestLambda);
        }
        // Settings Handler - Domain management
        this.settingsLambda = new lambda.Function(this, 'SettingsHandler', {
            runtime: lambda.Runtime.NODEJS_18_X,
            handler: 'src/handlers/settings-handler.handler',
            code: lambda.Code.fromAsset('dist'),
            role: lambdaRole,
            timeout: cdk.Duration.seconds(15),
            memorySize: 256,
            environment: {
                SETTINGS_TABLE_NAME: props.settingsTable.tableName,
            },
            description: 'Handles settings and domain management',
        });
        // Grant settings handler permissions
        props.settingsTable.grantReadWriteData(this.settingsLambda);
        // User Handler - User management (admin)
        this.userLambda = new lambda.Function(this, 'UserHandler', {
            runtime: lambda.Runtime.NODEJS_18_X,
            handler: 'src/handlers/user-handler.handler',
            code: lambda.Code.fromAsset('dist'),
            role: lambdaRole,
            timeout: cdk.Duration.seconds(30),
            memorySize: 256,
            environment: {
                USER_POOL_ID: props.userPoolId ?? '',
            },
            description: 'Handles user management for admins',
        });
        // SCP Template Handler
        this.scpLambda = new lambda.Function(this, 'SCPHandler', {
            runtime: lambda.Runtime.NODEJS_18_X,
            handler: 'src/handlers/scp-handler.handler',
            code: lambda.Code.fromAsset('dist'),
            role: lambdaRole,
            timeout: cdk.Duration.seconds(15),
            memorySize: 256,
            environment: {
                SETTINGS_TABLE_NAME: props.settingsTable.tableName,
            },
            description: 'Handles SCP template management',
        });
        // Grant SCP handler permissions
        props.settingsTable.grantReadWriteData(this.scpLambda);
        // SCP AI Handler - Generate and validate SCPs using Bedrock
        this.scpAiLambda = new lambda.Function(this, 'SCPAIHandler', {
            runtime: lambda.Runtime.NODEJS_18_X,
            handler: 'src/handlers/scp-ai-handler.handler',
            code: lambda.Code.fromAsset('dist'),
            role: lambdaRole,
            timeout: cdk.Duration.seconds(60),
            memorySize: 256,
            description: 'AI-powered SCP generation and validation',
        });
        // Grant Bedrock permissions
        this.scpAiLambda.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['bedrock:InvokeModel'],
            resources: ['arn:aws:bedrock:*::foundation-model/anthropic.claude-3-haiku-20240307-v1:0'],
        }));
        // Create Courses DynamoDB table
        this.coursesTable = new dynamodb.Table(this, 'CoursesTable', {
            tableName: 'SandboxCourses',
            partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
        });
        // Course Handler - Course management
        this.courseLambda = new lambda.Function(this, 'CourseHandler', {
            runtime: lambda.Runtime.NODEJS_18_X,
            handler: 'src/handlers/course-handler.handler',
            code: lambda.Code.fromAsset('dist'),
            role: lambdaRole,
            timeout: cdk.Duration.seconds(120),
            memorySize: 512,
            environment: {
                COURSES_TABLE_NAME: this.coursesTable.tableName,
            },
            description: 'Handles course management and AI generation',
        });
        // Grant Course handler permissions
        this.coursesTable.grantReadWriteData(this.courseLambda);
        this.courseLambda.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['bedrock:InvokeModel'],
            resources: ['arn:aws:bedrock:*::foundation-model/anthropic.claude-3-haiku-20240307-v1:0'],
        }));
        // Create Labs DynamoDB table
        this.labsTable = new dynamodb.Table(this, 'LabsTable', {
            tableName: 'SandboxLabs',
            partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
        });
        // Lab Handler - Lab environment management
        this.labLambda = new lambda.Function(this, 'LabHandler', {
            runtime: lambda.Runtime.NODEJS_18_X,
            handler: 'src/handlers/lab-handler.handler',
            code: lambda.Code.fromAsset('dist'),
            role: lambdaRole,
            timeout: cdk.Duration.seconds(60),
            memorySize: 256,
            environment: {
                LABS_TABLE_NAME: this.labsTable.tableName,
                SANDBOX_TABLE_NAME: props.sandboxTable.tableName,
            },
            description: 'Handles lab environment provisioning in sandboxes',
        });
        // Grant Lab handler permissions
        this.labsTable.grantReadWriteData(this.labLambda);
        props.sandboxTable.grantReadData(this.labLambda);
        this.labLambda.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['sts:AssumeRole'],
            resources: ['arn:aws:iam::*:role/SandboxRole-*'],
        }));
        // Grant EC2 permissions for lab provisioning in current account
        this.labLambda.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: [
                'ec2:RunInstances',
                'ec2:TerminateInstances',
                'ec2:StartInstances',
                'ec2:StopInstances',
                'ec2:DescribeInstances',
                'ec2:DescribeSecurityGroups',
                'ec2:AuthorizeSecurityGroupIngress',
                'ec2:RevokeSecurityGroupIngress',
                'ec2:CreateTags',
                'ec2:DescribeSubnets',
                'ec2:DescribeVpcs',
            ],
            resources: ['*'],
        }));
        // Grant IAM pass role for EC2 instance profile
        this.labLambda.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['iam:PassRole'],
            resources: ['*'],
            conditions: {
                StringEquals: {
                    'iam:PassedToService': 'ec2.amazonaws.com',
                },
            },
        }));
        // Lab Status Sync Lambda - Scheduled sync of EC2 instance status to DynamoDB
        this.labStatusSyncLambda = new lambda.Function(this, 'LabStatusSyncHandler', {
            runtime: lambda.Runtime.NODEJS_18_X,
            handler: 'src/handlers/lab-status-sync-handler.handler',
            code: lambda.Code.fromAsset('dist'),
            role: lambdaRole,
            timeout: cdk.Duration.seconds(60),
            memorySize: 256,
            environment: {
                LABS_TABLE_NAME: this.labsTable.tableName,
                SANDBOX_TABLE_NAME: props.sandboxTable.tableName,
            },
            description: 'Syncs lab EC2 instance status to DynamoDB on schedule',
        });
        // Grant Lab Status Sync handler permissions
        this.labsTable.grantReadWriteData(this.labStatusSyncLambda);
        props.sandboxTable.grantReadData(this.labStatusSyncLambda);
        this.labStatusSyncLambda.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['sts:AssumeRole'],
            resources: ['arn:aws:iam::*:role/SandboxRole-*'],
        }));
        this.labStatusSyncLambda.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: ['ec2:DescribeInstances'],
            resources: ['*'],
        }));
        // Create Course Assignments DynamoDB table
        this.assignmentsTable = new dynamodb.Table(this, 'AssignmentsTable', {
            tableName: 'CourseAssignments',
            partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
        });
        // Course Assignment Handler
        this.assignmentLambda = new lambda.Function(this, 'AssignmentHandler', {
            runtime: lambda.Runtime.NODEJS_18_X,
            handler: 'src/handlers/course-assignment-handler.handler',
            code: lambda.Code.fromAsset('dist'),
            role: lambdaRole,
            timeout: cdk.Duration.seconds(30),
            memorySize: 256,
            environment: {
                ASSIGNMENTS_TABLE_NAME: this.assignmentsTable.tableName,
                COURSES_TABLE_NAME: this.coursesTable.tableName,
            },
            description: 'Handles course assignments to users',
        });
        // Grant Assignment handler permissions
        this.assignmentsTable.grantReadWriteData(this.assignmentLambda);
        this.coursesTable.grantReadData(this.assignmentLambda);
        // Usage Report Handler
        this.usageReportLambda = new lambda.Function(this, 'UsageReportHandler', {
            runtime: lambda.Runtime.NODEJS_18_X,
            handler: 'src/handlers/usage-report-handler.handler',
            code: lambda.Code.fromAsset('dist'),
            role: lambdaRole,
            timeout: cdk.Duration.seconds(30),
            memorySize: 256,
            environment: {
                LABS_TABLE_NAME: this.labsTable.tableName,
            },
            description: 'Generates usage reports per user',
        });
        // Grant Usage Report handler permissions
        this.labsTable.grantReadData(this.usageReportLambda);
        // Create User Logins DynamoDB table
        this.loginsTable = new dynamodb.Table(this, 'LoginsTable', {
            tableName: 'UserLogins',
            partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
        });
        // Login Tracking Handler
        this.loginTrackingLambda = new lambda.Function(this, 'LoginTrackingHandler', {
            runtime: lambda.Runtime.NODEJS_18_X,
            handler: 'src/handlers/login-tracking-handler.handler',
            code: lambda.Code.fromAsset('dist'),
            role: lambdaRole,
            timeout: cdk.Duration.seconds(15),
            memorySize: 256,
            environment: {
                LOGINS_TABLE_NAME: this.loginsTable.tableName,
            },
            description: 'Tracks user login events',
        });
        // Grant Login Tracking handler permissions
        this.loginsTable.grantReadWriteData(this.loginTrackingLambda);
        // Grant Cognito permissions to user handler
        if (props.userPoolId) {
            this.userLambda.addToRolePolicy(new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: [
                    'cognito-idp:ListUsers',
                    'cognito-idp:AdminCreateUser',
                    'cognito-idp:AdminDeleteUser',
                    'cognito-idp:AdminAddUserToGroup',
                    'cognito-idp:AdminGetUser',
                    'cognito-idp:AdminSetUserPassword',
                ],
                resources: [`arn:aws:cognito-idp:${this.region}:${this.account}:userpool/${props.userPoolId}`],
            }));
        }
        // Create REST API
        this.api = new apigateway.RestApi(this, 'SandboxApi', {
            restApiName: 'Innovation Sandbox API',
            description: 'API for Innovation Sandbox self-service operations',
            deployOptions: {
                stageName: 'prod',
                throttlingBurstLimit: 100,
                throttlingRateLimit: 50,
            },
            defaultCorsPreflightOptions: {
                allowOrigins: apigateway.Cors.ALL_ORIGINS,
                allowMethods: apigateway.Cors.ALL_METHODS,
                allowHeaders: ['Content-Type', 'Authorization', 'X-User-Id'],
            },
        });
        // Create Cognito authorizer for protected endpoints
        let cognitoAuthorizer;
        if (props.userPoolId) {
            const userPool = cognito.UserPool.fromUserPoolId(this, 'ImportedUserPool', props.userPoolId);
            cognitoAuthorizer = new apigateway.CognitoUserPoolsAuthorizer(this, 'CognitoAuthorizer', {
                cognitoUserPools: [userPool],
                authorizerName: 'SandboxCognitoAuthorizer',
                identitySource: 'method.request.header.Authorization',
            });
        }
        // Helper to create authorized method options
        const authorizedMethodOptions = cognitoAuthorizer ? {
            authorizer: cognitoAuthorizer,
            authorizationType: apigateway.AuthorizationType.COGNITO,
        } : {};
        // Create API resources and methods
        const sandboxes = this.api.root.addResource('sandboxes');
        const sandboxById = sandboxes.addResource('{id}');
        const extend = sandboxById.addResource('extend');
        const admin = this.api.root.addResource('admin');
        const adminSandboxes = admin.addResource('sandboxes');
        // POST /sandboxes - Create new sandbox (authenticated)
        sandboxes.addMethod('POST', new apigateway.LambdaIntegration(this.provisionLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // GET /sandboxes - List user's sandboxes (authenticated)
        sandboxes.addMethod('GET', new apigateway.LambdaIntegration(this.inventoryLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // GET /sandboxes/{id} - Get sandbox details (authenticated)
        sandboxById.addMethod('GET', new apigateway.LambdaIntegration(this.inventoryLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // DELETE /sandboxes/{id} - Request early termination (authenticated)
        sandboxById.addMethod('DELETE', new apigateway.LambdaIntegration(this.cleanupLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /sandboxes/{id}/extend - Request lease extension (authenticated)
        extend.addMethod('POST', new apigateway.LambdaIntegration(this.extensionLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // GET /admin/sandboxes - List all sandboxes (admin - authenticated)
        adminSandboxes.addMethod('GET', new apigateway.LambdaIntegration(this.inventoryLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // Request workflow endpoints
        const requests = this.api.root.addResource('requests');
        const adminRequests = admin.addResource('requests');
        const adminRequestById = adminRequests.addResource('{id}');
        const approveRequest = adminRequestById.addResource('approve');
        const rejectRequest = adminRequestById.addResource('reject');
        const bulkApprove = adminRequests.addResource('bulk-approve');
        // POST /requests - Submit new sandbox request (authenticated)
        requests.addMethod('POST', new apigateway.LambdaIntegration(this.requestLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // GET /requests - List user's requests (authenticated)
        requests.addMethod('GET', new apigateway.LambdaIntegration(this.requestLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // GET /admin/requests - List pending requests (admin - authenticated)
        adminRequests.addMethod('GET', new apigateway.LambdaIntegration(this.requestLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /admin/requests/{id}/approve - Approve request (admin - authenticated)
        approveRequest.addMethod('POST', new apigateway.LambdaIntegration(this.requestLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /admin/requests/{id}/reject - Reject request (admin - authenticated)
        rejectRequest.addMethod('POST', new apigateway.LambdaIntegration(this.requestLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /admin/requests/bulk-approve - Bulk approve (admin - authenticated)
        bulkApprove.addMethod('POST', new apigateway.LambdaIntegration(this.requestLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // Settings endpoints
        const settings = this.api.root.addResource('settings');
        const settingsDomains = settings.addResource('domains');
        const settingsDomainsValidate = settingsDomains.addResource('validate');
        const adminSettings = admin.addResource('settings');
        const adminSettingsDomains = adminSettings.addResource('domains');
        const adminSettingsDomainById = adminSettingsDomains.addResource('{domain}');
        // GET /settings/domains - Public list of allowed domains (no auth - needed for signup)
        settingsDomains.addMethod('GET', new apigateway.LambdaIntegration(this.settingsLambda, {
            proxy: true,
        }));
        // GET /settings/domains/validate - Validate email domain (no auth - needed for signup)
        settingsDomainsValidate.addMethod('GET', new apigateway.LambdaIntegration(this.settingsLambda, {
            proxy: true,
        }));
        // GET /admin/settings/domains - List domains (admin - authenticated)
        adminSettingsDomains.addMethod('GET', new apigateway.LambdaIntegration(this.settingsLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /admin/settings/domains - Add domain (admin - authenticated)
        adminSettingsDomains.addMethod('POST', new apigateway.LambdaIntegration(this.settingsLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // DELETE /admin/settings/domains/{domain} - Remove domain (admin - authenticated)
        adminSettingsDomainById.addMethod('DELETE', new apigateway.LambdaIntegration(this.settingsLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // User management endpoints
        const adminUsers = admin.addResource('users');
        const adminUserById = adminUsers.addResource('{username}');
        // GET /admin/users - List users (admin - authenticated)
        adminUsers.addMethod('GET', new apigateway.LambdaIntegration(this.userLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /admin/users - Create user (admin - authenticated)
        adminUsers.addMethod('POST', new apigateway.LambdaIntegration(this.userLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // DELETE /admin/users/{username} - Delete user (admin - authenticated)
        adminUserById.addMethod('DELETE', new apigateway.LambdaIntegration(this.userLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /admin/users/{username}/reset-password - Reset user password (admin - authenticated)
        const userResetPassword = adminUserById.addResource('reset-password');
        userResetPassword.addMethod('POST', new apigateway.LambdaIntegration(this.userLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // SCP Template endpoints
        const adminScpTemplates = admin.addResource('scp-templates');
        const adminScpTemplateById = adminScpTemplates.addResource('{id}');
        // GET /admin/scp-templates - List templates (admin - authenticated)
        adminScpTemplates.addMethod('GET', new apigateway.LambdaIntegration(this.scpLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /admin/scp-templates - Create template (admin - authenticated)
        adminScpTemplates.addMethod('POST', new apigateway.LambdaIntegration(this.scpLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // PUT /admin/scp-templates/{id} - Update template (admin - authenticated)
        adminScpTemplateById.addMethod('PUT', new apigateway.LambdaIntegration(this.scpLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // DELETE /admin/scp-templates/{id} - Delete template (admin - authenticated)
        adminScpTemplateById.addMethod('DELETE', new apigateway.LambdaIntegration(this.scpLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // SCP AI endpoints
        const scpGenerate = adminScpTemplates.addResource('generate');
        const scpValidate = adminScpTemplates.addResource('validate');
        const scpSimulate = adminScpTemplates.addResource('simulate');
        const scpExamples = adminScpTemplates.addResource('examples');
        const scpServices = adminScpTemplates.addResource('services');
        // POST /admin/scp-templates/generate - AI generate SCP (admin - authenticated)
        scpGenerate.addMethod('POST', new apigateway.LambdaIntegration(this.scpAiLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /admin/scp-templates/validate - Validate SCP (admin - authenticated)
        scpValidate.addMethod('POST', new apigateway.LambdaIntegration(this.scpAiLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /admin/scp-templates/simulate - Simulate SCP against test actions (admin - authenticated)
        scpSimulate.addMethod('POST', new apigateway.LambdaIntegration(this.scpAiLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // GET /admin/scp-templates/examples - Get example prompts (admin - authenticated)
        scpExamples.addMethod('GET', new apigateway.LambdaIntegration(this.scpAiLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // GET /admin/scp-templates/services - Get AWS services list (admin - authenticated)
        scpServices.addMethod('GET', new apigateway.LambdaIntegration(this.scpAiLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // Course management endpoints
        const adminCourses = admin.addResource('courses');
        const adminCourseById = adminCourses.addResource('{id}');
        const courseGenerate = adminCourses.addResource('generate');
        // GET /admin/courses - List all courses (admin - authenticated)
        adminCourses.addMethod('GET', new apigateway.LambdaIntegration(this.courseLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /admin/courses - Create course (admin - authenticated)
        adminCourses.addMethod('POST', new apigateway.LambdaIntegration(this.courseLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /admin/courses/generate - AI generate course (admin - authenticated)
        courseGenerate.addMethod('POST', new apigateway.LambdaIntegration(this.courseLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // GET /admin/courses/{id} - Get course details (admin - authenticated)
        adminCourseById.addMethod('GET', new apigateway.LambdaIntegration(this.courseLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // PUT /admin/courses/{id} - Update course (admin - authenticated)
        adminCourseById.addMethod('PUT', new apigateway.LambdaIntegration(this.courseLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // DELETE /admin/courses/{id} - Delete course (admin - authenticated)
        adminCourseById.addMethod('DELETE', new apigateway.LambdaIntegration(this.courseLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // Lab management endpoints
        const labs = this.api.root.addResource('labs');
        const labById = labs.addResource('{id}');
        const labStart = labById.addResource('start');
        const labStop = labById.addResource('stop');
        const labWhitelist = labById.addResource('whitelist');
        // GET /labs - List user's labs (authenticated)
        labs.addMethod('GET', new apigateway.LambdaIntegration(this.labLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /labs - Create lab in sandbox (authenticated)
        labs.addMethod('POST', new apigateway.LambdaIntegration(this.labLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // GET /labs/{id} - Get lab details (authenticated)
        labById.addMethod('GET', new apigateway.LambdaIntegration(this.labLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // DELETE /labs/{id} - Terminate lab (authenticated)
        labById.addMethod('DELETE', new apigateway.LambdaIntegration(this.labLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /labs/{id}/start - Start lab instance (authenticated)
        labStart.addMethod('POST', new apigateway.LambdaIntegration(this.labLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /labs/{id}/stop - Stop lab instance (authenticated)
        labStop.addMethod('POST', new apigateway.LambdaIntegration(this.labLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /labs/{id}/whitelist - Whitelist IP for SSH access (authenticated)
        labWhitelist.addMethod('POST', new apigateway.LambdaIntegration(this.labLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // Course Assignment endpoints
        const assignments = this.api.root.addResource('assignments');
        const assignmentById = assignments.addResource('{id}');
        const assignmentProgress = assignmentById.addResource('progress');
        const adminAssignments = admin.addResource('assignments');
        const adminAssignmentById = adminAssignments.addResource('{id}');
        // GET /assignments - Get user's assigned courses (authenticated)
        assignments.addMethod('GET', new apigateway.LambdaIntegration(this.assignmentLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // GET /assignments/{id} - Get specific assignment (authenticated)
        assignmentById.addMethod('GET', new apigateway.LambdaIntegration(this.assignmentLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // PUT /assignments/{id}/progress - Update course progress (authenticated)
        assignmentProgress.addMethod('PUT', new apigateway.LambdaIntegration(this.assignmentLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // GET /admin/assignments - List all assignments (admin - authenticated)
        adminAssignments.addMethod('GET', new apigateway.LambdaIntegration(this.assignmentLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // POST /admin/assignments - Assign course to user(s) (admin - authenticated)
        adminAssignments.addMethod('POST', new apigateway.LambdaIntegration(this.assignmentLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // DELETE /admin/assignments/{id} - Remove assignment (admin - authenticated)
        adminAssignmentById.addMethod('DELETE', new apigateway.LambdaIntegration(this.assignmentLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // Usage Report endpoints
        const usage = this.api.root.addResource('usage');
        const adminUsage = admin.addResource('usage');
        // GET /usage - Get user's usage (authenticated)
        usage.addMethod('GET', new apigateway.LambdaIntegration(this.usageReportLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // GET /admin/usage - Get all users' usage (admin - authenticated)
        adminUsage.addMethod('GET', new apigateway.LambdaIntegration(this.usageReportLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // Login Tracking endpoints
        const loginEvent = this.api.root.addResource('login-event');
        const adminLogins = admin.addResource('logins');
        // POST /login-event - Record a login (authenticated - prevents fake login injection)
        loginEvent.addMethod('POST', new apigateway.LambdaIntegration(this.loginTrackingLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // GET /admin/logins - Get login history (admin - authenticated)
        adminLogins.addMethod('GET', new apigateway.LambdaIntegration(this.loginTrackingLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // Output the API URL
        new cdk.CfnOutput(this, 'ApiUrl', {
            value: this.api.url,
            description: 'Innovation Sandbox API URL',
        });
    }
}
exports.SandboxApiStack = SandboxApiStack;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYXBpLXN0YWNrLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vc3JjL2luZnJhc3RydWN0dXJlL2FwaS1zdGFjay50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUE7Ozs7R0FJRzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBRUgsaURBQW1DO0FBQ25DLHVFQUF5RDtBQUN6RCwrREFBaUQ7QUFDakQseURBQTJDO0FBQzNDLG1FQUFxRDtBQUVyRCxpRUFBbUQ7QUFjbkQ7OztHQUdHO0FBQ0gsTUFBYSxlQUFnQixTQUFRLEdBQUcsQ0FBQyxLQUFLO0lBQzVCLEdBQUcsQ0FBcUI7SUFDeEIsZUFBZSxDQUFrQjtJQUNqQyxlQUFlLENBQWtCO0lBQ2pDLGVBQWUsQ0FBa0I7SUFDakMsaUJBQWlCLENBQWtCO0lBQ25DLGFBQWEsQ0FBa0I7SUFDL0IsYUFBYSxDQUFrQjtJQUMvQixjQUFjLENBQWtCO0lBQ2hDLFVBQVUsQ0FBa0I7SUFDNUIsU0FBUyxDQUFrQjtJQUMzQixXQUFXLENBQWtCO0lBQzdCLFlBQVksQ0FBa0I7SUFDOUIsWUFBWSxDQUFpQjtJQUM3QixTQUFTLENBQWtCO0lBQzNCLFNBQVMsQ0FBaUI7SUFDMUIsbUJBQW1CLENBQWtCO0lBQ3JDLGdCQUFnQixDQUFrQjtJQUNsQyxnQkFBZ0IsQ0FBaUI7SUFDakMsaUJBQWlCLENBQWtCO0lBQ25DLG1CQUFtQixDQUFrQjtJQUNyQyxXQUFXLENBQWlCO0lBRTVDLFlBQVksS0FBZ0IsRUFBRSxFQUFVLEVBQUUsS0FBb0I7UUFDNUQsS0FBSyxDQUFDLEtBQUssRUFBRSxFQUFFLEVBQUUsS0FBSyxDQUFDLENBQUM7UUFFeEIsNERBQTREO1FBQzVELE1BQU0sVUFBVSxHQUFHLElBQUksR0FBRyxDQUFDLElBQUksQ0FBQyxJQUFJLEVBQUUsbUJBQW1CLEVBQUU7WUFDekQsU0FBUyxFQUFFLElBQUksR0FBRyxDQUFDLGdCQUFnQixDQUFDLHNCQUFzQixDQUFDO1lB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QW1CLEVBQUU7WUFDdEYsS0FBSyxFQUFFLElBQUk7U0FDWixDQUFDLEVBQUUsdUJBQXVCLENBQUMsQ0FBQztRQUU3QixxQkFBcUI7UUFDckIsSUFBSSxHQUFHLENBQUMsU0FBUyxDQUFDLElBQUksRUFBRSxRQUFRLEVBQUU7WUFDaEMsS0FBSyxFQUFFLElBQUksQ0FBQyxHQUFHLENBQUMsR0FBRztZQUNuQixXQUFXLEVBQUUsNEJBQTRCO1NBQzFDLENBQUMsQ0FBQztJQUNMLENBQUM7Q0FDRjtBQWp6QkQsMENBaXpCQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogQ0RLIFN0YWNrIGZvciBBUEkgR2F0ZXdheSBhbmQgTGFtYmRhIGludGVncmF0aW9uXG4gKiBcbiAqIFJlcXVpcmVtZW50czogMS4xLCA1LjEsIDYuMVxuICovXG5cbmltcG9ydCAqIGFzIGNkayBmcm9tICdhd3MtY2RrLWxpYic7XG5pbXBvcnQgKiBhcyBhcGlnYXRld2F5IGZyb20gJ2F3cy1jZGstbGliL2F3cy1hcGlnYXRld2F5JztcbmltcG9ydCAqIGFzIGxhbWJkYSBmcm9tICdhd3MtY2RrLWxpYi9hd3MtbGFtYmRhJztcbmltcG9ydCAqIGFzIGlhbSBmcm9tICdhd3MtY2RrLWxpYi9hd3MtaWFtJztcbmltcG9ydCAqIGFzIGR5bmFtb2RiIGZyb20gJ2F3cy1jZGstbGliL2F3cy1keW5hbW9kYic7XG5pbXBvcnQgKiBhcyBzbnMgZnJvbSAnYXdzLWNkay1saWIvYXdzLXNucyc7XG5pbXBvcnQgKiBhcyBjb2duaXRvIGZyb20gJ2F3cy1jZGstbGliL2F3cy1jb2duaXRvJztcbmltcG9ydCB7IENvbnN0cnVjdCB9IGZyb20gJ2NvbnN0cnVjdHMnO1xuXG5leHBvcnQgaW50ZXJmYWNlIEFwaVN0YWNrUHJvcHMgZXh0ZW5kcyBjZGsuU3RhY2tQcm9wcyB7XG4gIHNhbmRib3hUYWJsZTogZHluYW1vZGIuSVRhYmxlO1xuICByZXF1ZXN0c1RhYmxlOiBkeW5hbW9kYi5JVGFibGU7XG4gIHNldHRpbmdzVGFibGU6IGR5bmFtb2RiLklUYWJsZTtcbiAgdXNlck5vdGlmaWNhdGlvblRvcGljPzogc25zLklUb3BpYztcbiAgYWRtaW5Ob3RpZmljYXRpb25Ub3BpYz86IHNucy5JVG9waWM7XG4gIHJvbGVDcmVhdG9yTGFtYmRhPzogbGFtYmRhLklGdW5jdGlvbjtcbiAgdXNlclBvb2xJZD86IHN0cmluZztcbiAgdXNlclBvb2xBcm4/OiBzdHJpbmc7XG59XG5cbi8qKlxuICogQ0RLIFN0YWNrIHRoYXQgY3JlYXRlcyBBUEkgR2F0ZXdheSBSRVNUIEFQSSBhbmQgTGFtYmRhIGZ1bmN0aW9uc1xuICogZm9yIHRoZSBJbm5vdmF0aW9uIFNhbmRib3ggc3lzdGVtLlxuICovXG5leHBvcnQgY2xhc3MgU2FuZGJveEFwaVN0YWNrIGV4dGVuZHMgY2RrLlN0YWNrIHtcbiAgcHVibGljIHJlYWRvbmx5IGFwaTogYXBpZ2F0ZXdheS5SZXN0QXBpO1xuICBwdWJsaWMgcmVhZG9ubHkgcHJvdmlzaW9uTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBpbnZlbnRvcnlMYW1iZGE6IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IGV4dGVuc2lvbkxhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgYnVkZ2V0QWxlcnRMYW1iZGE6IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IGNsZWFudXBMYW1iZGE6IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IHJlcXVlc3RMYW1iZGE6IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IHNldHRpbmdzTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSB1c2VyTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBzY3BMYW1iZGE6IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IHNjcEFpTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBjb3Vyc2VMYW1iZGE6IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IGNvdXJzZXNUYWJsZTogZHluYW1vZGIuVGFibGU7XG4gIHB1YmxpYyByZWFkb25seSBsYWJMYW1iZGE6IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IGxhYnNUYWJsZTogZHluYW1vZGIuVGFibGU7XG4gIHB1YmxpYyByZWFkb25seSBsYWJTdGF0dXNTeW5jTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBhc3NpZ25tZW50TGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBhc3NpZ25tZW50c1RhYmxlOiBkeW5hbW9kYi5UYWJsZTtcbiAgcHVibGljIHJlYWRvbmx5IHVzYWdlUmVwb3J0TGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBsb2dpblRyYWNraW5nTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBsb2dpbnNUYWJsZTogZHluYW1vZGIuVGFibGU7XG5cbiAgY29uc3RydWN0b3Ioc2NvcGU6IENvbnN0cnVjdCwgaWQ6IHN0cmluZywgcHJvcHM6IEFwaVN0YWNrUHJvcHMpIHtcbiAgICBzdXBlcihzY29wZSwgaWQsIHByb3BzKTtcblxuICAgIC8vIENyZWF0ZSBJQU0gcm9sZSBmb3IgTGFtYmRhIGZ1bmN0aW9ucyB3aXRoIER5bmFtb0RCIGFjY2Vzc1xuICAgIGNvbnN0IGxhbWJkYVJvbGUgPSBuZXcgaWFtLlJvbGUodGhpcywgJ1NhbmRib3hMYW1iZGFSb2xlJywge1xuICAgICAgYXNzdW1lZEJ5OiBuZXcgaWFtLlNlcnZpY2VQcmluY2lwYWwoJ2xhbWJkYS5hbWF6b25hd3MuY29tJyksXG4gICAgICBtYW5hZ2VkUG9saWNpZXM6IFtcbiAgICAgICAgaWFtLk1hbmFnZWRQb2xpY3kuZnJvbUF3c01hbmFnZWRQb2xpY3lOYW1lKCdzZXJ2aWNlLXJvbGUvQVdTTGFtYmRhQmFzaWNFeGVjdXRpb25Sb2xlJyksXG4gICAgICBdLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgRHluYW1vREIgcGVybWlzc2lvbnNcbiAgICBwcm9wcy5zYW5kYm94VGFibGUuZ3JhbnRSZWFkV3JpdGVEYXRhKGxhbWJkYVJvbGUpO1xuXG5cbiAgICAvLyBBZGQgT3JnYW5pemF0aW9ucyBwZXJtaXNzaW9ucyBmb3IgcHJvdmlzaW9uaW5nXG4gICAgbGFtYmRhUm9sZS5hZGRUb1BvbGljeShuZXcgaWFtLlBvbGljeVN0YXRlbWVudCh7XG4gICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICBhY3Rpb25zOiBbXG4gICAgICAgICdvcmdhbml6YXRpb25zOkNyZWF0ZUFjY291bnQnLFxuICAgICAgICAnb3JnYW5pemF0aW9uczpEZXNjcmliZUFjY291bnQnLFxuICAgICAgICAnb3JnYW5pemF0aW9uczpNb3ZlQWNjb3VudCcsXG4gICAgICAgICdvcmdhbml6YXRpb25zOkxpc3RBY2NvdW50cycsXG4gICAgICAgICdvcmdhbml6YXRpb25zOkxpc3RBY2NvdW50c0ZvclBhcmVudCcsXG4gICAgICBdLFxuICAgICAgcmVzb3VyY2VzOiBbJyonXSxcbiAgICB9KSk7XG5cbiAgICAvLyBBZGQgQnVkZ2V0cyBwZXJtaXNzaW9uc1xuICAgIGxhbWJkYVJvbGUuYWRkVG9Qb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogW1xuICAgICAgICAnYnVkZ2V0czpDcmVhdGVCdWRnZXQnLFxuICAgICAgICAnYnVkZ2V0czpNb2RpZnlCdWRnZXQnLFxuICAgICAgICAnYnVkZ2V0czpWaWV3QnVkZ2V0JyxcbiAgICAgIF0sXG4gICAgICByZXNvdXJjZXM6IFsnKiddLFxuICAgIH0pKTtcblxuICAgIC8vIEFkZCBTTlMgcGVybWlzc2lvbnMgZm9yIG5vdGlmaWNhdGlvbnNcbiAgICBpZiAocHJvcHMudXNlck5vdGlmaWNhdGlvblRvcGljKSB7XG4gICAgICBwcm9wcy51c2VyTm90aWZpY2F0aW9uVG9waWMuZ3JhbnRQdWJsaXNoKGxhbWJkYVJvbGUpO1xuICAgIH1cbiAgICBpZiAocHJvcHMuYWRtaW5Ob3RpZmljYXRpb25Ub3BpYykge1xuICAgICAgcHJvcHMuYWRtaW5Ob3RpZmljYXRpb25Ub3BpYy5ncmFudFB1Ymxpc2gobGFtYmRhUm9sZSk7XG4gICAgfVxuXG4gICAgLy8gQ29tbW9uIExhbWJkYSBlbnZpcm9ubWVudCB2YXJpYWJsZXNcbiAgICBjb25zdCBjb21tb25FbnYgPSB7XG4gICAgICBTQU5EQk9YX1RBQkxFX05BTUU6IHByb3BzLnNhbmRib3hUYWJsZS50YWJsZU5hbWUsXG4gICAgICBVU0VSX05PVElGSUNBVElPTl9UT1BJQ19BUk46IHByb3BzLnVzZXJOb3RpZmljYXRpb25Ub3BpYz8udG9waWNBcm4gPz8gJycsXG4gICAgICBBRE1JTl9OT1RJRklDQVRJT05fVE9QSUNfQVJOOiBwcm9wcy5hZG1pbk5vdGlmaWNhdGlvblRvcGljPy50b3BpY0FybiA/PyAnJyxcbiAgICB9O1xuXG4gICAgLy8gUHJvdmlzaW9uIExhbWJkYSAtIFBPU1QgL3NhbmRib3hlc1xuICAgIC8vIFJlcXVpcmVtZW50czogMS4xLCAxLjIsIDEuMywgMS40LCAxLjUsIDIuMVxuICAgIHRoaXMucHJvdmlzaW9uTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnUHJvdmlzaW9uSGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9wcm92aXNpb24taGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDYwKSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIC4uLmNvbW1vbkVudixcbiAgICAgICAgUk9MRV9DUkVBVE9SX0FSTjogcHJvcHMucm9sZUNyZWF0b3JMYW1iZGE/LmZ1bmN0aW9uQXJuID8/ICcnLFxuICAgICAgICBBV1NfQUNDT1VOVF9JRDogY2RrLkF3cy5BQ0NPVU5UX0lELFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBzYW5kYm94IHByb3Zpc2lvbmluZyByZXF1ZXN0cycsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBwZXJtaXNzaW9uIHRvIGludm9rZSByb2xlIGNyZWF0b3JcbiAgICBpZiAocHJvcHMucm9sZUNyZWF0b3JMYW1iZGEpIHtcbiAgICAgIHByb3BzLnJvbGVDcmVhdG9yTGFtYmRhLmdyYW50SW52b2tlKHRoaXMucHJvdmlzaW9uTGFtYmRhKTtcbiAgICB9XG5cbiAgICAvLyBJbnZlbnRvcnkgTGFtYmRhIC0gR0VUIC9zYW5kYm94ZXMsIEdFVCAvYWRtaW4vc2FuZGJveGVzXG4gICAgLy8gUmVxdWlyZW1lbnRzOiA2LjEsIDYuMiwgNi40XG4gICAgdGhpcy5pbnZlbnRvcnlMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdJbnZlbnRvcnlIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL2ludmVudG9yeS1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMTUpLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZW52aXJvbm1lbnQ6IGNvbW1vbkVudixcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBzYW5kYm94IGludmVudG9yeSBxdWVyaWVzJyxcbiAgICB9KTtcblxuICAgIC8vIEV4dGVuc2lvbiBMYW1iZGEgLSBQT1NUIC9zYW5kYm94ZXMve2lkfS9leHRlbmRcbiAgICAvLyBSZXF1aXJlbWVudHM6IDUuMSwgNS4yLCA1LjMsIDUuNFxuICAgIHRoaXMuZXh0ZW5zaW9uTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnRXh0ZW5zaW9uSGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9leHRlbnNpb24taGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDE1KSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiBjb21tb25FbnYsXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgbGVhc2UgZXh0ZW5zaW9uIHJlcXVlc3RzJyxcbiAgICB9KTtcblxuICAgIC8vIEJ1ZGdldCBBbGVydCBMYW1iZGEgLSBTTlMgdHJpZ2dlclxuICAgIC8vIFJlcXVpcmVtZW50czogMi4yLCAyLjMsIDIuNVxuICAgIHRoaXMuYnVkZ2V0QWxlcnRMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdCdWRnZXRBbGVydEhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvYnVkZ2V0LWFsZXJ0LWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygzMCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDogY29tbW9uRW52LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIGJ1ZGdldCBhbGVydCBub3RpZmljYXRpb25zJyxcbiAgICB9KTtcblxuICAgIC8vIENsZWFudXAgTGFtYmRhIC0gRXZlbnRCcmlkZ2UgdHJpZ2dlclxuICAgIC8vIFJlcXVpcmVtZW50czogNC4xLCA0LjIsIDQuMywgNC40XG4gICAgdGhpcy5jbGVhbnVwTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnQ2xlYW51cEhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvY2xlYW51cC1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLm1pbnV0ZXMoNSksXG4gICAgICBtZW1vcnlTaXplOiA1MTIsXG4gICAgICBlbnZpcm9ubWVudDogY29tbW9uRW52LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIHNjaGVkdWxlZCBzYW5kYm94IGNsZWFudXAnLFxuICAgIH0pO1xuXG4gICAgLy8gUmVxdWVzdCBIYW5kbGVyIC0gQXBwcm92YWwgd29ya2Zsb3dcbiAgICB0aGlzLnJlcXVlc3RMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdSZXF1ZXN0SGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9yZXF1ZXN0LWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcyg2MCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICAuLi5jb21tb25FbnYsXG4gICAgICAgIFJFUVVFU1RTX1RBQkxFX05BTUU6IHByb3BzLnJlcXVlc3RzVGFibGUudGFibGVOYW1lLFxuICAgICAgICBST0xFX0NSRUFUT1JfQVJOOiBwcm9wcy5yb2xlQ3JlYXRvckxhbWJkYT8uZnVuY3Rpb25Bcm4gPz8gJycsXG4gICAgICAgIEFXU19BQ0NPVU5UX0lEOiBjZGsuQXdzLkFDQ09VTlRfSUQsXG4gICAgICB9LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIHNhbmRib3ggcmVxdWVzdCBhcHByb3ZhbCB3b3JrZmxvdycsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCByZXF1ZXN0IGhhbmRsZXIgcGVybWlzc2lvbnNcbiAgICBwcm9wcy5yZXF1ZXN0c1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLnJlcXVlc3RMYW1iZGEpO1xuICAgIGlmIChwcm9wcy5yb2xlQ3JlYXRvckxhbWJkYSkge1xuICAgICAgcHJvcHMucm9sZUNyZWF0b3JMYW1iZGEuZ3JhbnRJbnZva2UodGhpcy5yZXF1ZXN0TGFtYmRhKTtcbiAgICB9XG5cbiAgICAvLyBTZXR0aW5ncyBIYW5kbGVyIC0gRG9tYWluIG1hbmFnZW1lbnRcbiAgICB0aGlzLnNldHRpbmdzTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnU2V0dGluZ3NIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL3NldHRpbmdzLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygxNSksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICBTRVRUSU5HU19UQUJMRV9OQU1FOiBwcm9wcy5zZXR0aW5nc1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgc2V0dGluZ3MgYW5kIGRvbWFpbiBtYW5hZ2VtZW50JyxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IHNldHRpbmdzIGhhbmRsZXIgcGVybWlzc2lvbnNcbiAgICBwcm9wcy5zZXR0aW5nc1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLnNldHRpbmdzTGFtYmRhKTtcblxuICAgIC8vIFVzZXIgSGFuZGxlciAtIFVzZXIgbWFuYWdlbWVudCAoYWRtaW4pXG4gICAgdGhpcy51c2VyTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnVXNlckhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvdXNlci1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMzApLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZW52aXJvbm1lbnQ6IHtcbiAgICAgICAgVVNFUl9QT09MX0lEOiBwcm9wcy51c2VyUG9vbElkID8/ICcnLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyB1c2VyIG1hbmFnZW1lbnQgZm9yIGFkbWlucycsXG4gICAgfSk7XG5cbiAgICAvLyBTQ1AgVGVtcGxhdGUgSGFuZGxlclxuICAgIHRoaXMuc2NwTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnU0NQSGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9zY3AtaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDE1KSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIFNFVFRJTkdTX1RBQkxFX05BTUU6IHByb3BzLnNldHRpbmdzVGFibGUudGFibGVOYW1lLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBTQ1AgdGVtcGxhdGUgbWFuYWdlbWVudCcsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBTQ1AgaGFuZGxlciBwZXJtaXNzaW9uc1xuICAgIHByb3BzLnNldHRpbmdzVGFibGUuZ3JhbnRSZWFkV3JpdGVEYXRhKHRoaXMuc2NwTGFtYmRhKTtcblxuICAgIC8vIFNDUCBBSSBIYW5kbGVyIC0gR2VuZXJhdGUgYW5kIHZhbGlkYXRlIFNDUHMgdXNpbmcgQmVkcm9ja1xuICAgIHRoaXMuc2NwQWlMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdTQ1BBSUhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvc2NwLWFpLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcyg2MCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBkZXNjcmlwdGlvbjogJ0FJLXBvd2VyZWQgU0NQIGdlbmVyYXRpb24gYW5kIHZhbGlkYXRpb24nLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgQmVkcm9jayBwZXJtaXNzaW9uc1xuICAgIHRoaXMuc2NwQWlMYW1iZGEuYWRkVG9Sb2xlUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgIGVmZmVjdDogaWFtLkVmZmVjdC5BTExPVyxcbiAgICAgIGFjdGlvbnM6IFsnYmVkcm9jazpJbnZva2VNb2RlbCddLFxuICAgICAgcmVzb3VyY2VzOiBbJ2Fybjphd3M6YmVkcm9jazoqOjpmb3VuZGF0aW9uLW1vZGVsL2FudGhyb3BpYy5jbGF1ZGUtMy1oYWlrdS0yMDI0MDMwNy12MTowJ10sXG4gICAgfSkpO1xuXG4gICAgLy8gQ3JlYXRlIENvdXJzZXMgRHluYW1vREIgdGFibGVcbiAgICB0aGlzLmNvdXJzZXNUYWJsZSA9IG5ldyBkeW5hbW9kYi5UYWJsZSh0aGlzLCAnQ291cnNlc1RhYmxlJywge1xuICAgICAgdGFibGVOYW1lOiAnU2FuZGJveENvdXJzZXMnLFxuICAgICAgcGFydGl0aW9uS2V5OiB7IG5hbWU6ICdpZCcsIHR5cGU6IGR5bmFtb2RiLkF0dHJpYnV0ZVR5cGUuU1RSSU5HIH0sXG4gICAgICBiaWxsaW5nTW9kZTogZHluYW1vZGIuQmlsbGluZ01vZGUuUEFZX1BFUl9SRVFVRVNULFxuICAgICAgcmVtb3ZhbFBvbGljeTogY2RrLlJlbW92YWxQb2xpY3kuREVTVFJPWSxcbiAgICB9KTtcblxuICAgIC8vIENvdXJzZSBIYW5kbGVyIC0gQ291cnNlIG1hbmFnZW1lbnRcbiAgICB0aGlzLmNvdXJzZUxhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ0NvdXJzZUhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvY291cnNlLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygxMjApLFxuICAgICAgbWVtb3J5U2l6ZTogNTEyLFxuICAgICAgZW52aXJvbm1lbnQ6IHtcbiAgICAgICAgQ09VUlNFU19UQUJMRV9OQU1FOiB0aGlzLmNvdXJzZXNUYWJsZS50YWJsZU5hbWUsXG4gICAgICB9LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIGNvdXJzZSBtYW5hZ2VtZW50IGFuZCBBSSBnZW5lcmF0aW9uJyxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IENvdXJzZSBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgdGhpcy5jb3Vyc2VzVGFibGUuZ3JhbnRSZWFkV3JpdGVEYXRhKHRoaXMuY291cnNlTGFtYmRhKTtcbiAgICB0aGlzLmNvdXJzZUxhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogWydiZWRyb2NrOkludm9rZU1vZGVsJ10sXG4gICAgICByZXNvdXJjZXM6IFsnYXJuOmF3czpiZWRyb2NrOio6OmZvdW5kYXRpb24tbW9kZWwvYW50aHJvcGljLmNsYXVkZS0zLWhhaWt1LTIwMjQwMzA3LXYxOjAnXSxcbiAgICB9KSk7XG5cbiAgICAvLyBDcmVhdGUgTGFicyBEeW5hbW9EQiB0YWJsZVxuICAgIHRoaXMubGFic1RhYmxlID0gbmV3IGR5bmFtb2RiLlRhYmxlKHRoaXMsICdMYWJzVGFibGUnLCB7XG4gICAgICB0YWJsZU5hbWU6ICdTYW5kYm94TGFicycsXG4gICAgICBwYXJ0aXRpb25LZXk6IHsgbmFtZTogJ2lkJywgdHlwZTogZHluYW1vZGIuQXR0cmlidXRlVHlwZS5TVFJJTkcgfSxcbiAgICAgIGJpbGxpbmdNb2RlOiBkeW5hbW9kYi5CaWxsaW5nTW9kZS5QQVlfUEVSX1JFUVVFU1QsXG4gICAgICByZW1vdmFsUG9saWN5OiBjZGsuUmVtb3ZhbFBvbGljeS5ERVNUUk9ZLFxuICAgIH0pO1xuXG4gICAgLy8gTGFiIEhhbmRsZXIgLSBMYWIgZW52aXJvbm1lbnQgbWFuYWdlbWVudFxuICAgIHRoaXMubGFiTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnTGFiSGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9sYWItaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDYwKSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIExBQlNfVEFCTEVfTkFNRTogdGhpcy5sYWJzVGFibGUudGFibGVOYW1lLFxuICAgICAgICBTQU5EQk9YX1RBQkxFX05BTUU6IHByb3BzLnNhbmRib3hUYWJsZS50YWJsZU5hbWUsXG4gICAgICB9LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIGxhYiBlbnZpcm9ubWVudCBwcm92aXNpb25pbmcgaW4gc2FuZGJveGVzJyxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IExhYiBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgdGhpcy5sYWJzVGFibGUuZ3JhbnRSZWFkV3JpdGVEYXRhKHRoaXMubGFiTGFtYmRhKTtcbiAgICBwcm9wcy5zYW5kYm94VGFibGUuZ3JhbnRSZWFkRGF0YSh0aGlzLmxhYkxhbWJkYSk7XG4gICAgdGhpcy5sYWJMYW1iZGEuYWRkVG9Sb2xlUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgIGVmZmVjdDogaWFtLkVmZmVjdC5BTExPVyxcbiAgICAgIGFjdGlvbnM6IFsnc3RzOkFzc3VtZVJvbGUnXSxcbiAgICAgIHJlc291cmNlczogWydhcm46YXdzOmlhbTo6Kjpyb2xlL1NhbmRib3hSb2xlLSonXSxcbiAgICB9KSk7XG4gICAgXG4gICAgLy8gR3JhbnQgRUMyIHBlcm1pc3Npb25zIGZvciBsYWIgcHJvdmlzaW9uaW5nIGluIGN1cnJlbnQgYWNjb3VudFxuICAgIHRoaXMubGFiTGFtYmRhLmFkZFRvUm9sZVBvbGljeShuZXcgaWFtLlBvbGljeVN0YXRlbWVudCh7XG4gICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICBhY3Rpb25zOiBbXG4gICAgICAgICdlYzI6UnVuSW5zdGFuY2VzJyxcbiAgICAgICAgJ2VjMjpUZXJtaW5hdGVJbnN0YW5jZXMnLFxuICAgICAgICAnZWMyOlN0YXJ0SW5zdGFuY2VzJyxcbiAgICAgICAgJ2VjMjpTdG9wSW5zdGFuY2VzJyxcbiAgICAgICAgJ2VjMjpEZXNjcmliZUluc3RhbmNlcycsXG4gICAgICAgICdlYzI6RGVzY3JpYmVTZWN1cml0eUdyb3VwcycsXG4gICAgICAgICdlYzI6QXV0aG9yaXplU2VjdXJpdHlHcm91cEluZ3Jlc3MnLFxuICAgICAgICAnZWMyOlJldm9rZVNlY3VyaXR5R3JvdXBJbmdyZXNzJyxcbiAgICAgICAgJ2VjMjpDcmVhdGVUYWdzJyxcbiAgICAgICAgJ2VjMjpEZXNjcmliZVN1Ym5ldHMnLFxuICAgICAgICAnZWMyOkRlc2NyaWJlVnBjcycsXG4gICAgICBdLFxuICAgICAgcmVzb3VyY2VzOiBbJyonXSxcbiAgICB9KSk7XG4gICAgXG4gICAgLy8gR3JhbnQgSUFNIHBhc3Mgcm9sZSBmb3IgRUMyIGluc3RhbmNlIHByb2ZpbGVcbiAgICB0aGlzLmxhYkxhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogWydpYW06UGFzc1JvbGUnXSxcbiAgICAgIHJlc291cmNlczogWycqJ10sXG4gICAgICBjb25kaXRpb25zOiB7XG4gICAgICAgIFN0cmluZ0VxdWFsczoge1xuICAgICAgICAgICdpYW06UGFzc2VkVG9TZXJ2aWNlJzogJ2VjMi5hbWF6b25hd3MuY29tJyxcbiAgICAgICAgfSxcbiAgICAgIH0sXG4gICAgfSkpO1xuXG4gICAgLy8gTGFiIFN0YXR1cyBTeW5jIExhbWJkYSAtIFNjaGVkdWxlZCBzeW5jIG9mIEVDMiBpbnN0YW5jZSBzdGF0dXMgdG8gRHluYW1vREJcbiAgICB0aGlzLmxhYlN0YXR1c1N5bmNMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdMYWJTdGF0dXNTeW5jSGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9sYWItc3RhdHVzLXN5bmMtaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDYwKSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIExBQlNfVEFCTEVfTkFNRTogdGhpcy5sYWJzVGFibGUudGFibGVOYW1lLFxuICAgICAgICBTQU5EQk9YX1RBQkxFX05BTUU6IHByb3BzLnNhbmRib3hUYWJsZS50YWJsZU5hbWUsXG4gICAgICB9LFxuICAgICAgZGVzY3JpcHRpb246ICdTeW5jcyBsYWIgRUMyIGluc3RhbmNlIHN0YXR1cyB0byBEeW5hbW9EQiBvbiBzY2hlZHVsZScsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBMYWIgU3RhdHVzIFN5bmMgaGFuZGxlciBwZXJtaXNzaW9uc1xuICAgIHRoaXMubGFic1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLmxhYlN0YXR1c1N5bmNMYW1iZGEpO1xuICAgIHByb3BzLnNhbmRib3hUYWJsZS5ncmFudFJlYWREYXRhKHRoaXMubGFiU3RhdHVzU3luY0xhbWJkYSk7XG4gICAgdGhpcy5sYWJTdGF0dXNTeW5jTGFtYmRhLmFkZFRvUm9sZVBvbGljeShuZXcgaWFtLlBvbGljeVN0YXRlbWVudCh7XG4gICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICBhY3Rpb25zOiBbJ3N0czpBc3N1bWVSb2xlJ10sXG4gICAgICByZXNvdXJjZXM6IFsnYXJuOmF3czppYW06Oio6cm9sZS9TYW5kYm94Um9sZS0qJ10sXG4gICAgfSkpO1xuICAgIHRoaXMubGFiU3RhdHVzU3luY0xhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogWydlYzI6RGVzY3JpYmVJbnN0YW5jZXMnXSxcbiAgICAgIHJlc291cmNlczogWycqJ10sXG4gICAgfSkpO1xuXG4gICAgLy8gQ3JlYXRlIENvdXJzZSBBc3NpZ25tZW50cyBEeW5hbW9EQiB0YWJsZVxuICAgIHRoaXMuYXNzaWdubWVudHNUYWJsZSA9IG5ldyBkeW5hbW9kYi5UYWJsZSh0aGlzLCAnQXNzaWdubWVudHNUYWJsZScsIHtcbiAgICAgIHRhYmxlTmFtZTogJ0NvdXJzZUFzc2lnbm1lbnRzJyxcbiAgICAgIHBhcnRpdGlvbktleTogeyBuYW1lOiAnaWQnLCB0eXBlOiBkeW5hbW9kYi5BdHRyaWJ1dGVUeXBlLlNUUklORyB9LFxuICAgICAgYmlsbGluZ01vZGU6IGR5bmFtb2RiLkJpbGxpbmdNb2RlLlBBWV9QRVJfUkVRVUVTVCxcbiAgICAgIHJlbW92YWxQb2xpY3k6IGNkay5SZW1vdmFsUG9saWN5LkRFU1RST1ksXG4gICAgfSk7XG5cbiAgICAvLyBDb3Vyc2UgQXNzaWdubWVudCBIYW5kbGVyXG4gICAgdGhpcy5hc3NpZ25tZW50TGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnQXNzaWdubWVudEhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvY291cnNlLWFzc2lnbm1lbnQtaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDMwKSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIEFTU0lHTk1FTlRTX1RBQkxFX05BTUU6IHRoaXMuYXNzaWdubWVudHNUYWJsZS50YWJsZU5hbWUsXG4gICAgICAgIENPVVJTRVNfVEFCTEVfTkFNRTogdGhpcy5jb3Vyc2VzVGFibGUudGFibGVOYW1lLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBjb3Vyc2UgYXNzaWdubWVudHMgdG8gdXNlcnMnLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgQXNzaWdubWVudCBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgdGhpcy5hc3NpZ25tZW50c1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLmFzc2lnbm1lbnRMYW1iZGEpO1xuICAgIHRoaXMuY291cnNlc1RhYmxlLmdyYW50UmVhZERhdGEodGhpcy5hc3NpZ25tZW50TGFtYmRhKTtcblxuICAgIC8vIFVzYWdlIFJlcG9ydCBIYW5kbGVyXG4gICAgdGhpcy51c2FnZVJlcG9ydExhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1VzYWdlUmVwb3J0SGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy91c2FnZS1yZXBvcnQtaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDMwKSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIExBQlNfVEFCTEVfTkFNRTogdGhpcy5sYWJzVGFibGUudGFibGVOYW1lLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnR2VuZXJhdGVzIHVzYWdlIHJlcG9ydHMgcGVyIHVzZXInLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgVXNhZ2UgUmVwb3J0IGhhbmRsZXIgcGVybWlzc2lvbnNcbiAgICB0aGlzLmxhYnNUYWJsZS5ncmFudFJlYWREYXRhKHRoaXMudXNhZ2VSZXBvcnRMYW1iZGEpO1xuXG4gICAgLy8gQ3JlYXRlIFVzZXIgTG9naW5zIER5bmFtb0RCIHRhYmxlXG4gICAgdGhpcy5sb2dpbnNUYWJsZSA9IG5ldyBkeW5hbW9kYi5UYWJsZSh0aGlzLCAnTG9naW5zVGFibGUnLCB7XG4gICAgICB0YWJsZU5hbWU6ICdVc2VyTG9naW5zJyxcbiAgICAgIHBhcnRpdGlvbktleTogeyBuYW1lOiAnaWQnLCB0eXBlOiBkeW5hbW9kYi5BdHRyaWJ1dGVUeXBlLlNUUklORyB9LFxuICAgICAgYmlsbGluZ01vZGU6IGR5bmFtb2RiLkJpbGxpbmdNb2RlLlBBWV9QRVJfUkVRVUVTVCxcbiAgICAgIHJlbW92YWxQb2xpY3k6IGNkay5SZW1vdmFsUG9saWN5LkRFU1RST1ksXG4gICAgfSk7XG5cbiAgICAvLyBMb2dpbiBUcmFja2luZyBIYW5kbGVyXG4gICAgdGhpcy5sb2dpblRyYWNraW5nTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnTG9naW5UcmFja2luZ0hhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvbG9naW4tdHJhY2tpbmctaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDE1KSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIExPR0lOU19UQUJMRV9OQU1FOiB0aGlzLmxvZ2luc1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ1RyYWNrcyB1c2VyIGxvZ2luIGV2ZW50cycsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBMb2dpbiBUcmFja2luZyBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgdGhpcy5sb2dpbnNUYWJsZS5ncmFudFJlYWRXcml0ZURhdGEodGhpcy5sb2dpblRyYWNraW5nTGFtYmRhKTtcblxuICAgIC8vIEdyYW50IENvZ25pdG8gcGVybWlzc2lvbnMgdG8gdXNlciBoYW5kbGVyXG4gICAgaWYgKHByb3BzLnVzZXJQb29sSWQpIHtcbiAgICAgIHRoaXMudXNlckxhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICAgIGFjdGlvbnM6IFtcbiAgICAgICAgICAnY29nbml0by1pZHA6TGlzdFVzZXJzJyxcbiAgICAgICAgICAnY29nbml0by1pZHA6QWRtaW5DcmVhdGVVc2VyJyxcbiAgICAgICAgICAnY29nbml0by1pZHA6QWRtaW5EZWxldGVVc2VyJyxcbiAgICAgICAgICAnY29nbml0by1pZHA6QWRtaW5BZGRVc2VyVG9Hcm91cCcsXG4gICAgICAgICAgJ2NvZ25pdG8taWRwOkFkbWluR2V0VXNlcicsXG4gICAgICAgICAgJ2NvZ25pdG8taWRwOkFkbWluU2V0VXNlclBhc3N3b3JkJyxcbiAgICAgICAgXSxcbiAgICAgICAgcmVzb3VyY2VzOiBbYGFybjphd3M6Y29nbml0by1pZHA6JHt0aGlzLnJlZ2lvbn06JHt0aGlzLmFjY291bnR9OnVzZXJwb29sLyR7cHJvcHMudXNlclBvb2xJZH1gXSxcbiAgICAgIH0pKTtcbiAgICB9XG5cbiAgICAvLyBDcmVhdGUgUkVTVCBBUElcbiAgICB0aGlzLmFwaSA9IG5ldyBhcGlnYXRld2F5LlJlc3RBcGkodGhpcywgJ1NhbmRib3hBcGknLCB7XG4gICAgICByZXN0QXBpTmFtZTogJ0lubm92YXRpb24gU2FuZGJveCBBUEknLFxuICAgICAgZGVzY3JpcHRpb246ICdBUEkgZm9yIElubm92YXRpb24gU2FuZGJveCBzZWxmLXNlcnZpY2Ugb3BlcmF0aW9ucycsXG4gICAgICBkZXBsb3lPcHRpb25zOiB7XG4gICAgICAgIHN0YWdlTmFtZTogJ3Byb2QnLFxuICAgICAgICB0aHJvdHRsaW5nQnVyc3RMaW1pdDogMTAwLFxuICAgICAgICB0aHJvdHRsaW5nUmF0ZUxpbWl0OiA1MCxcbiAgICAgIH0sXG4gICAgICBkZWZhdWx0Q29yc1ByZWZsaWdodE9wdGlvbnM6IHtcbiAgICAgICAgYWxsb3dPcmlnaW5zOiBhcGlnYXRld2F5LkNvcnMuQUxMX09SSUdJTlMsXG4gICAgICAgIGFsbG93TWV0aG9kczogYXBpZ2F0ZXdheS5Db3JzLkFMTF9NRVRIT0RTLFxuICAgICAgICBhbGxvd0hlYWRlcnM6IFsnQ29udGVudC1UeXBlJywgJ0F1dGhvcml6YXRpb24nLCAnWC1Vc2VyLUlkJ10sXG4gICAgICB9LFxuICAgIH0pO1xuXG4gICAgLy8gQ3JlYXRlIENvZ25pdG8gYXV0aG9yaXplciBmb3IgcHJvdGVjdGVkIGVuZHBvaW50c1xuICAgIGxldCBjb2duaXRvQXV0aG9yaXplcjogYXBpZ2F0ZXdheS5Db2duaXRvVXNlclBvb2xzQXV0aG9yaXplciB8IHVuZGVmaW5lZDtcbiAgICBpZiAocHJvcHMudXNlclBvb2xJZCkge1xuICAgICAgY29uc3QgdXNlclBvb2wgPSBjb2duaXRvLlVzZXJQb29sLmZyb21Vc2VyUG9vbElkKHRoaXMsICdJbXBvcnRlZFVzZXJQb29sJywgcHJvcHMudXNlclBvb2xJZCk7XG4gICAgICBjb2duaXRvQXV0aG9yaXplciA9IG5ldyBhcGlnYXRld2F5LkNvZ25pdG9Vc2VyUG9vbHNBdXRob3JpemVyKHRoaXMsICdDb2duaXRvQXV0aG9yaXplcicsIHtcbiAgICAgICAgY29nbml0b1VzZXJQb29sczogW3VzZXJQb29sXSxcbiAgICAgICAgYXV0aG9yaXplck5hbWU6ICdTYW5kYm94Q29nbml0b0F1dGhvcml6ZXInLFxuICAgICAgICBpZGVudGl0eVNvdXJjZTogJ21ldGhvZC5yZXF1ZXN0LmhlYWRlci5BdXRob3JpemF0aW9uJyxcbiAgICAgIH0pO1xuICAgIH1cblxuICAgIC8vIEhlbHBlciB0byBjcmVhdGUgYXV0aG9yaXplZCBtZXRob2Qgb3B0aW9uc1xuICAgIGNvbnN0IGF1dGhvcml6ZWRNZXRob2RPcHRpb25zOiBhcGlnYXRld2F5Lk1ldGhvZE9wdGlvbnMgPSBjb2duaXRvQXV0aG9yaXplciA/IHtcbiAgICAgIGF1dGhvcml6ZXI6IGNvZ25pdG9BdXRob3JpemVyLFxuICAgICAgYXV0aG9yaXphdGlvblR5cGU6IGFwaWdhdGV3YXkuQXV0aG9yaXphdGlvblR5cGUuQ09HTklUTyxcbiAgICB9IDoge307XG5cbiAgICAvLyBDcmVhdGUgQVBJIHJlc291cmNlcyBhbmQgbWV0aG9kc1xuICAgIGNvbnN0IHNhbmRib3hlcyA9IHRoaXMuYXBpLnJvb3QuYWRkUmVzb3VyY2UoJ3NhbmRib3hlcycpO1xuICAgIGNvbnN0IHNhbmRib3hCeUlkID0gc2FuZGJveGVzLmFkZFJlc291cmNlKCd7aWR9Jyk7XG4gICAgY29uc3QgZXh0ZW5kID0gc2FuZGJveEJ5SWQuYWRkUmVzb3VyY2UoJ2V4dGVuZCcpO1xuICAgIGNvbnN0IGFkbWluID0gdGhpcy5hcGkucm9vdC5hZGRSZXNvdXJjZSgnYWRtaW4nKTtcbiAgICBjb25zdCBhZG1pblNhbmRib3hlcyA9IGFkbWluLmFkZFJlc291cmNlKCdzYW5kYm94ZXMnKTtcblxuICAgIC8vIFBPU1QgL3NhbmRib3hlcyAtIENyZWF0ZSBuZXcgc2FuZGJveCAoYXV0aGVudGljYXRlZClcbiAgICBzYW5kYm94ZXMuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5wcm92aXNpb25MYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBHRVQgL3NhbmRib3hlcyAtIExpc3QgdXNlcidzIHNhbmRib3hlcyAoYXV0aGVudGljYXRlZClcbiAgICBzYW5kYm94ZXMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmludmVudG9yeUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIEdFVCAvc2FuZGJveGVzL3tpZH0gLSBHZXQgc2FuZGJveCBkZXRhaWxzIChhdXRoZW50aWNhdGVkKVxuICAgIHNhbmRib3hCeUlkLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5pbnZlbnRvcnlMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBERUxFVEUgL3NhbmRib3hlcy97aWR9IC0gUmVxdWVzdCBlYXJseSB0ZXJtaW5hdGlvbiAoYXV0aGVudGljYXRlZClcbiAgICBzYW5kYm94QnlJZC5hZGRNZXRob2QoJ0RFTEVURScsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuY2xlYW51cExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBPU1QgL3NhbmRib3hlcy97aWR9L2V4dGVuZCAtIFJlcXVlc3QgbGVhc2UgZXh0ZW5zaW9uIChhdXRoZW50aWNhdGVkKVxuICAgIGV4dGVuZC5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmV4dGVuc2lvbkxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vc2FuZGJveGVzIC0gTGlzdCBhbGwgc2FuZGJveGVzIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5TYW5kYm94ZXMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmludmVudG9yeUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFJlcXVlc3Qgd29ya2Zsb3cgZW5kcG9pbnRzXG4gICAgY29uc3QgcmVxdWVzdHMgPSB0aGlzLmFwaS5yb290LmFkZFJlc291cmNlKCdyZXF1ZXN0cycpO1xuICAgIGNvbnN0IGFkbWluUmVxdWVzdHMgPSBhZG1pbi5hZGRSZXNvdXJjZSgncmVxdWVzdHMnKTtcbiAgICBjb25zdCBhZG1pblJlcXVlc3RCeUlkID0gYWRtaW5SZXF1ZXN0cy5hZGRSZXNvdXJjZSgne2lkfScpO1xuICAgIGNvbnN0IGFwcHJvdmVSZXF1ZXN0ID0gYWRtaW5SZXF1ZXN0QnlJZC5hZGRSZXNvdXJjZSgnYXBwcm92ZScpO1xuICAgIGNvbnN0IHJlamVjdFJlcXVlc3QgPSBhZG1pblJlcXVlc3RCeUlkLmFkZFJlc291cmNlKCdyZWplY3QnKTtcbiAgICBjb25zdCBidWxrQXBwcm92ZSA9IGFkbWluUmVxdWVzdHMuYWRkUmVzb3VyY2UoJ2J1bGstYXBwcm92ZScpO1xuXG4gICAgLy8gUE9TVCAvcmVxdWVzdHMgLSBTdWJtaXQgbmV3IHNhbmRib3ggcmVxdWVzdCAoYXV0aGVudGljYXRlZClcbiAgICByZXF1ZXN0cy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnJlcXVlc3RMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBHRVQgL3JlcXVlc3RzIC0gTGlzdCB1c2VyJ3MgcmVxdWVzdHMgKGF1dGhlbnRpY2F0ZWQpXG4gICAgcmVxdWVzdHMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnJlcXVlc3RMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBHRVQgL2FkbWluL3JlcXVlc3RzIC0gTGlzdCBwZW5kaW5nIHJlcXVlc3RzIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5SZXF1ZXN0cy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMucmVxdWVzdExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3JlcXVlc3RzL3tpZH0vYXBwcm92ZSAtIEFwcHJvdmUgcmVxdWVzdCAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFwcHJvdmVSZXF1ZXN0LmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMucmVxdWVzdExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3JlcXVlc3RzL3tpZH0vcmVqZWN0IC0gUmVqZWN0IHJlcXVlc3QgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICByZWplY3RSZXF1ZXN0LmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMucmVxdWVzdExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3JlcXVlc3RzL2J1bGstYXBwcm92ZSAtIEJ1bGsgYXBwcm92ZSAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGJ1bGtBcHByb3ZlLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMucmVxdWVzdExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFNldHRpbmdzIGVuZHBvaW50c1xuICAgIGNvbnN0IHNldHRpbmdzID0gdGhpcy5hcGkucm9vdC5hZGRSZXNvdXJjZSgnc2V0dGluZ3MnKTtcbiAgICBjb25zdCBzZXR0aW5nc0RvbWFpbnMgPSBzZXR0aW5ncy5hZGRSZXNvdXJjZSgnZG9tYWlucycpO1xuICAgIGNvbnN0IHNldHRpbmdzRG9tYWluc1ZhbGlkYXRlID0gc2V0dGluZ3NEb21haW5zLmFkZFJlc291cmNlKCd2YWxpZGF0ZScpO1xuICAgIGNvbnN0IGFkbWluU2V0dGluZ3MgPSBhZG1pbi5hZGRSZXNvdXJjZSgnc2V0dGluZ3MnKTtcbiAgICBjb25zdCBhZG1pblNldHRpbmdzRG9tYWlucyA9IGFkbWluU2V0dGluZ3MuYWRkUmVzb3VyY2UoJ2RvbWFpbnMnKTtcbiAgICBjb25zdCBhZG1pblNldHRpbmdzRG9tYWluQnlJZCA9IGFkbWluU2V0dGluZ3NEb21haW5zLmFkZFJlc291cmNlKCd7ZG9tYWlufScpO1xuXG4gICAgLy8gR0VUIC9zZXR0aW5ncy9kb21haW5zIC0gUHVibGljIGxpc3Qgb2YgYWxsb3dlZCBkb21haW5zIChubyBhdXRoIC0gbmVlZGVkIGZvciBzaWdudXApXG4gICAgc2V0dGluZ3NEb21haW5zLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zZXR0aW5nc0xhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gR0VUIC9zZXR0aW5ncy9kb21haW5zL3ZhbGlkYXRlIC0gVmFsaWRhdGUgZW1haWwgZG9tYWluIChubyBhdXRoIC0gbmVlZGVkIGZvciBzaWdudXApXG4gICAgc2V0dGluZ3NEb21haW5zVmFsaWRhdGUuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNldHRpbmdzTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBHRVQgL2FkbWluL3NldHRpbmdzL2RvbWFpbnMgLSBMaXN0IGRvbWFpbnMgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pblNldHRpbmdzRG9tYWlucy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2V0dGluZ3NMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi9zZXR0aW5ncy9kb21haW5zIC0gQWRkIGRvbWFpbiAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluU2V0dGluZ3NEb21haW5zLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2V0dGluZ3NMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBERUxFVEUgL2FkbWluL3NldHRpbmdzL2RvbWFpbnMve2RvbWFpbn0gLSBSZW1vdmUgZG9tYWluIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5TZXR0aW5nc0RvbWFpbkJ5SWQuYWRkTWV0aG9kKCdERUxFVEUnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNldHRpbmdzTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gVXNlciBtYW5hZ2VtZW50IGVuZHBvaW50c1xuICAgIGNvbnN0IGFkbWluVXNlcnMgPSBhZG1pbi5hZGRSZXNvdXJjZSgndXNlcnMnKTtcbiAgICBjb25zdCBhZG1pblVzZXJCeUlkID0gYWRtaW5Vc2Vycy5hZGRSZXNvdXJjZSgne3VzZXJuYW1lfScpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi91c2VycyAtIExpc3QgdXNlcnMgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pblVzZXJzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy51c2VyTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vdXNlcnMgLSBDcmVhdGUgdXNlciAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluVXNlcnMuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy51c2VyTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gREVMRVRFIC9hZG1pbi91c2Vycy97dXNlcm5hbWV9IC0gRGVsZXRlIHVzZXIgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pblVzZXJCeUlkLmFkZE1ldGhvZCgnREVMRVRFJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy51c2VyTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vdXNlcnMve3VzZXJuYW1lfS9yZXNldC1wYXNzd29yZCAtIFJlc2V0IHVzZXIgcGFzc3dvcmQgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBjb25zdCB1c2VyUmVzZXRQYXNzd29yZCA9IGFkbWluVXNlckJ5SWQuYWRkUmVzb3VyY2UoJ3Jlc2V0LXBhc3N3b3JkJyk7XG4gICAgdXNlclJlc2V0UGFzc3dvcmQuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy51c2VyTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gU0NQIFRlbXBsYXRlIGVuZHBvaW50c1xuICAgIGNvbnN0IGFkbWluU2NwVGVtcGxhdGVzID0gYWRtaW4uYWRkUmVzb3VyY2UoJ3NjcC10ZW1wbGF0ZXMnKTtcbiAgICBjb25zdCBhZG1pblNjcFRlbXBsYXRlQnlJZCA9IGFkbWluU2NwVGVtcGxhdGVzLmFkZFJlc291cmNlKCd7aWR9Jyk7XG5cbiAgICAvLyBHRVQgL2FkbWluL3NjcC10ZW1wbGF0ZXMgLSBMaXN0IHRlbXBsYXRlcyAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluU2NwVGVtcGxhdGVzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zY3BMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi9zY3AtdGVtcGxhdGVzIC0gQ3JlYXRlIHRlbXBsYXRlIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5TY3BUZW1wbGF0ZXMuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zY3BMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQVVQgL2FkbWluL3NjcC10ZW1wbGF0ZXMve2lkfSAtIFVwZGF0ZSB0ZW1wbGF0ZSAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluU2NwVGVtcGxhdGVCeUlkLmFkZE1ldGhvZCgnUFVUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zY3BMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBERUxFVEUgL2FkbWluL3NjcC10ZW1wbGF0ZXMve2lkfSAtIERlbGV0ZSB0ZW1wbGF0ZSAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluU2NwVGVtcGxhdGVCeUlkLmFkZE1ldGhvZCgnREVMRVRFJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zY3BMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBTQ1AgQUkgZW5kcG9pbnRzXG4gICAgY29uc3Qgc2NwR2VuZXJhdGUgPSBhZG1pblNjcFRlbXBsYXRlcy5hZGRSZXNvdXJjZSgnZ2VuZXJhdGUnKTtcbiAgICBjb25zdCBzY3BWYWxpZGF0ZSA9IGFkbWluU2NwVGVtcGxhdGVzLmFkZFJlc291cmNlKCd2YWxpZGF0ZScpO1xuICAgIGNvbnN0IHNjcFNpbXVsYXRlID0gYWRtaW5TY3BUZW1wbGF0ZXMuYWRkUmVzb3VyY2UoJ3NpbXVsYXRlJyk7XG4gICAgY29uc3Qgc2NwRXhhbXBsZXMgPSBhZG1pblNjcFRlbXBsYXRlcy5hZGRSZXNvdXJjZSgnZXhhbXBsZXMnKTtcbiAgICBjb25zdCBzY3BTZXJ2aWNlcyA9IGFkbWluU2NwVGVtcGxhdGVzLmFkZFJlc291cmNlKCdzZXJ2aWNlcycpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vc2NwLXRlbXBsYXRlcy9nZW5lcmF0ZSAtIEFJIGdlbmVyYXRlIFNDUCAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIHNjcEdlbmVyYXRlLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2NwQWlMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi9zY3AtdGVtcGxhdGVzL3ZhbGlkYXRlIC0gVmFsaWRhdGUgU0NQIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgc2NwVmFsaWRhdGUuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zY3BBaUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3NjcC10ZW1wbGF0ZXMvc2ltdWxhdGUgLSBTaW11bGF0ZSBTQ1AgYWdhaW5zdCB0ZXN0IGFjdGlvbnMgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBzY3BTaW11bGF0ZS5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNjcEFpTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi9zY3AtdGVtcGxhdGVzL2V4YW1wbGVzIC0gR2V0IGV4YW1wbGUgcHJvbXB0cyAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIHNjcEV4YW1wbGVzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zY3BBaUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vc2NwLXRlbXBsYXRlcy9zZXJ2aWNlcyAtIEdldCBBV1Mgc2VydmljZXMgbGlzdCAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIHNjcFNlcnZpY2VzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zY3BBaUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIENvdXJzZSBtYW5hZ2VtZW50IGVuZHBvaW50c1xuICAgIGNvbnN0IGFkbWluQ291cnNlcyA9IGFkbWluLmFkZFJlc291cmNlKCdjb3Vyc2VzJyk7XG4gICAgY29uc3QgYWRtaW5Db3Vyc2VCeUlkID0gYWRtaW5Db3Vyc2VzLmFkZFJlc291cmNlKCd7aWR9Jyk7XG4gICAgY29uc3QgY291cnNlR2VuZXJhdGUgPSBhZG1pbkNvdXJzZXMuYWRkUmVzb3VyY2UoJ2dlbmVyYXRlJyk7XG5cbiAgICAvLyBHRVQgL2FkbWluL2NvdXJzZXMgLSBMaXN0IGFsbCBjb3Vyc2VzIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5Db3Vyc2VzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5jb3Vyc2VMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi9jb3Vyc2VzIC0gQ3JlYXRlIGNvdXJzZSAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluQ291cnNlcy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmNvdXJzZUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL2NvdXJzZXMvZ2VuZXJhdGUgLSBBSSBnZW5lcmF0ZSBjb3Vyc2UgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBjb3Vyc2VHZW5lcmF0ZS5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmNvdXJzZUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vY291cnNlcy97aWR9IC0gR2V0IGNvdXJzZSBkZXRhaWxzIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5Db3Vyc2VCeUlkLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5jb3Vyc2VMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQVVQgL2FkbWluL2NvdXJzZXMve2lkfSAtIFVwZGF0ZSBjb3Vyc2UgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pbkNvdXJzZUJ5SWQuYWRkTWV0aG9kKCdQVVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmNvdXJzZUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIERFTEVURSAvYWRtaW4vY291cnNlcy97aWR9IC0gRGVsZXRlIGNvdXJzZSAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluQ291cnNlQnlJZC5hZGRNZXRob2QoJ0RFTEVURScsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuY291cnNlTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gTGFiIG1hbmFnZW1lbnQgZW5kcG9pbnRzXG4gICAgY29uc3QgbGFicyA9IHRoaXMuYXBpLnJvb3QuYWRkUmVzb3VyY2UoJ2xhYnMnKTtcbiAgICBjb25zdCBsYWJCeUlkID0gbGFicy5hZGRSZXNvdXJjZSgne2lkfScpO1xuICAgIGNvbnN0IGxhYlN0YXJ0ID0gbGFiQnlJZC5hZGRSZXNvdXJjZSgnc3RhcnQnKTtcbiAgICBjb25zdCBsYWJTdG9wID0gbGFiQnlJZC5hZGRSZXNvdXJjZSgnc3RvcCcpO1xuICAgIGNvbnN0IGxhYldoaXRlbGlzdCA9IGxhYkJ5SWQuYWRkUmVzb3VyY2UoJ3doaXRlbGlzdCcpO1xuXG4gICAgLy8gR0VUIC9sYWJzIC0gTGlzdCB1c2VyJ3MgbGFicyAoYXV0aGVudGljYXRlZClcbiAgICBsYWJzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5sYWJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9sYWJzIC0gQ3JlYXRlIGxhYiBpbiBzYW5kYm94IChhdXRoZW50aWNhdGVkKVxuICAgIGxhYnMuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5sYWJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBHRVQgL2xhYnMve2lkfSAtIEdldCBsYWIgZGV0YWlscyAoYXV0aGVudGljYXRlZClcbiAgICBsYWJCeUlkLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5sYWJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBERUxFVEUgL2xhYnMve2lkfSAtIFRlcm1pbmF0ZSBsYWIgKGF1dGhlbnRpY2F0ZWQpXG4gICAgbGFiQnlJZC5hZGRNZXRob2QoJ0RFTEVURScsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMubGFiTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUE9TVCAvbGFicy97aWR9L3N0YXJ0IC0gU3RhcnQgbGFiIGluc3RhbmNlIChhdXRoZW50aWNhdGVkKVxuICAgIGxhYlN0YXJ0LmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMubGFiTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUE9TVCAvbGFicy97aWR9L3N0b3AgLSBTdG9wIGxhYiBpbnN0YW5jZSAoYXV0aGVudGljYXRlZClcbiAgICBsYWJTdG9wLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMubGFiTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUE9TVCAvbGFicy97aWR9L3doaXRlbGlzdCAtIFdoaXRlbGlzdCBJUCBmb3IgU1NIIGFjY2VzcyAoYXV0aGVudGljYXRlZClcbiAgICBsYWJXaGl0ZWxpc3QuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5sYWJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBDb3Vyc2UgQXNzaWdubWVudCBlbmRwb2ludHNcbiAgICBjb25zdCBhc3NpZ25tZW50cyA9IHRoaXMuYXBpLnJvb3QuYWRkUmVzb3VyY2UoJ2Fzc2lnbm1lbnRzJyk7XG4gICAgY29uc3QgYXNzaWdubWVudEJ5SWQgPSBhc3NpZ25tZW50cy5hZGRSZXNvdXJjZSgne2lkfScpO1xuICAgIGNvbnN0IGFzc2lnbm1lbnRQcm9ncmVzcyA9IGFzc2lnbm1lbnRCeUlkLmFkZFJlc291cmNlKCdwcm9ncmVzcycpO1xuICAgIGNvbnN0IGFkbWluQXNzaWdubWVudHMgPSBhZG1pbi5hZGRSZXNvdXJjZSgnYXNzaWdubWVudHMnKTtcbiAgICBjb25zdCBhZG1pbkFzc2lnbm1lbnRCeUlkID0gYWRtaW5Bc3NpZ25tZW50cy5hZGRSZXNvdXJjZSgne2lkfScpO1xuXG4gICAgLy8gR0VUIC9hc3NpZ25tZW50cyAtIEdldCB1c2VyJ3MgYXNzaWduZWQgY291cnNlcyAoYXV0aGVudGljYXRlZClcbiAgICBhc3NpZ25tZW50cy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuYXNzaWdubWVudExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIEdFVCAvYXNzaWdubWVudHMve2lkfSAtIEdldCBzcGVjaWZpYyBhc3NpZ25tZW50IChhdXRoZW50aWNhdGVkKVxuICAgIGFzc2lnbm1lbnRCeUlkLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5hc3NpZ25tZW50TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUFVUIC9hc3NpZ25tZW50cy97aWR9L3Byb2dyZXNzIC0gVXBkYXRlIGNvdXJzZSBwcm9ncmVzcyAoYXV0aGVudGljYXRlZClcbiAgICBhc3NpZ25tZW50UHJvZ3Jlc3MuYWRkTWV0aG9kKCdQVVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmFzc2lnbm1lbnRMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBHRVQgL2FkbWluL2Fzc2lnbm1lbnRzIC0gTGlzdCBhbGwgYXNzaWdubWVudHMgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pbkFzc2lnbm1lbnRzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5hc3NpZ25tZW50TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vYXNzaWdubWVudHMgLSBBc3NpZ24gY291cnNlIHRvIHVzZXIocykgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pbkFzc2lnbm1lbnRzLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuYXNzaWdubWVudExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIERFTEVURSAvYWRtaW4vYXNzaWdubWVudHMve2lkfSAtIFJlbW92ZSBhc3NpZ25tZW50IChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5Bc3NpZ25tZW50QnlJZC5hZGRNZXRob2QoJ0RFTEVURScsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuYXNzaWdubWVudExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFVzYWdlIFJlcG9ydCBlbmRwb2ludHNcbiAgICBjb25zdCB1c2FnZSA9IHRoaXMuYXBpLnJvb3QuYWRkUmVzb3VyY2UoJ3VzYWdlJyk7XG4gICAgY29uc3QgYWRtaW5Vc2FnZSA9IGFkbWluLmFkZFJlc291cmNlKCd1c2FnZScpO1xuXG4gICAgLy8gR0VUIC91c2FnZSAtIEdldCB1c2VyJ3MgdXNhZ2UgKGF1dGhlbnRpY2F0ZWQpXG4gICAgdXNhZ2UuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnVzYWdlUmVwb3J0TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi91c2FnZSAtIEdldCBhbGwgdXNlcnMnIHVzYWdlIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5Vc2FnZS5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMudXNhZ2VSZXBvcnRMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBMb2dpbiBUcmFja2luZyBlbmRwb2ludHNcbiAgICBjb25zdCBsb2dpbkV2ZW50ID0gdGhpcy5hcGkucm9vdC5hZGRSZXNvdXJjZSgnbG9naW4tZXZlbnQnKTtcbiAgICBjb25zdCBhZG1pbkxvZ2lucyA9IGFkbWluLmFkZFJlc291cmNlKCdsb2dpbnMnKTtcblxuICAgIC8vIFBPU1QgL2xvZ2luLWV2ZW50IC0gUmVjb3JkIGEgbG9naW4gKGF1dGhlbnRpY2F0ZWQgLSBwcmV2ZW50cyBmYWtlIGxvZ2luIGluamVjdGlvbilcbiAgICBsb2dpbkV2ZW50LmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMubG9naW5UcmFja2luZ0xhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vbG9naW5zIC0gR2V0IGxvZ2luIGhpc3RvcnkgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pbkxvZ2lucy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMubG9naW5UcmFja2luZ0xhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIE91dHB1dCB0aGUgQVBJIFVSTFxuICAgIG5ldyBjZGsuQ2ZuT3V0cHV0KHRoaXMsICdBcGlVcmwnLCB7XG4gICAgICB2YWx1ZTogdGhpcy5hcGkudXJsLFxuICAgICAgZGVzY3JpcHRpb246ICdJbm5vdmF0aW9uIFNhbmRib3ggQVBJIFVSTCcsXG4gICAgfSk7XG4gIH1cbn1cbiJdfQ==