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
        // Add Gateway Responses for CORS on error responses (4XX, 5XX)
        // This ensures CORS headers are returned even when authorizer rejects request
        this.api.addGatewayResponse('UnauthorizedResponse', {
            type: apigateway.ResponseType.UNAUTHORIZED,
            responseHeaders: {
                'Access-Control-Allow-Origin': "'*'",
                'Access-Control-Allow-Headers': "'Content-Type,Authorization,X-User-Id'",
            },
        });
        this.api.addGatewayResponse('AccessDeniedResponse', {
            type: apigateway.ResponseType.ACCESS_DENIED,
            responseHeaders: {
                'Access-Control-Allow-Origin': "'*'",
                'Access-Control-Allow-Headers': "'Content-Type,Authorization,X-User-Id'",
            },
        });
        this.api.addGatewayResponse('Default4XXResponse', {
            type: apigateway.ResponseType.DEFAULT_4XX,
            responseHeaders: {
                'Access-Control-Allow-Origin': "'*'",
                'Access-Control-Allow-Headers': "'Content-Type,Authorization,X-User-Id'",
            },
        });
        this.api.addGatewayResponse('Default5XXResponse', {
            type: apigateway.ResponseType.DEFAULT_5XX,
            responseHeaders: {
                'Access-Control-Allow-Origin': "'*'",
                'Access-Control-Allow-Headers': "'Content-Type,Authorization,X-User-Id'",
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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYXBpLXN0YWNrLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vc3JjL2luZnJhc3RydWN0dXJlL2FwaS1zdGFjay50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUE7Ozs7R0FJRzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBRUgsaURBQW1DO0FBQ25DLHVFQUF5RDtBQUN6RCwrREFBaUQ7QUFDakQseURBQTJDO0FBQzNDLG1FQUFxRDtBQUVyRCxpRUFBbUQ7QUFjbkQ7OztHQUdHO0FBQ0gsTUFBYSxlQUFnQixTQUFRLEdBQUcsQ0FBQyxLQUFLO0lBQzVCLEdBQUcsQ0FBcUI7SUFDeEIsZUFBZSxDQUFrQjtJQUNqQyxlQUFlLENBQWtCO0lBQ2pDLGVBQWUsQ0FBa0I7SUFDakMsaUJBQWlCLENBQWtCO0lBQ25DLGFBQWEsQ0FBa0I7SUFDL0IsYUFBYSxDQUFrQjtJQUMvQixjQUFjLENBQWtCO0lBQ2hDLFVBQVUsQ0FBa0I7SUFDNUIsU0FBUyxDQUFrQjtJQUMzQixXQUFXLENBQWtCO0lBQzdCLFlBQVksQ0FBa0I7SUFDOUIsWUFBWSxDQUFpQjtJQUM3QixTQUFTLENBQWtCO0lBQzNCLFNBQVMsQ0FBaUI7SUFDMUIsbUJBQW1CLENBQWtCO0lBQ3JDLGdCQUFnQixDQUFrQjtJQUNsQyxnQkFBZ0IsQ0FBaUI7SUFDakMsaUJBQWlCLENBQWtCO0lBQ25DLG1CQUFtQixDQUFrQjtJQUNyQyxXQUFXLENBQWlCO0lBRTVDLFlBQVksS0FBZ0IsRUFBRSxFQUFVLEVBQUUsS0FBb0I7UUFDNUQsS0FBSyxDQUFDLEtBQUssRUFBRSxFQUFFLEVBQUUsS0FBSyxDQUFDLENBQUM7UUFFeEIsNERBQTREO1FBQzVELE1BQU0sVUFBVSxHQUFHLElBQUksR0FBRyxDQUFDLElBQUksQ0FBQyxJQUFJLEVBQUUsbUJBQW1CLEVBQUU7WUFDekQsU0FBUyxFQUFFLElBQUksR0FBRyxDQUFDLGdCQUFnQixDQUFDLHNCQUFzQixDQUFDO1lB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bkIsV0FBVyxFQUFFLDRCQUE0QjtTQUMxQyxDQUFDLENBQUM7SUFDTCxDQUFDO0NBQ0Y7QUFuMUJELDBDQW0xQkMiLCJzb3VyY2VzQ29udGVudCI6WyIvKipcbiAqIENESyBTdGFjayBmb3IgQVBJIEdhdGV3YXkgYW5kIExhbWJkYSBpbnRlZ3JhdGlvblxuICogXG4gKiBSZXF1aXJlbWVudHM6IDEuMSwgNS4xLCA2LjFcbiAqL1xuXG5pbXBvcnQgKiBhcyBjZGsgZnJvbSAnYXdzLWNkay1saWInO1xuaW1wb3J0ICogYXMgYXBpZ2F0ZXdheSBmcm9tICdhd3MtY2RrLWxpYi9hd3MtYXBpZ2F0ZXdheSc7XG5pbXBvcnQgKiBhcyBsYW1iZGEgZnJvbSAnYXdzLWNkay1saWIvYXdzLWxhbWJkYSc7XG5pbXBvcnQgKiBhcyBpYW0gZnJvbSAnYXdzLWNkay1saWIvYXdzLWlhbSc7XG5pbXBvcnQgKiBhcyBkeW5hbW9kYiBmcm9tICdhd3MtY2RrLWxpYi9hd3MtZHluYW1vZGInO1xuaW1wb3J0ICogYXMgc25zIGZyb20gJ2F3cy1jZGstbGliL2F3cy1zbnMnO1xuaW1wb3J0ICogYXMgY29nbml0byBmcm9tICdhd3MtY2RrLWxpYi9hd3MtY29nbml0byc7XG5pbXBvcnQgeyBDb25zdHJ1Y3QgfSBmcm9tICdjb25zdHJ1Y3RzJztcblxuZXhwb3J0IGludGVyZmFjZSBBcGlTdGFja1Byb3BzIGV4dGVuZHMgY2RrLlN0YWNrUHJvcHMge1xuICBzYW5kYm94VGFibGU6IGR5bmFtb2RiLklUYWJsZTtcbiAgcmVxdWVzdHNUYWJsZTogZHluYW1vZGIuSVRhYmxlO1xuICBzZXR0aW5nc1RhYmxlOiBkeW5hbW9kYi5JVGFibGU7XG4gIHVzZXJOb3RpZmljYXRpb25Ub3BpYz86IHNucy5JVG9waWM7XG4gIGFkbWluTm90aWZpY2F0aW9uVG9waWM/OiBzbnMuSVRvcGljO1xuICByb2xlQ3JlYXRvckxhbWJkYT86IGxhbWJkYS5JRnVuY3Rpb247XG4gIHVzZXJQb29sSWQ/OiBzdHJpbmc7XG4gIHVzZXJQb29sQXJuPzogc3RyaW5nO1xufVxuXG4vKipcbiAqIENESyBTdGFjayB0aGF0IGNyZWF0ZXMgQVBJIEdhdGV3YXkgUkVTVCBBUEkgYW5kIExhbWJkYSBmdW5jdGlvbnNcbiAqIGZvciB0aGUgSW5ub3ZhdGlvbiBTYW5kYm94IHN5c3RlbS5cbiAqL1xuZXhwb3J0IGNsYXNzIFNhbmRib3hBcGlTdGFjayBleHRlbmRzIGNkay5TdGFjayB7XG4gIHB1YmxpYyByZWFkb25seSBhcGk6IGFwaWdhdGV3YXkuUmVzdEFwaTtcbiAgcHVibGljIHJlYWRvbmx5IHByb3Zpc2lvbkxhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgaW52ZW50b3J5TGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBleHRlbnNpb25MYW1iZGE6IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IGJ1ZGdldEFsZXJ0TGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBjbGVhbnVwTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSByZXF1ZXN0TGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBzZXR0aW5nc0xhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgdXNlckxhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgc2NwTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBzY3BBaUxhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgY291cnNlTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBjb3Vyc2VzVGFibGU6IGR5bmFtb2RiLlRhYmxlO1xuICBwdWJsaWMgcmVhZG9ubHkgbGFiTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBsYWJzVGFibGU6IGR5bmFtb2RiLlRhYmxlO1xuICBwdWJsaWMgcmVhZG9ubHkgbGFiU3RhdHVzU3luY0xhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgYXNzaWdubWVudExhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgYXNzaWdubWVudHNUYWJsZTogZHluYW1vZGIuVGFibGU7XG4gIHB1YmxpYyByZWFkb25seSB1c2FnZVJlcG9ydExhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgbG9naW5UcmFja2luZ0xhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgbG9naW5zVGFibGU6IGR5bmFtb2RiLlRhYmxlO1xuXG4gIGNvbnN0cnVjdG9yKHNjb3BlOiBDb25zdHJ1Y3QsIGlkOiBzdHJpbmcsIHByb3BzOiBBcGlTdGFja1Byb3BzKSB7XG4gICAgc3VwZXIoc2NvcGUsIGlkLCBwcm9wcyk7XG5cbiAgICAvLyBDcmVhdGUgSUFNIHJvbGUgZm9yIExhbWJkYSBmdW5jdGlvbnMgd2l0aCBEeW5hbW9EQiBhY2Nlc3NcbiAgICBjb25zdCBsYW1iZGFSb2xlID0gbmV3IGlhbS5Sb2xlKHRoaXMsICdTYW5kYm94TGFtYmRhUm9sZScsIHtcbiAgICAgIGFzc3VtZWRCeTogbmV3IGlhbS5TZXJ2aWNlUHJpbmNpcGFsKCdsYW1iZGEuYW1hem9uYXdzLmNvbScpLFxuICAgICAgbWFuYWdlZFBvbGljaWVzOiBbXG4gICAgICAgIGlhbS5NYW5hZ2VkUG9saWN5LmZyb21Bd3NNYW5hZ2VkUG9saWN5TmFtZSgnc2VydmljZS1yb2xlL0FXU0xhbWJkYUJhc2ljRXhlY3V0aW9uUm9sZScpLFxuICAgICAgXSxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IER5bmFtb0RCIHBlcm1pc3Npb25zXG4gICAgcHJvcHMuc2FuZGJveFRhYmxlLmdyYW50UmVhZFdyaXRlRGF0YShsYW1iZGFSb2xlKTtcblxuXG4gICAgLy8gQWRkIE9yZ2FuaXphdGlvbnMgcGVybWlzc2lvbnMgZm9yIHByb3Zpc2lvbmluZ1xuICAgIGxhbWJkYVJvbGUuYWRkVG9Qb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogW1xuICAgICAgICAnb3JnYW5pemF0aW9uczpDcmVhdGVBY2NvdW50JyxcbiAgICAgICAgJ29yZ2FuaXphdGlvbnM6RGVzY3JpYmVBY2NvdW50JyxcbiAgICAgICAgJ29yZ2FuaXphdGlvbnM6TW92ZUFjY291bnQnLFxuICAgICAgICAnb3JnYW5pemF0aW9uczpMaXN0QWNjb3VudHMnLFxuICAgICAgICAnb3JnYW5pemF0aW9uczpMaXN0QWNjb3VudHNGb3JQYXJlbnQnLFxuICAgICAgXSxcbiAgICAgIHJlc291cmNlczogWycqJ10sXG4gICAgfSkpO1xuXG4gICAgLy8gQWRkIEJ1ZGdldHMgcGVybWlzc2lvbnNcbiAgICBsYW1iZGFSb2xlLmFkZFRvUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgIGVmZmVjdDogaWFtLkVmZmVjdC5BTExPVyxcbiAgICAgIGFjdGlvbnM6IFtcbiAgICAgICAgJ2J1ZGdldHM6Q3JlYXRlQnVkZ2V0JyxcbiAgICAgICAgJ2J1ZGdldHM6TW9kaWZ5QnVkZ2V0JyxcbiAgICAgICAgJ2J1ZGdldHM6Vmlld0J1ZGdldCcsXG4gICAgICBdLFxuICAgICAgcmVzb3VyY2VzOiBbJyonXSxcbiAgICB9KSk7XG5cbiAgICAvLyBBZGQgU05TIHBlcm1pc3Npb25zIGZvciBub3RpZmljYXRpb25zXG4gICAgaWYgKHByb3BzLnVzZXJOb3RpZmljYXRpb25Ub3BpYykge1xuICAgICAgcHJvcHMudXNlck5vdGlmaWNhdGlvblRvcGljLmdyYW50UHVibGlzaChsYW1iZGFSb2xlKTtcbiAgICB9XG4gICAgaWYgKHByb3BzLmFkbWluTm90aWZpY2F0aW9uVG9waWMpIHtcbiAgICAgIHByb3BzLmFkbWluTm90aWZpY2F0aW9uVG9waWMuZ3JhbnRQdWJsaXNoKGxhbWJkYVJvbGUpO1xuICAgIH1cblxuICAgIC8vIENvbW1vbiBMYW1iZGEgZW52aXJvbm1lbnQgdmFyaWFibGVzXG4gICAgY29uc3QgY29tbW9uRW52ID0ge1xuICAgICAgU0FOREJPWF9UQUJMRV9OQU1FOiBwcm9wcy5zYW5kYm94VGFibGUudGFibGVOYW1lLFxuICAgICAgVVNFUl9OT1RJRklDQVRJT05fVE9QSUNfQVJOOiBwcm9wcy51c2VyTm90aWZpY2F0aW9uVG9waWM/LnRvcGljQXJuID8/ICcnLFxuICAgICAgQURNSU5fTk9USUZJQ0FUSU9OX1RPUElDX0FSTjogcHJvcHMuYWRtaW5Ob3RpZmljYXRpb25Ub3BpYz8udG9waWNBcm4gPz8gJycsXG4gICAgfTtcblxuICAgIC8vIFByb3Zpc2lvbiBMYW1iZGEgLSBQT1NUIC9zYW5kYm94ZXNcbiAgICAvLyBSZXF1aXJlbWVudHM6IDEuMSwgMS4yLCAxLjMsIDEuNCwgMS41LCAyLjFcbiAgICB0aGlzLnByb3Zpc2lvbkxhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1Byb3Zpc2lvbkhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvcHJvdmlzaW9uLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcyg2MCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICAuLi5jb21tb25FbnYsXG4gICAgICAgIFJPTEVfQ1JFQVRPUl9BUk46IHByb3BzLnJvbGVDcmVhdG9yTGFtYmRhPy5mdW5jdGlvbkFybiA/PyAnJyxcbiAgICAgICAgQVdTX0FDQ09VTlRfSUQ6IGNkay5Bd3MuQUNDT1VOVF9JRCxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgc2FuZGJveCBwcm92aXNpb25pbmcgcmVxdWVzdHMnLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgcGVybWlzc2lvbiB0byBpbnZva2Ugcm9sZSBjcmVhdG9yXG4gICAgaWYgKHByb3BzLnJvbGVDcmVhdG9yTGFtYmRhKSB7XG4gICAgICBwcm9wcy5yb2xlQ3JlYXRvckxhbWJkYS5ncmFudEludm9rZSh0aGlzLnByb3Zpc2lvbkxhbWJkYSk7XG4gICAgfVxuXG4gICAgLy8gSW52ZW50b3J5IExhbWJkYSAtIEdFVCAvc2FuZGJveGVzLCBHRVQgL2FkbWluL3NhbmRib3hlc1xuICAgIC8vIFJlcXVpcmVtZW50czogNi4xLCA2LjIsIDYuNFxuICAgIHRoaXMuaW52ZW50b3J5TGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnSW52ZW50b3J5SGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9pbnZlbnRvcnktaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDE1KSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiBjb21tb25FbnYsXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgc2FuZGJveCBpbnZlbnRvcnkgcXVlcmllcycsXG4gICAgfSk7XG5cbiAgICAvLyBFeHRlbnNpb24gTGFtYmRhIC0gUE9TVCAvc2FuZGJveGVzL3tpZH0vZXh0ZW5kXG4gICAgLy8gUmVxdWlyZW1lbnRzOiA1LjEsIDUuMiwgNS4zLCA1LjRcbiAgICB0aGlzLmV4dGVuc2lvbkxhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ0V4dGVuc2lvbkhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvZXh0ZW5zaW9uLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygxNSksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDogY29tbW9uRW52LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIGxlYXNlIGV4dGVuc2lvbiByZXF1ZXN0cycsXG4gICAgfSk7XG5cbiAgICAvLyBCdWRnZXQgQWxlcnQgTGFtYmRhIC0gU05TIHRyaWdnZXJcbiAgICAvLyBSZXF1aXJlbWVudHM6IDIuMiwgMi4zLCAyLjVcbiAgICB0aGlzLmJ1ZGdldEFsZXJ0TGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnQnVkZ2V0QWxlcnRIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL2J1ZGdldC1hbGVydC1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMzApLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZW52aXJvbm1lbnQ6IGNvbW1vbkVudixcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBidWRnZXQgYWxlcnQgbm90aWZpY2F0aW9ucycsXG4gICAgfSk7XG5cbiAgICAvLyBDbGVhbnVwIExhbWJkYSAtIEV2ZW50QnJpZGdlIHRyaWdnZXJcbiAgICAvLyBSZXF1aXJlbWVudHM6IDQuMSwgNC4yLCA0LjMsIDQuNFxuICAgIHRoaXMuY2xlYW51cExhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ0NsZWFudXBIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL2NsZWFudXAtaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5taW51dGVzKDUpLFxuICAgICAgbWVtb3J5U2l6ZTogNTEyLFxuICAgICAgZW52aXJvbm1lbnQ6IGNvbW1vbkVudixcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBzY2hlZHVsZWQgc2FuZGJveCBjbGVhbnVwJyxcbiAgICB9KTtcblxuICAgIC8vIFJlcXVlc3QgSGFuZGxlciAtIEFwcHJvdmFsIHdvcmtmbG93XG4gICAgdGhpcy5yZXF1ZXN0TGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnUmVxdWVzdEhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvcmVxdWVzdC1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoNjApLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZW52aXJvbm1lbnQ6IHtcbiAgICAgICAgLi4uY29tbW9uRW52LFxuICAgICAgICBSRVFVRVNUU19UQUJMRV9OQU1FOiBwcm9wcy5yZXF1ZXN0c1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgICAgUk9MRV9DUkVBVE9SX0FSTjogcHJvcHMucm9sZUNyZWF0b3JMYW1iZGE/LmZ1bmN0aW9uQXJuID8/ICcnLFxuICAgICAgICBBV1NfQUNDT1VOVF9JRDogY2RrLkF3cy5BQ0NPVU5UX0lELFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBzYW5kYm94IHJlcXVlc3QgYXBwcm92YWwgd29ya2Zsb3cnLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgcmVxdWVzdCBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgcHJvcHMucmVxdWVzdHNUYWJsZS5ncmFudFJlYWRXcml0ZURhdGEodGhpcy5yZXF1ZXN0TGFtYmRhKTtcbiAgICBpZiAocHJvcHMucm9sZUNyZWF0b3JMYW1iZGEpIHtcbiAgICAgIHByb3BzLnJvbGVDcmVhdG9yTGFtYmRhLmdyYW50SW52b2tlKHRoaXMucmVxdWVzdExhbWJkYSk7XG4gICAgfVxuXG4gICAgLy8gU2V0dGluZ3MgSGFuZGxlciAtIERvbWFpbiBtYW5hZ2VtZW50XG4gICAgdGhpcy5zZXR0aW5nc0xhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1NldHRpbmdzSGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9zZXR0aW5ncy1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMTUpLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZW52aXJvbm1lbnQ6IHtcbiAgICAgICAgU0VUVElOR1NfVEFCTEVfTkFNRTogcHJvcHMuc2V0dGluZ3NUYWJsZS50YWJsZU5hbWUsXG4gICAgICB9LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIHNldHRpbmdzIGFuZCBkb21haW4gbWFuYWdlbWVudCcsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBzZXR0aW5ncyBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgcHJvcHMuc2V0dGluZ3NUYWJsZS5ncmFudFJlYWRXcml0ZURhdGEodGhpcy5zZXR0aW5nc0xhbWJkYSk7XG5cbiAgICAvLyBVc2VyIEhhbmRsZXIgLSBVc2VyIG1hbmFnZW1lbnQgKGFkbWluKVxuICAgIHRoaXMudXNlckxhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1VzZXJIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL3VzZXItaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDMwKSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIFVTRVJfUE9PTF9JRDogcHJvcHMudXNlclBvb2xJZCA/PyAnJyxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgdXNlciBtYW5hZ2VtZW50IGZvciBhZG1pbnMnLFxuICAgIH0pO1xuXG4gICAgLy8gU0NQIFRlbXBsYXRlIEhhbmRsZXJcbiAgICB0aGlzLnNjcExhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1NDUEhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvc2NwLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygxNSksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICBTRVRUSU5HU19UQUJMRV9OQU1FOiBwcm9wcy5zZXR0aW5nc1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgU0NQIHRlbXBsYXRlIG1hbmFnZW1lbnQnLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgU0NQIGhhbmRsZXIgcGVybWlzc2lvbnNcbiAgICBwcm9wcy5zZXR0aW5nc1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLnNjcExhbWJkYSk7XG5cbiAgICAvLyBTQ1AgQUkgSGFuZGxlciAtIEdlbmVyYXRlIGFuZCB2YWxpZGF0ZSBTQ1BzIHVzaW5nIEJlZHJvY2tcbiAgICB0aGlzLnNjcEFpTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnU0NQQUlIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL3NjcC1haS1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoNjApLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZGVzY3JpcHRpb246ICdBSS1wb3dlcmVkIFNDUCBnZW5lcmF0aW9uIGFuZCB2YWxpZGF0aW9uJyxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IEJlZHJvY2sgcGVybWlzc2lvbnNcbiAgICB0aGlzLnNjcEFpTGFtYmRhLmFkZFRvUm9sZVBvbGljeShuZXcgaWFtLlBvbGljeVN0YXRlbWVudCh7XG4gICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICBhY3Rpb25zOiBbJ2JlZHJvY2s6SW52b2tlTW9kZWwnXSxcbiAgICAgIHJlc291cmNlczogWydhcm46YXdzOmJlZHJvY2s6Kjo6Zm91bmRhdGlvbi1tb2RlbC9hbnRocm9waWMuY2xhdWRlLTMtaGFpa3UtMjAyNDAzMDctdjE6MCddLFxuICAgIH0pKTtcblxuICAgIC8vIENyZWF0ZSBDb3Vyc2VzIER5bmFtb0RCIHRhYmxlXG4gICAgdGhpcy5jb3Vyc2VzVGFibGUgPSBuZXcgZHluYW1vZGIuVGFibGUodGhpcywgJ0NvdXJzZXNUYWJsZScsIHtcbiAgICAgIHRhYmxlTmFtZTogJ1NhbmRib3hDb3Vyc2VzJyxcbiAgICAgIHBhcnRpdGlvbktleTogeyBuYW1lOiAnaWQnLCB0eXBlOiBkeW5hbW9kYi5BdHRyaWJ1dGVUeXBlLlNUUklORyB9LFxuICAgICAgYmlsbGluZ01vZGU6IGR5bmFtb2RiLkJpbGxpbmdNb2RlLlBBWV9QRVJfUkVRVUVTVCxcbiAgICAgIHJlbW92YWxQb2xpY3k6IGNkay5SZW1vdmFsUG9saWN5LkRFU1RST1ksXG4gICAgfSk7XG5cbiAgICAvLyBDb3Vyc2UgSGFuZGxlciAtIENvdXJzZSBtYW5hZ2VtZW50XG4gICAgdGhpcy5jb3Vyc2VMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdDb3Vyc2VIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL2NvdXJzZS1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMTIwKSxcbiAgICAgIG1lbW9yeVNpemU6IDUxMixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIENPVVJTRVNfVEFCTEVfTkFNRTogdGhpcy5jb3Vyc2VzVGFibGUudGFibGVOYW1lLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBjb3Vyc2UgbWFuYWdlbWVudCBhbmQgQUkgZ2VuZXJhdGlvbicsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBDb3Vyc2UgaGFuZGxlciBwZXJtaXNzaW9uc1xuICAgIHRoaXMuY291cnNlc1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLmNvdXJzZUxhbWJkYSk7XG4gICAgdGhpcy5jb3Vyc2VMYW1iZGEuYWRkVG9Sb2xlUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgIGVmZmVjdDogaWFtLkVmZmVjdC5BTExPVyxcbiAgICAgIGFjdGlvbnM6IFsnYmVkcm9jazpJbnZva2VNb2RlbCddLFxuICAgICAgcmVzb3VyY2VzOiBbJ2Fybjphd3M6YmVkcm9jazoqOjpmb3VuZGF0aW9uLW1vZGVsL2FudGhyb3BpYy5jbGF1ZGUtMy1oYWlrdS0yMDI0MDMwNy12MTowJ10sXG4gICAgfSkpO1xuXG4gICAgLy8gQ3JlYXRlIExhYnMgRHluYW1vREIgdGFibGVcbiAgICB0aGlzLmxhYnNUYWJsZSA9IG5ldyBkeW5hbW9kYi5UYWJsZSh0aGlzLCAnTGFic1RhYmxlJywge1xuICAgICAgdGFibGVOYW1lOiAnU2FuZGJveExhYnMnLFxuICAgICAgcGFydGl0aW9uS2V5OiB7IG5hbWU6ICdpZCcsIHR5cGU6IGR5bmFtb2RiLkF0dHJpYnV0ZVR5cGUuU1RSSU5HIH0sXG4gICAgICBiaWxsaW5nTW9kZTogZHluYW1vZGIuQmlsbGluZ01vZGUuUEFZX1BFUl9SRVFVRVNULFxuICAgICAgcmVtb3ZhbFBvbGljeTogY2RrLlJlbW92YWxQb2xpY3kuREVTVFJPWSxcbiAgICB9KTtcblxuICAgIC8vIExhYiBIYW5kbGVyIC0gTGFiIGVudmlyb25tZW50IG1hbmFnZW1lbnRcbiAgICB0aGlzLmxhYkxhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ0xhYkhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvbGFiLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcyg2MCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICBMQUJTX1RBQkxFX05BTUU6IHRoaXMubGFic1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgICAgU0FOREJPWF9UQUJMRV9OQU1FOiBwcm9wcy5zYW5kYm94VGFibGUudGFibGVOYW1lLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBsYWIgZW52aXJvbm1lbnQgcHJvdmlzaW9uaW5nIGluIHNhbmRib3hlcycsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBMYWIgaGFuZGxlciBwZXJtaXNzaW9uc1xuICAgIHRoaXMubGFic1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLmxhYkxhbWJkYSk7XG4gICAgcHJvcHMuc2FuZGJveFRhYmxlLmdyYW50UmVhZERhdGEodGhpcy5sYWJMYW1iZGEpO1xuICAgIHRoaXMubGFiTGFtYmRhLmFkZFRvUm9sZVBvbGljeShuZXcgaWFtLlBvbGljeVN0YXRlbWVudCh7XG4gICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICBhY3Rpb25zOiBbJ3N0czpBc3N1bWVSb2xlJ10sXG4gICAgICByZXNvdXJjZXM6IFsnYXJuOmF3czppYW06Oio6cm9sZS9TYW5kYm94Um9sZS0qJ10sXG4gICAgfSkpO1xuICAgIFxuICAgIC8vIEdyYW50IEVDMiBwZXJtaXNzaW9ucyBmb3IgbGFiIHByb3Zpc2lvbmluZyBpbiBjdXJyZW50IGFjY291bnRcbiAgICB0aGlzLmxhYkxhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogW1xuICAgICAgICAnZWMyOlJ1bkluc3RhbmNlcycsXG4gICAgICAgICdlYzI6VGVybWluYXRlSW5zdGFuY2VzJyxcbiAgICAgICAgJ2VjMjpTdGFydEluc3RhbmNlcycsXG4gICAgICAgICdlYzI6U3RvcEluc3RhbmNlcycsXG4gICAgICAgICdlYzI6RGVzY3JpYmVJbnN0YW5jZXMnLFxuICAgICAgICAnZWMyOkRlc2NyaWJlU2VjdXJpdHlHcm91cHMnLFxuICAgICAgICAnZWMyOkF1dGhvcml6ZVNlY3VyaXR5R3JvdXBJbmdyZXNzJyxcbiAgICAgICAgJ2VjMjpSZXZva2VTZWN1cml0eUdyb3VwSW5ncmVzcycsXG4gICAgICAgICdlYzI6Q3JlYXRlVGFncycsXG4gICAgICAgICdlYzI6RGVzY3JpYmVTdWJuZXRzJyxcbiAgICAgICAgJ2VjMjpEZXNjcmliZVZwY3MnLFxuICAgICAgXSxcbiAgICAgIHJlc291cmNlczogWycqJ10sXG4gICAgfSkpO1xuICAgIFxuICAgIC8vIEdyYW50IElBTSBwYXNzIHJvbGUgZm9yIEVDMiBpbnN0YW5jZSBwcm9maWxlXG4gICAgdGhpcy5sYWJMYW1iZGEuYWRkVG9Sb2xlUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgIGVmZmVjdDogaWFtLkVmZmVjdC5BTExPVyxcbiAgICAgIGFjdGlvbnM6IFsnaWFtOlBhc3NSb2xlJ10sXG4gICAgICByZXNvdXJjZXM6IFsnKiddLFxuICAgICAgY29uZGl0aW9uczoge1xuICAgICAgICBTdHJpbmdFcXVhbHM6IHtcbiAgICAgICAgICAnaWFtOlBhc3NlZFRvU2VydmljZSc6ICdlYzIuYW1hem9uYXdzLmNvbScsXG4gICAgICAgIH0sXG4gICAgICB9LFxuICAgIH0pKTtcblxuICAgIC8vIExhYiBTdGF0dXMgU3luYyBMYW1iZGEgLSBTY2hlZHVsZWQgc3luYyBvZiBFQzIgaW5zdGFuY2Ugc3RhdHVzIHRvIER5bmFtb0RCXG4gICAgdGhpcy5sYWJTdGF0dXNTeW5jTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnTGFiU3RhdHVzU3luY0hhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvbGFiLXN0YXR1cy1zeW5jLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcyg2MCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICBMQUJTX1RBQkxFX05BTUU6IHRoaXMubGFic1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgICAgU0FOREJPWF9UQUJMRV9OQU1FOiBwcm9wcy5zYW5kYm94VGFibGUudGFibGVOYW1lLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnU3luY3MgbGFiIEVDMiBpbnN0YW5jZSBzdGF0dXMgdG8gRHluYW1vREIgb24gc2NoZWR1bGUnLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgTGFiIFN0YXR1cyBTeW5jIGhhbmRsZXIgcGVybWlzc2lvbnNcbiAgICB0aGlzLmxhYnNUYWJsZS5ncmFudFJlYWRXcml0ZURhdGEodGhpcy5sYWJTdGF0dXNTeW5jTGFtYmRhKTtcbiAgICBwcm9wcy5zYW5kYm94VGFibGUuZ3JhbnRSZWFkRGF0YSh0aGlzLmxhYlN0YXR1c1N5bmNMYW1iZGEpO1xuICAgIHRoaXMubGFiU3RhdHVzU3luY0xhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogWydzdHM6QXNzdW1lUm9sZSddLFxuICAgICAgcmVzb3VyY2VzOiBbJ2Fybjphd3M6aWFtOjoqOnJvbGUvU2FuZGJveFJvbGUtKiddLFxuICAgIH0pKTtcbiAgICB0aGlzLmxhYlN0YXR1c1N5bmNMYW1iZGEuYWRkVG9Sb2xlUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgIGVmZmVjdDogaWFtLkVmZmVjdC5BTExPVyxcbiAgICAgIGFjdGlvbnM6IFsnZWMyOkRlc2NyaWJlSW5zdGFuY2VzJ10sXG4gICAgICByZXNvdXJjZXM6IFsnKiddLFxuICAgIH0pKTtcblxuICAgIC8vIENyZWF0ZSBDb3Vyc2UgQXNzaWdubWVudHMgRHluYW1vREIgdGFibGVcbiAgICB0aGlzLmFzc2lnbm1lbnRzVGFibGUgPSBuZXcgZHluYW1vZGIuVGFibGUodGhpcywgJ0Fzc2lnbm1lbnRzVGFibGUnLCB7XG4gICAgICB0YWJsZU5hbWU6ICdDb3Vyc2VBc3NpZ25tZW50cycsXG4gICAgICBwYXJ0aXRpb25LZXk6IHsgbmFtZTogJ2lkJywgdHlwZTogZHluYW1vZGIuQXR0cmlidXRlVHlwZS5TVFJJTkcgfSxcbiAgICAgIGJpbGxpbmdNb2RlOiBkeW5hbW9kYi5CaWxsaW5nTW9kZS5QQVlfUEVSX1JFUVVFU1QsXG4gICAgICByZW1vdmFsUG9saWN5OiBjZGsuUmVtb3ZhbFBvbGljeS5ERVNUUk9ZLFxuICAgIH0pO1xuXG4gICAgLy8gQ291cnNlIEFzc2lnbm1lbnQgSGFuZGxlclxuICAgIHRoaXMuYXNzaWdubWVudExhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ0Fzc2lnbm1lbnRIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL2NvdXJzZS1hc3NpZ25tZW50LWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygzMCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICBBU1NJR05NRU5UU19UQUJMRV9OQU1FOiB0aGlzLmFzc2lnbm1lbnRzVGFibGUudGFibGVOYW1lLFxuICAgICAgICBDT1VSU0VTX1RBQkxFX05BTUU6IHRoaXMuY291cnNlc1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgY291cnNlIGFzc2lnbm1lbnRzIHRvIHVzZXJzJyxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IEFzc2lnbm1lbnQgaGFuZGxlciBwZXJtaXNzaW9uc1xuICAgIHRoaXMuYXNzaWdubWVudHNUYWJsZS5ncmFudFJlYWRXcml0ZURhdGEodGhpcy5hc3NpZ25tZW50TGFtYmRhKTtcbiAgICB0aGlzLmNvdXJzZXNUYWJsZS5ncmFudFJlYWREYXRhKHRoaXMuYXNzaWdubWVudExhbWJkYSk7XG5cbiAgICAvLyBVc2FnZSBSZXBvcnQgSGFuZGxlclxuICAgIHRoaXMudXNhZ2VSZXBvcnRMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdVc2FnZVJlcG9ydEhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvdXNhZ2UtcmVwb3J0LWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygzMCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICBMQUJTX1RBQkxFX05BTUU6IHRoaXMubGFic1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0dlbmVyYXRlcyB1c2FnZSByZXBvcnRzIHBlciB1c2VyJyxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IFVzYWdlIFJlcG9ydCBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgdGhpcy5sYWJzVGFibGUuZ3JhbnRSZWFkRGF0YSh0aGlzLnVzYWdlUmVwb3J0TGFtYmRhKTtcblxuICAgIC8vIENyZWF0ZSBVc2VyIExvZ2lucyBEeW5hbW9EQiB0YWJsZVxuICAgIHRoaXMubG9naW5zVGFibGUgPSBuZXcgZHluYW1vZGIuVGFibGUodGhpcywgJ0xvZ2luc1RhYmxlJywge1xuICAgICAgdGFibGVOYW1lOiAnVXNlckxvZ2lucycsXG4gICAgICBwYXJ0aXRpb25LZXk6IHsgbmFtZTogJ2lkJywgdHlwZTogZHluYW1vZGIuQXR0cmlidXRlVHlwZS5TVFJJTkcgfSxcbiAgICAgIGJpbGxpbmdNb2RlOiBkeW5hbW9kYi5CaWxsaW5nTW9kZS5QQVlfUEVSX1JFUVVFU1QsXG4gICAgICByZW1vdmFsUG9saWN5OiBjZGsuUmVtb3ZhbFBvbGljeS5ERVNUUk9ZLFxuICAgIH0pO1xuXG4gICAgLy8gTG9naW4gVHJhY2tpbmcgSGFuZGxlclxuICAgIHRoaXMubG9naW5UcmFja2luZ0xhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ0xvZ2luVHJhY2tpbmdIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL2xvZ2luLXRyYWNraW5nLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygxNSksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICBMT0dJTlNfVEFCTEVfTkFNRTogdGhpcy5sb2dpbnNUYWJsZS50YWJsZU5hbWUsXG4gICAgICB9LFxuICAgICAgZGVzY3JpcHRpb246ICdUcmFja3MgdXNlciBsb2dpbiBldmVudHMnLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgTG9naW4gVHJhY2tpbmcgaGFuZGxlciBwZXJtaXNzaW9uc1xuICAgIHRoaXMubG9naW5zVGFibGUuZ3JhbnRSZWFkV3JpdGVEYXRhKHRoaXMubG9naW5UcmFja2luZ0xhbWJkYSk7XG5cbiAgICAvLyBHcmFudCBDb2duaXRvIHBlcm1pc3Npb25zIHRvIHVzZXIgaGFuZGxlclxuICAgIGlmIChwcm9wcy51c2VyUG9vbElkKSB7XG4gICAgICB0aGlzLnVzZXJMYW1iZGEuYWRkVG9Sb2xlUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgICBhY3Rpb25zOiBbXG4gICAgICAgICAgJ2NvZ25pdG8taWRwOkxpc3RVc2VycycsXG4gICAgICAgICAgJ2NvZ25pdG8taWRwOkFkbWluQ3JlYXRlVXNlcicsXG4gICAgICAgICAgJ2NvZ25pdG8taWRwOkFkbWluRGVsZXRlVXNlcicsXG4gICAgICAgICAgJ2NvZ25pdG8taWRwOkFkbWluQWRkVXNlclRvR3JvdXAnLFxuICAgICAgICAgICdjb2duaXRvLWlkcDpBZG1pbkdldFVzZXInLFxuICAgICAgICAgICdjb2duaXRvLWlkcDpBZG1pblNldFVzZXJQYXNzd29yZCcsXG4gICAgICAgIF0sXG4gICAgICAgIHJlc291cmNlczogW2Bhcm46YXdzOmNvZ25pdG8taWRwOiR7dGhpcy5yZWdpb259OiR7dGhpcy5hY2NvdW50fTp1c2VycG9vbC8ke3Byb3BzLnVzZXJQb29sSWR9YF0sXG4gICAgICB9KSk7XG4gICAgfVxuXG4gICAgLy8gQ3JlYXRlIFJFU1QgQVBJXG4gICAgdGhpcy5hcGkgPSBuZXcgYXBpZ2F0ZXdheS5SZXN0QXBpKHRoaXMsICdTYW5kYm94QXBpJywge1xuICAgICAgcmVzdEFwaU5hbWU6ICdJbm5vdmF0aW9uIFNhbmRib3ggQVBJJyxcbiAgICAgIGRlc2NyaXB0aW9uOiAnQVBJIGZvciBJbm5vdmF0aW9uIFNhbmRib3ggc2VsZi1zZXJ2aWNlIG9wZXJhdGlvbnMnLFxuICAgICAgZGVwbG95T3B0aW9uczoge1xuICAgICAgICBzdGFnZU5hbWU6ICdwcm9kJyxcbiAgICAgICAgdGhyb3R0bGluZ0J1cnN0TGltaXQ6IDEwMCxcbiAgICAgICAgdGhyb3R0bGluZ1JhdGVMaW1pdDogNTAsXG4gICAgICB9LFxuICAgICAgZGVmYXVsdENvcnNQcmVmbGlnaHRPcHRpb25zOiB7XG4gICAgICAgIGFsbG93T3JpZ2luczogYXBpZ2F0ZXdheS5Db3JzLkFMTF9PUklHSU5TLFxuICAgICAgICBhbGxvd01ldGhvZHM6IGFwaWdhdGV3YXkuQ29ycy5BTExfTUVUSE9EUyxcbiAgICAgICAgYWxsb3dIZWFkZXJzOiBbJ0NvbnRlbnQtVHlwZScsICdBdXRob3JpemF0aW9uJywgJ1gtVXNlci1JZCddLFxuICAgICAgfSxcbiAgICB9KTtcblxuICAgIC8vIEFkZCBHYXRld2F5IFJlc3BvbnNlcyBmb3IgQ09SUyBvbiBlcnJvciByZXNwb25zZXMgKDRYWCwgNVhYKVxuICAgIC8vIFRoaXMgZW5zdXJlcyBDT1JTIGhlYWRlcnMgYXJlIHJldHVybmVkIGV2ZW4gd2hlbiBhdXRob3JpemVyIHJlamVjdHMgcmVxdWVzdFxuICAgIHRoaXMuYXBpLmFkZEdhdGV3YXlSZXNwb25zZSgnVW5hdXRob3JpemVkUmVzcG9uc2UnLCB7XG4gICAgICB0eXBlOiBhcGlnYXRld2F5LlJlc3BvbnNlVHlwZS5VTkFVVEhPUklaRUQsXG4gICAgICByZXNwb25zZUhlYWRlcnM6IHtcbiAgICAgICAgJ0FjY2Vzcy1Db250cm9sLUFsbG93LU9yaWdpbic6IFwiJyonXCIsXG4gICAgICAgICdBY2Nlc3MtQ29udHJvbC1BbGxvdy1IZWFkZXJzJzogXCInQ29udGVudC1UeXBlLEF1dGhvcml6YXRpb24sWC1Vc2VyLUlkJ1wiLFxuICAgICAgfSxcbiAgICB9KTtcblxuICAgIHRoaXMuYXBpLmFkZEdhdGV3YXlSZXNwb25zZSgnQWNjZXNzRGVuaWVkUmVzcG9uc2UnLCB7XG4gICAgICB0eXBlOiBhcGlnYXRld2F5LlJlc3BvbnNlVHlwZS5BQ0NFU1NfREVOSUVELFxuICAgICAgcmVzcG9uc2VIZWFkZXJzOiB7XG4gICAgICAgICdBY2Nlc3MtQ29udHJvbC1BbGxvdy1PcmlnaW4nOiBcIicqJ1wiLFxuICAgICAgICAnQWNjZXNzLUNvbnRyb2wtQWxsb3ctSGVhZGVycyc6IFwiJ0NvbnRlbnQtVHlwZSxBdXRob3JpemF0aW9uLFgtVXNlci1JZCdcIixcbiAgICAgIH0sXG4gICAgfSk7XG5cbiAgICB0aGlzLmFwaS5hZGRHYXRld2F5UmVzcG9uc2UoJ0RlZmF1bHQ0WFhSZXNwb25zZScsIHtcbiAgICAgIHR5cGU6IGFwaWdhdGV3YXkuUmVzcG9uc2VUeXBlLkRFRkFVTFRfNFhYLFxuICAgICAgcmVzcG9uc2VIZWFkZXJzOiB7XG4gICAgICAgICdBY2Nlc3MtQ29udHJvbC1BbGxvdy1PcmlnaW4nOiBcIicqJ1wiLFxuICAgICAgICAnQWNjZXNzLUNvbnRyb2wtQWxsb3ctSGVhZGVycyc6IFwiJ0NvbnRlbnQtVHlwZSxBdXRob3JpemF0aW9uLFgtVXNlci1JZCdcIixcbiAgICAgIH0sXG4gICAgfSk7XG5cbiAgICB0aGlzLmFwaS5hZGRHYXRld2F5UmVzcG9uc2UoJ0RlZmF1bHQ1WFhSZXNwb25zZScsIHtcbiAgICAgIHR5cGU6IGFwaWdhdGV3YXkuUmVzcG9uc2VUeXBlLkRFRkFVTFRfNVhYLFxuICAgICAgcmVzcG9uc2VIZWFkZXJzOiB7XG4gICAgICAgICdBY2Nlc3MtQ29udHJvbC1BbGxvdy1PcmlnaW4nOiBcIicqJ1wiLFxuICAgICAgICAnQWNjZXNzLUNvbnRyb2wtQWxsb3ctSGVhZGVycyc6IFwiJ0NvbnRlbnQtVHlwZSxBdXRob3JpemF0aW9uLFgtVXNlci1JZCdcIixcbiAgICAgIH0sXG4gICAgfSk7XG5cbiAgICAvLyBDcmVhdGUgQ29nbml0byBhdXRob3JpemVyIGZvciBwcm90ZWN0ZWQgZW5kcG9pbnRzXG4gICAgbGV0IGNvZ25pdG9BdXRob3JpemVyOiBhcGlnYXRld2F5LkNvZ25pdG9Vc2VyUG9vbHNBdXRob3JpemVyIHwgdW5kZWZpbmVkO1xuICAgIGlmIChwcm9wcy51c2VyUG9vbElkKSB7XG4gICAgICBjb25zdCB1c2VyUG9vbCA9IGNvZ25pdG8uVXNlclBvb2wuZnJvbVVzZXJQb29sSWQodGhpcywgJ0ltcG9ydGVkVXNlclBvb2wnLCBwcm9wcy51c2VyUG9vbElkKTtcbiAgICAgIGNvZ25pdG9BdXRob3JpemVyID0gbmV3IGFwaWdhdGV3YXkuQ29nbml0b1VzZXJQb29sc0F1dGhvcml6ZXIodGhpcywgJ0NvZ25pdG9BdXRob3JpemVyJywge1xuICAgICAgICBjb2duaXRvVXNlclBvb2xzOiBbdXNlclBvb2xdLFxuICAgICAgICBhdXRob3JpemVyTmFtZTogJ1NhbmRib3hDb2duaXRvQXV0aG9yaXplcicsXG4gICAgICAgIGlkZW50aXR5U291cmNlOiAnbWV0aG9kLnJlcXVlc3QuaGVhZGVyLkF1dGhvcml6YXRpb24nLFxuICAgICAgfSk7XG4gICAgfVxuXG4gICAgLy8gSGVscGVyIHRvIGNyZWF0ZSBhdXRob3JpemVkIG1ldGhvZCBvcHRpb25zXG4gICAgY29uc3QgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnM6IGFwaWdhdGV3YXkuTWV0aG9kT3B0aW9ucyA9IGNvZ25pdG9BdXRob3JpemVyID8ge1xuICAgICAgYXV0aG9yaXplcjogY29nbml0b0F1dGhvcml6ZXIsXG4gICAgICBhdXRob3JpemF0aW9uVHlwZTogYXBpZ2F0ZXdheS5BdXRob3JpemF0aW9uVHlwZS5DT0dOSVRPLFxuICAgIH0gOiB7fTtcblxuICAgIC8vIENyZWF0ZSBBUEkgcmVzb3VyY2VzIGFuZCBtZXRob2RzXG4gICAgY29uc3Qgc2FuZGJveGVzID0gdGhpcy5hcGkucm9vdC5hZGRSZXNvdXJjZSgnc2FuZGJveGVzJyk7XG4gICAgY29uc3Qgc2FuZGJveEJ5SWQgPSBzYW5kYm94ZXMuYWRkUmVzb3VyY2UoJ3tpZH0nKTtcbiAgICBjb25zdCBleHRlbmQgPSBzYW5kYm94QnlJZC5hZGRSZXNvdXJjZSgnZXh0ZW5kJyk7XG4gICAgY29uc3QgYWRtaW4gPSB0aGlzLmFwaS5yb290LmFkZFJlc291cmNlKCdhZG1pbicpO1xuICAgIGNvbnN0IGFkbWluU2FuZGJveGVzID0gYWRtaW4uYWRkUmVzb3VyY2UoJ3NhbmRib3hlcycpO1xuXG4gICAgLy8gUE9TVCAvc2FuZGJveGVzIC0gQ3JlYXRlIG5ldyBzYW5kYm94IChhdXRoZW50aWNhdGVkKVxuICAgIHNhbmRib3hlcy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnByb3Zpc2lvbkxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIEdFVCAvc2FuZGJveGVzIC0gTGlzdCB1c2VyJ3Mgc2FuZGJveGVzIChhdXRoZW50aWNhdGVkKVxuICAgIHNhbmRib3hlcy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuaW52ZW50b3J5TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gR0VUIC9zYW5kYm94ZXMve2lkfSAtIEdldCBzYW5kYm94IGRldGFpbHMgKGF1dGhlbnRpY2F0ZWQpXG4gICAgc2FuZGJveEJ5SWQuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmludmVudG9yeUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIERFTEVURSAvc2FuZGJveGVzL3tpZH0gLSBSZXF1ZXN0IGVhcmx5IHRlcm1pbmF0aW9uIChhdXRoZW50aWNhdGVkKVxuICAgIHNhbmRib3hCeUlkLmFkZE1ldGhvZCgnREVMRVRFJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5jbGVhbnVwTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUE9TVCAvc2FuZGJveGVzL3tpZH0vZXh0ZW5kIC0gUmVxdWVzdCBsZWFzZSBleHRlbnNpb24gKGF1dGhlbnRpY2F0ZWQpXG4gICAgZXh0ZW5kLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuZXh0ZW5zaW9uTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi9zYW5kYm94ZXMgLSBMaXN0IGFsbCBzYW5kYm94ZXMgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pblNhbmRib3hlcy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuaW52ZW50b3J5TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUmVxdWVzdCB3b3JrZmxvdyBlbmRwb2ludHNcbiAgICBjb25zdCByZXF1ZXN0cyA9IHRoaXMuYXBpLnJvb3QuYWRkUmVzb3VyY2UoJ3JlcXVlc3RzJyk7XG4gICAgY29uc3QgYWRtaW5SZXF1ZXN0cyA9IGFkbWluLmFkZFJlc291cmNlKCdyZXF1ZXN0cycpO1xuICAgIGNvbnN0IGFkbWluUmVxdWVzdEJ5SWQgPSBhZG1pblJlcXVlc3RzLmFkZFJlc291cmNlKCd7aWR9Jyk7XG4gICAgY29uc3QgYXBwcm92ZVJlcXVlc3QgPSBhZG1pblJlcXVlc3RCeUlkLmFkZFJlc291cmNlKCdhcHByb3ZlJyk7XG4gICAgY29uc3QgcmVqZWN0UmVxdWVzdCA9IGFkbWluUmVxdWVzdEJ5SWQuYWRkUmVzb3VyY2UoJ3JlamVjdCcpO1xuICAgIGNvbnN0IGJ1bGtBcHByb3ZlID0gYWRtaW5SZXF1ZXN0cy5hZGRSZXNvdXJjZSgnYnVsay1hcHByb3ZlJyk7XG5cbiAgICAvLyBQT1NUIC9yZXF1ZXN0cyAtIFN1Ym1pdCBuZXcgc2FuZGJveCByZXF1ZXN0IChhdXRoZW50aWNhdGVkKVxuICAgIHJlcXVlc3RzLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMucmVxdWVzdExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIEdFVCAvcmVxdWVzdHMgLSBMaXN0IHVzZXIncyByZXF1ZXN0cyAoYXV0aGVudGljYXRlZClcbiAgICByZXF1ZXN0cy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMucmVxdWVzdExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vcmVxdWVzdHMgLSBMaXN0IHBlbmRpbmcgcmVxdWVzdHMgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pblJlcXVlc3RzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5yZXF1ZXN0TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vcmVxdWVzdHMve2lkfS9hcHByb3ZlIC0gQXBwcm92ZSByZXF1ZXN0IChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYXBwcm92ZVJlcXVlc3QuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5yZXF1ZXN0TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vcmVxdWVzdHMve2lkfS9yZWplY3QgLSBSZWplY3QgcmVxdWVzdCAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIHJlamVjdFJlcXVlc3QuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5yZXF1ZXN0TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vcmVxdWVzdHMvYnVsay1hcHByb3ZlIC0gQnVsayBhcHByb3ZlIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYnVsa0FwcHJvdmUuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5yZXF1ZXN0TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gU2V0dGluZ3MgZW5kcG9pbnRzXG4gICAgY29uc3Qgc2V0dGluZ3MgPSB0aGlzLmFwaS5yb290LmFkZFJlc291cmNlKCdzZXR0aW5ncycpO1xuICAgIGNvbnN0IHNldHRpbmdzRG9tYWlucyA9IHNldHRpbmdzLmFkZFJlc291cmNlKCdkb21haW5zJyk7XG4gICAgY29uc3Qgc2V0dGluZ3NEb21haW5zVmFsaWRhdGUgPSBzZXR0aW5nc0RvbWFpbnMuYWRkUmVzb3VyY2UoJ3ZhbGlkYXRlJyk7XG4gICAgY29uc3QgYWRtaW5TZXR0aW5ncyA9IGFkbWluLmFkZFJlc291cmNlKCdzZXR0aW5ncycpO1xuICAgIGNvbnN0IGFkbWluU2V0dGluZ3NEb21haW5zID0gYWRtaW5TZXR0aW5ncy5hZGRSZXNvdXJjZSgnZG9tYWlucycpO1xuICAgIGNvbnN0IGFkbWluU2V0dGluZ3NEb21haW5CeUlkID0gYWRtaW5TZXR0aW5nc0RvbWFpbnMuYWRkUmVzb3VyY2UoJ3tkb21haW59Jyk7XG5cbiAgICAvLyBHRVQgL3NldHRpbmdzL2RvbWFpbnMgLSBQdWJsaWMgbGlzdCBvZiBhbGxvd2VkIGRvbWFpbnMgKG5vIGF1dGggLSBuZWVkZWQgZm9yIHNpZ251cClcbiAgICBzZXR0aW5nc0RvbWFpbnMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNldHRpbmdzTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBHRVQgL3NldHRpbmdzL2RvbWFpbnMvdmFsaWRhdGUgLSBWYWxpZGF0ZSBlbWFpbCBkb21haW4gKG5vIGF1dGggLSBuZWVkZWQgZm9yIHNpZ251cClcbiAgICBzZXR0aW5nc0RvbWFpbnNWYWxpZGF0ZS5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2V0dGluZ3NMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vc2V0dGluZ3MvZG9tYWlucyAtIExpc3QgZG9tYWlucyAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluU2V0dGluZ3NEb21haW5zLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zZXR0aW5nc0xhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3NldHRpbmdzL2RvbWFpbnMgLSBBZGQgZG9tYWluIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5TZXR0aW5nc0RvbWFpbnMuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zZXR0aW5nc0xhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIERFTEVURSAvYWRtaW4vc2V0dGluZ3MvZG9tYWlucy97ZG9tYWlufSAtIFJlbW92ZSBkb21haW4gKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pblNldHRpbmdzRG9tYWluQnlJZC5hZGRNZXRob2QoJ0RFTEVURScsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2V0dGluZ3NMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBVc2VyIG1hbmFnZW1lbnQgZW5kcG9pbnRzXG4gICAgY29uc3QgYWRtaW5Vc2VycyA9IGFkbWluLmFkZFJlc291cmNlKCd1c2VycycpO1xuICAgIGNvbnN0IGFkbWluVXNlckJ5SWQgPSBhZG1pblVzZXJzLmFkZFJlc291cmNlKCd7dXNlcm5hbWV9Jyk7XG5cbiAgICAvLyBHRVQgL2FkbWluL3VzZXJzIC0gTGlzdCB1c2VycyAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluVXNlcnMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnVzZXJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi91c2VycyAtIENyZWF0ZSB1c2VyIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5Vc2Vycy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnVzZXJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBERUxFVEUgL2FkbWluL3VzZXJzL3t1c2VybmFtZX0gLSBEZWxldGUgdXNlciAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluVXNlckJ5SWQuYWRkTWV0aG9kKCdERUxFVEUnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnVzZXJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi91c2Vycy97dXNlcm5hbWV9L3Jlc2V0LXBhc3N3b3JkIC0gUmVzZXQgdXNlciBwYXNzd29yZCAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGNvbnN0IHVzZXJSZXNldFBhc3N3b3JkID0gYWRtaW5Vc2VyQnlJZC5hZGRSZXNvdXJjZSgncmVzZXQtcGFzc3dvcmQnKTtcbiAgICB1c2VyUmVzZXRQYXNzd29yZC5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnVzZXJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBTQ1AgVGVtcGxhdGUgZW5kcG9pbnRzXG4gICAgY29uc3QgYWRtaW5TY3BUZW1wbGF0ZXMgPSBhZG1pbi5hZGRSZXNvdXJjZSgnc2NwLXRlbXBsYXRlcycpO1xuICAgIGNvbnN0IGFkbWluU2NwVGVtcGxhdGVCeUlkID0gYWRtaW5TY3BUZW1wbGF0ZXMuYWRkUmVzb3VyY2UoJ3tpZH0nKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vc2NwLXRlbXBsYXRlcyAtIExpc3QgdGVtcGxhdGVzIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5TY3BUZW1wbGF0ZXMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNjcExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3NjcC10ZW1wbGF0ZXMgLSBDcmVhdGUgdGVtcGxhdGUgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pblNjcFRlbXBsYXRlcy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNjcExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBVVCAvYWRtaW4vc2NwLXRlbXBsYXRlcy97aWR9IC0gVXBkYXRlIHRlbXBsYXRlIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5TY3BUZW1wbGF0ZUJ5SWQuYWRkTWV0aG9kKCdQVVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNjcExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIERFTEVURSAvYWRtaW4vc2NwLXRlbXBsYXRlcy97aWR9IC0gRGVsZXRlIHRlbXBsYXRlIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5TY3BUZW1wbGF0ZUJ5SWQuYWRkTWV0aG9kKCdERUxFVEUnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNjcExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFNDUCBBSSBlbmRwb2ludHNcbiAgICBjb25zdCBzY3BHZW5lcmF0ZSA9IGFkbWluU2NwVGVtcGxhdGVzLmFkZFJlc291cmNlKCdnZW5lcmF0ZScpO1xuICAgIGNvbnN0IHNjcFZhbGlkYXRlID0gYWRtaW5TY3BUZW1wbGF0ZXMuYWRkUmVzb3VyY2UoJ3ZhbGlkYXRlJyk7XG4gICAgY29uc3Qgc2NwU2ltdWxhdGUgPSBhZG1pblNjcFRlbXBsYXRlcy5hZGRSZXNvdXJjZSgnc2ltdWxhdGUnKTtcbiAgICBjb25zdCBzY3BFeGFtcGxlcyA9IGFkbWluU2NwVGVtcGxhdGVzLmFkZFJlc291cmNlKCdleGFtcGxlcycpO1xuICAgIGNvbnN0IHNjcFNlcnZpY2VzID0gYWRtaW5TY3BUZW1wbGF0ZXMuYWRkUmVzb3VyY2UoJ3NlcnZpY2VzJyk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi9zY3AtdGVtcGxhdGVzL2dlbmVyYXRlIC0gQUkgZ2VuZXJhdGUgU0NQIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgc2NwR2VuZXJhdGUuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zY3BBaUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3NjcC10ZW1wbGF0ZXMvdmFsaWRhdGUgLSBWYWxpZGF0ZSBTQ1AgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBzY3BWYWxpZGF0ZS5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNjcEFpTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vc2NwLXRlbXBsYXRlcy9zaW11bGF0ZSAtIFNpbXVsYXRlIFNDUCBhZ2FpbnN0IHRlc3QgYWN0aW9ucyAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIHNjcFNpbXVsYXRlLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2NwQWlMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBHRVQgL2FkbWluL3NjcC10ZW1wbGF0ZXMvZXhhbXBsZXMgLSBHZXQgZXhhbXBsZSBwcm9tcHRzIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgc2NwRXhhbXBsZXMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNjcEFpTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi9zY3AtdGVtcGxhdGVzL3NlcnZpY2VzIC0gR2V0IEFXUyBzZXJ2aWNlcyBsaXN0IChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgc2NwU2VydmljZXMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNjcEFpTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gQ291cnNlIG1hbmFnZW1lbnQgZW5kcG9pbnRzXG4gICAgY29uc3QgYWRtaW5Db3Vyc2VzID0gYWRtaW4uYWRkUmVzb3VyY2UoJ2NvdXJzZXMnKTtcbiAgICBjb25zdCBhZG1pbkNvdXJzZUJ5SWQgPSBhZG1pbkNvdXJzZXMuYWRkUmVzb3VyY2UoJ3tpZH0nKTtcbiAgICBjb25zdCBjb3Vyc2VHZW5lcmF0ZSA9IGFkbWluQ291cnNlcy5hZGRSZXNvdXJjZSgnZ2VuZXJhdGUnKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vY291cnNlcyAtIExpc3QgYWxsIGNvdXJzZXMgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pbkNvdXJzZXMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmNvdXJzZUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL2NvdXJzZXMgLSBDcmVhdGUgY291cnNlIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5Db3Vyc2VzLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuY291cnNlTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vY291cnNlcy9nZW5lcmF0ZSAtIEFJIGdlbmVyYXRlIGNvdXJzZSAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGNvdXJzZUdlbmVyYXRlLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuY291cnNlTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi9jb3Vyc2VzL3tpZH0gLSBHZXQgY291cnNlIGRldGFpbHMgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pbkNvdXJzZUJ5SWQuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmNvdXJzZUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBVVCAvYWRtaW4vY291cnNlcy97aWR9IC0gVXBkYXRlIGNvdXJzZSAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluQ291cnNlQnlJZC5hZGRNZXRob2QoJ1BVVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuY291cnNlTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gREVMRVRFIC9hZG1pbi9jb3Vyc2VzL3tpZH0gLSBEZWxldGUgY291cnNlIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5Db3Vyc2VCeUlkLmFkZE1ldGhvZCgnREVMRVRFJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5jb3Vyc2VMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBMYWIgbWFuYWdlbWVudCBlbmRwb2ludHNcbiAgICBjb25zdCBsYWJzID0gdGhpcy5hcGkucm9vdC5hZGRSZXNvdXJjZSgnbGFicycpO1xuICAgIGNvbnN0IGxhYkJ5SWQgPSBsYWJzLmFkZFJlc291cmNlKCd7aWR9Jyk7XG4gICAgY29uc3QgbGFiU3RhcnQgPSBsYWJCeUlkLmFkZFJlc291cmNlKCdzdGFydCcpO1xuICAgIGNvbnN0IGxhYlN0b3AgPSBsYWJCeUlkLmFkZFJlc291cmNlKCdzdG9wJyk7XG4gICAgY29uc3QgbGFiV2hpdGVsaXN0ID0gbGFiQnlJZC5hZGRSZXNvdXJjZSgnd2hpdGVsaXN0Jyk7XG5cbiAgICAvLyBHRVQgL2xhYnMgLSBMaXN0IHVzZXIncyBsYWJzIChhdXRoZW50aWNhdGVkKVxuICAgIGxhYnMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmxhYkxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBPU1QgL2xhYnMgLSBDcmVhdGUgbGFiIGluIHNhbmRib3ggKGF1dGhlbnRpY2F0ZWQpXG4gICAgbGFicy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmxhYkxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIEdFVCAvbGFicy97aWR9IC0gR2V0IGxhYiBkZXRhaWxzIChhdXRoZW50aWNhdGVkKVxuICAgIGxhYkJ5SWQuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmxhYkxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIERFTEVURSAvbGFicy97aWR9IC0gVGVybWluYXRlIGxhYiAoYXV0aGVudGljYXRlZClcbiAgICBsYWJCeUlkLmFkZE1ldGhvZCgnREVMRVRFJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5sYWJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9sYWJzL3tpZH0vc3RhcnQgLSBTdGFydCBsYWIgaW5zdGFuY2UgKGF1dGhlbnRpY2F0ZWQpXG4gICAgbGFiU3RhcnQuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5sYWJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9sYWJzL3tpZH0vc3RvcCAtIFN0b3AgbGFiIGluc3RhbmNlIChhdXRoZW50aWNhdGVkKVxuICAgIGxhYlN0b3AuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5sYWJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9sYWJzL3tpZH0vd2hpdGVsaXN0IC0gV2hpdGVsaXN0IElQIGZvciBTU0ggYWNjZXNzIChhdXRoZW50aWNhdGVkKVxuICAgIGxhYldoaXRlbGlzdC5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmxhYkxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIENvdXJzZSBBc3NpZ25tZW50IGVuZHBvaW50c1xuICAgIGNvbnN0IGFzc2lnbm1lbnRzID0gdGhpcy5hcGkucm9vdC5hZGRSZXNvdXJjZSgnYXNzaWdubWVudHMnKTtcbiAgICBjb25zdCBhc3NpZ25tZW50QnlJZCA9IGFzc2lnbm1lbnRzLmFkZFJlc291cmNlKCd7aWR9Jyk7XG4gICAgY29uc3QgYXNzaWdubWVudFByb2dyZXNzID0gYXNzaWdubWVudEJ5SWQuYWRkUmVzb3VyY2UoJ3Byb2dyZXNzJyk7XG4gICAgY29uc3QgYWRtaW5Bc3NpZ25tZW50cyA9IGFkbWluLmFkZFJlc291cmNlKCdhc3NpZ25tZW50cycpO1xuICAgIGNvbnN0IGFkbWluQXNzaWdubWVudEJ5SWQgPSBhZG1pbkFzc2lnbm1lbnRzLmFkZFJlc291cmNlKCd7aWR9Jyk7XG5cbiAgICAvLyBHRVQgL2Fzc2lnbm1lbnRzIC0gR2V0IHVzZXIncyBhc3NpZ25lZCBjb3Vyc2VzIChhdXRoZW50aWNhdGVkKVxuICAgIGFzc2lnbm1lbnRzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5hc3NpZ25tZW50TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gR0VUIC9hc3NpZ25tZW50cy97aWR9IC0gR2V0IHNwZWNpZmljIGFzc2lnbm1lbnQgKGF1dGhlbnRpY2F0ZWQpXG4gICAgYXNzaWdubWVudEJ5SWQuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmFzc2lnbm1lbnRMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQVVQgL2Fzc2lnbm1lbnRzL3tpZH0vcHJvZ3Jlc3MgLSBVcGRhdGUgY291cnNlIHByb2dyZXNzIChhdXRoZW50aWNhdGVkKVxuICAgIGFzc2lnbm1lbnRQcm9ncmVzcy5hZGRNZXRob2QoJ1BVVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuYXNzaWdubWVudExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vYXNzaWdubWVudHMgLSBMaXN0IGFsbCBhc3NpZ25tZW50cyAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluQXNzaWdubWVudHMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmFzc2lnbm1lbnRMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi9hc3NpZ25tZW50cyAtIEFzc2lnbiBjb3Vyc2UgdG8gdXNlcihzKSAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluQXNzaWdubWVudHMuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5hc3NpZ25tZW50TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gREVMRVRFIC9hZG1pbi9hc3NpZ25tZW50cy97aWR9IC0gUmVtb3ZlIGFzc2lnbm1lbnQgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pbkFzc2lnbm1lbnRCeUlkLmFkZE1ldGhvZCgnREVMRVRFJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5hc3NpZ25tZW50TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gVXNhZ2UgUmVwb3J0IGVuZHBvaW50c1xuICAgIGNvbnN0IHVzYWdlID0gdGhpcy5hcGkucm9vdC5hZGRSZXNvdXJjZSgndXNhZ2UnKTtcbiAgICBjb25zdCBhZG1pblVzYWdlID0gYWRtaW4uYWRkUmVzb3VyY2UoJ3VzYWdlJyk7XG5cbiAgICAvLyBHRVQgL3VzYWdlIC0gR2V0IHVzZXIncyB1c2FnZSAoYXV0aGVudGljYXRlZClcbiAgICB1c2FnZS5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMudXNhZ2VSZXBvcnRMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBHRVQgL2FkbWluL3VzYWdlIC0gR2V0IGFsbCB1c2VycycgdXNhZ2UgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pblVzYWdlLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy51c2FnZVJlcG9ydExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIExvZ2luIFRyYWNraW5nIGVuZHBvaW50c1xuICAgIGNvbnN0IGxvZ2luRXZlbnQgPSB0aGlzLmFwaS5yb290LmFkZFJlc291cmNlKCdsb2dpbi1ldmVudCcpO1xuICAgIGNvbnN0IGFkbWluTG9naW5zID0gYWRtaW4uYWRkUmVzb3VyY2UoJ2xvZ2lucycpO1xuXG4gICAgLy8gUE9TVCAvbG9naW4tZXZlbnQgLSBSZWNvcmQgYSBsb2dpbiAoYXV0aGVudGljYXRlZCAtIHByZXZlbnRzIGZha2UgbG9naW4gaW5qZWN0aW9uKVxuICAgIGxvZ2luRXZlbnQuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5sb2dpblRyYWNraW5nTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi9sb2dpbnMgLSBHZXQgbG9naW4gaGlzdG9yeSAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluTG9naW5zLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5sb2dpblRyYWNraW5nTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gT3V0cHV0IHRoZSBBUEkgVVJMXG4gICAgbmV3IGNkay5DZm5PdXRwdXQodGhpcywgJ0FwaVVybCcsIHtcbiAgICAgIHZhbHVlOiB0aGlzLmFwaS51cmwsXG4gICAgICBkZXNjcmlwdGlvbjogJ0lubm92YXRpb24gU2FuZGJveCBBUEkgVVJMJyxcbiAgICB9KTtcbiAgfVxufVxuIl19