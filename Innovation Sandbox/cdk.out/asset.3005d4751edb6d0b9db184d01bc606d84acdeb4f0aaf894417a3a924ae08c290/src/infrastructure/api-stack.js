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
        // Create API resources and methods
        const sandboxes = this.api.root.addResource('sandboxes');
        const sandboxById = sandboxes.addResource('{id}');
        const extend = sandboxById.addResource('extend');
        const admin = this.api.root.addResource('admin');
        const adminSandboxes = admin.addResource('sandboxes');
        // POST /sandboxes - Create new sandbox
        sandboxes.addMethod('POST', new apigateway.LambdaIntegration(this.provisionLambda, {
            proxy: true,
        }));
        // GET /sandboxes - List user's sandboxes
        sandboxes.addMethod('GET', new apigateway.LambdaIntegration(this.inventoryLambda, {
            proxy: true,
        }));
        // GET /sandboxes/{id} - Get sandbox details
        sandboxById.addMethod('GET', new apigateway.LambdaIntegration(this.inventoryLambda, {
            proxy: true,
        }));
        // DELETE /sandboxes/{id} - Request early termination
        sandboxById.addMethod('DELETE', new apigateway.LambdaIntegration(this.cleanupLambda, {
            proxy: true,
        }));
        // POST /sandboxes/{id}/extend - Request lease extension
        extend.addMethod('POST', new apigateway.LambdaIntegration(this.extensionLambda, {
            proxy: true,
        }));
        // GET /admin/sandboxes - List all sandboxes (admin)
        adminSandboxes.addMethod('GET', new apigateway.LambdaIntegration(this.inventoryLambda, {
            proxy: true,
        }));
        // Request workflow endpoints
        const requests = this.api.root.addResource('requests');
        const adminRequests = admin.addResource('requests');
        const adminRequestById = adminRequests.addResource('{id}');
        const approveRequest = adminRequestById.addResource('approve');
        const rejectRequest = adminRequestById.addResource('reject');
        const bulkApprove = adminRequests.addResource('bulk-approve');
        // POST /requests - Submit new sandbox request
        requests.addMethod('POST', new apigateway.LambdaIntegration(this.requestLambda, {
            proxy: true,
        }));
        // GET /requests - List user's requests
        requests.addMethod('GET', new apigateway.LambdaIntegration(this.requestLambda, {
            proxy: true,
        }));
        // GET /admin/requests - List pending requests (admin)
        adminRequests.addMethod('GET', new apigateway.LambdaIntegration(this.requestLambda, {
            proxy: true,
        }));
        // POST /admin/requests/{id}/approve - Approve request (admin)
        approveRequest.addMethod('POST', new apigateway.LambdaIntegration(this.requestLambda, {
            proxy: true,
        }));
        // POST /admin/requests/{id}/reject - Reject request (admin)
        rejectRequest.addMethod('POST', new apigateway.LambdaIntegration(this.requestLambda, {
            proxy: true,
        }));
        // POST /admin/requests/bulk-approve - Bulk approve (admin)
        bulkApprove.addMethod('POST', new apigateway.LambdaIntegration(this.requestLambda, {
            proxy: true,
        }));
        // Settings endpoints
        const settings = this.api.root.addResource('settings');
        const settingsDomains = settings.addResource('domains');
        const settingsDomainsValidate = settingsDomains.addResource('validate');
        const adminSettings = admin.addResource('settings');
        const adminSettingsDomains = adminSettings.addResource('domains');
        const adminSettingsDomainById = adminSettingsDomains.addResource('{domain}');
        // GET /settings/domains - Public list of allowed domains
        settingsDomains.addMethod('GET', new apigateway.LambdaIntegration(this.settingsLambda, {
            proxy: true,
        }));
        // GET /settings/domains/validate - Validate email domain
        settingsDomainsValidate.addMethod('GET', new apigateway.LambdaIntegration(this.settingsLambda, {
            proxy: true,
        }));
        // GET /admin/settings/domains - List domains (admin)
        adminSettingsDomains.addMethod('GET', new apigateway.LambdaIntegration(this.settingsLambda, {
            proxy: true,
        }));
        // POST /admin/settings/domains - Add domain (admin)
        adminSettingsDomains.addMethod('POST', new apigateway.LambdaIntegration(this.settingsLambda, {
            proxy: true,
        }));
        // DELETE /admin/settings/domains/{domain} - Remove domain (admin)
        adminSettingsDomainById.addMethod('DELETE', new apigateway.LambdaIntegration(this.settingsLambda, {
            proxy: true,
        }));
        // User management endpoints
        const adminUsers = admin.addResource('users');
        const adminUserById = adminUsers.addResource('{username}');
        // GET /admin/users - List users (admin)
        adminUsers.addMethod('GET', new apigateway.LambdaIntegration(this.userLambda, {
            proxy: true,
        }));
        // POST /admin/users - Create user (admin)
        adminUsers.addMethod('POST', new apigateway.LambdaIntegration(this.userLambda, {
            proxy: true,
        }));
        // DELETE /admin/users/{username} - Delete user (admin)
        adminUserById.addMethod('DELETE', new apigateway.LambdaIntegration(this.userLambda, {
            proxy: true,
        }));
        // POST /admin/users/{username}/reset-password - Reset user password (admin)
        const userResetPassword = adminUserById.addResource('reset-password');
        userResetPassword.addMethod('POST', new apigateway.LambdaIntegration(this.userLambda, {
            proxy: true,
        }));
        // SCP Template endpoints
        const adminScpTemplates = admin.addResource('scp-templates');
        const adminScpTemplateById = adminScpTemplates.addResource('{id}');
        // GET /admin/scp-templates - List templates
        adminScpTemplates.addMethod('GET', new apigateway.LambdaIntegration(this.scpLambda, {
            proxy: true,
        }));
        // POST /admin/scp-templates - Create template
        adminScpTemplates.addMethod('POST', new apigateway.LambdaIntegration(this.scpLambda, {
            proxy: true,
        }));
        // PUT /admin/scp-templates/{id} - Update template
        adminScpTemplateById.addMethod('PUT', new apigateway.LambdaIntegration(this.scpLambda, {
            proxy: true,
        }));
        // DELETE /admin/scp-templates/{id} - Delete template
        adminScpTemplateById.addMethod('DELETE', new apigateway.LambdaIntegration(this.scpLambda, {
            proxy: true,
        }));
        // SCP AI endpoints
        const scpGenerate = adminScpTemplates.addResource('generate');
        const scpValidate = adminScpTemplates.addResource('validate');
        const scpSimulate = adminScpTemplates.addResource('simulate');
        const scpExamples = adminScpTemplates.addResource('examples');
        const scpServices = adminScpTemplates.addResource('services');
        // POST /admin/scp-templates/generate - AI generate SCP
        scpGenerate.addMethod('POST', new apigateway.LambdaIntegration(this.scpAiLambda, {
            proxy: true,
        }));
        // POST /admin/scp-templates/validate - Validate SCP
        scpValidate.addMethod('POST', new apigateway.LambdaIntegration(this.scpAiLambda, {
            proxy: true,
        }));
        // POST /admin/scp-templates/simulate - Simulate SCP against test actions
        scpSimulate.addMethod('POST', new apigateway.LambdaIntegration(this.scpAiLambda, {
            proxy: true,
        }));
        // GET /admin/scp-templates/examples - Get example prompts
        scpExamples.addMethod('GET', new apigateway.LambdaIntegration(this.scpAiLambda, {
            proxy: true,
        }));
        // GET /admin/scp-templates/services - Get AWS services list
        scpServices.addMethod('GET', new apigateway.LambdaIntegration(this.scpAiLambda, {
            proxy: true,
        }));
        // Course management endpoints
        const adminCourses = admin.addResource('courses');
        const adminCourseById = adminCourses.addResource('{id}');
        const courseGenerate = adminCourses.addResource('generate');
        // GET /admin/courses - List all courses
        adminCourses.addMethod('GET', new apigateway.LambdaIntegration(this.courseLambda, {
            proxy: true,
        }));
        // POST /admin/courses - Create course
        adminCourses.addMethod('POST', new apigateway.LambdaIntegration(this.courseLambda, {
            proxy: true,
        }));
        // POST /admin/courses/generate - AI generate course
        courseGenerate.addMethod('POST', new apigateway.LambdaIntegration(this.courseLambda, {
            proxy: true,
        }));
        // GET /admin/courses/{id} - Get course details
        adminCourseById.addMethod('GET', new apigateway.LambdaIntegration(this.courseLambda, {
            proxy: true,
        }));
        // PUT /admin/courses/{id} - Update course
        adminCourseById.addMethod('PUT', new apigateway.LambdaIntegration(this.courseLambda, {
            proxy: true,
        }));
        // DELETE /admin/courses/{id} - Delete course
        adminCourseById.addMethod('DELETE', new apigateway.LambdaIntegration(this.courseLambda, {
            proxy: true,
        }));
        // Lab management endpoints
        const labs = this.api.root.addResource('labs');
        const labById = labs.addResource('{id}');
        const labStart = labById.addResource('start');
        const labStop = labById.addResource('stop');
        const labWhitelist = labById.addResource('whitelist');
        // GET /labs - List user's labs
        labs.addMethod('GET', new apigateway.LambdaIntegration(this.labLambda, {
            proxy: true,
        }));
        // POST /labs - Create lab in sandbox
        labs.addMethod('POST', new apigateway.LambdaIntegration(this.labLambda, {
            proxy: true,
        }));
        // GET /labs/{id} - Get lab details
        labById.addMethod('GET', new apigateway.LambdaIntegration(this.labLambda, {
            proxy: true,
        }));
        // DELETE /labs/{id} - Terminate lab
        labById.addMethod('DELETE', new apigateway.LambdaIntegration(this.labLambda, {
            proxy: true,
        }));
        // POST /labs/{id}/start - Start lab instance
        labStart.addMethod('POST', new apigateway.LambdaIntegration(this.labLambda, {
            proxy: true,
        }));
        // POST /labs/{id}/stop - Stop lab instance
        labStop.addMethod('POST', new apigateway.LambdaIntegration(this.labLambda, {
            proxy: true,
        }));
        // POST /labs/{id}/whitelist - Whitelist IP for SSH access
        labWhitelist.addMethod('POST', new apigateway.LambdaIntegration(this.labLambda, {
            proxy: true,
        }));
        // Course Assignment endpoints
        const assignments = this.api.root.addResource('assignments');
        const assignmentById = assignments.addResource('{id}');
        const assignmentProgress = assignmentById.addResource('progress');
        const adminAssignments = admin.addResource('assignments');
        const adminAssignmentById = adminAssignments.addResource('{id}');
        // GET /assignments - Get user's assigned courses
        assignments.addMethod('GET', new apigateway.LambdaIntegration(this.assignmentLambda, {
            proxy: true,
        }));
        // GET /assignments/{id} - Get specific assignment
        assignmentById.addMethod('GET', new apigateway.LambdaIntegration(this.assignmentLambda, {
            proxy: true,
        }));
        // PUT /assignments/{id}/progress - Update course progress
        assignmentProgress.addMethod('PUT', new apigateway.LambdaIntegration(this.assignmentLambda, {
            proxy: true,
        }));
        // GET /admin/assignments - List all assignments (admin)
        adminAssignments.addMethod('GET', new apigateway.LambdaIntegration(this.assignmentLambda, {
            proxy: true,
        }));
        // POST /admin/assignments - Assign course to user(s)
        adminAssignments.addMethod('POST', new apigateway.LambdaIntegration(this.assignmentLambda, {
            proxy: true,
        }));
        // DELETE /admin/assignments/{id} - Remove assignment
        adminAssignmentById.addMethod('DELETE', new apigateway.LambdaIntegration(this.assignmentLambda, {
            proxy: true,
        }));
        // Usage Report endpoints
        const usage = this.api.root.addResource('usage');
        const adminUsage = admin.addResource('usage');
        // GET /usage - Get user's usage
        usage.addMethod('GET', new apigateway.LambdaIntegration(this.usageReportLambda, {
            proxy: true,
        }));
        // GET /admin/usage - Get all users' usage (admin)
        adminUsage.addMethod('GET', new apigateway.LambdaIntegration(this.usageReportLambda, {
            proxy: true,
        }));
        // Output the API URL
        new cdk.CfnOutput(this, 'ApiUrl', {
            value: this.api.url,
            description: 'Innovation Sandbox API URL',
        });
    }
}
exports.SandboxApiStack = SandboxApiStack;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYXBpLXN0YWNrLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vc3JjL2luZnJhc3RydWN0dXJlL2FwaS1zdGFjay50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUE7Ozs7R0FJRzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBRUgsaURBQW1DO0FBQ25DLHVFQUF5RDtBQUN6RCwrREFBaUQ7QUFDakQseURBQTJDO0FBQzNDLG1FQUFxRDtBQWNyRDs7O0dBR0c7QUFDSCxNQUFhLGVBQWdCLFNBQVEsR0FBRyxDQUFDLEtBQUs7SUFDNUIsR0FBRyxDQUFxQjtJQUN4QixlQUFlLENBQWtCO0lBQ2pDLGVBQWUsQ0FBa0I7SUFDakMsZUFBZSxDQUFrQjtJQUNqQyxpQkFBaUIsQ0FBa0I7SUFDbkMsYUFBYSxDQUFrQjtJQUMvQixhQUFhLENBQWtCO0lBQy9CLGNBQWMsQ0FBa0I7SUFDaEMsVUFBVSxDQUFrQjtJQUM1QixTQUFTLENBQWtCO0lBQzNCLFdBQVcsQ0FBa0I7SUFDN0IsWUFBWSxDQUFrQjtJQUM5QixZQUFZLENBQWlCO0lBQzdCLFNBQVMsQ0FBa0I7SUFDM0IsU0FBUyxDQUFpQjtJQUMxQixtQkFBbUIsQ0FBa0I7SUFDckMsZ0JBQWdCLENBQWtCO0lBQ2xDLGdCQUFnQixDQUFpQjtJQUNqQyxpQkFBaUIsQ0FBa0I7SUFFbkQsWUFBWSxLQUFnQixFQUFFLEVBQVUsRUFBRSxLQUFvQjtRQUM1RCxLQUFLLENBQUMsS0FBSyxFQUFFLEVBQUUsRUFBRSxLQUFLLENBQUMsQ0FBQztRQUV4Qiw0REFBNEQ7UUFDNUQsTUFBTSxVQUFVLEdBQUcsSUFBSSxHQUFHLENBQUMsSUFBSSxDQUFDLElBQUksRUFBRSxtQkFBbUIsRUFBRTtZQUN6RCxTQUFTLEVBQUUsSUFBSSxHQUFHLENBQUMsZ0JBQWdCLENBQUMsc0JBQXNCLENBQUM7WUFDM0QsZUFBZSxFQUFFO2dCQUNmLEdBQUcsQ0FBQyxhQUFhLENBQUMsd0JBQXdCLENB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QUMsV0FBVyxDQUFDLE9BQU8sQ0FBQyxDQUFDO1FBQ2pELE1BQU0sVUFBVSxHQUFHLEtBQUssQ0FBQyxXQUFXLENBQUMsT0FBTyxDQUFDLENBQUM7UUFFOUMsZ0NBQWdDO1FBQ2hDLEtBQUssQ0FBQyxTQUFTLENBQUMsS0FBSyxFQUFFLElBQUksVUFBVSxDQUFDLGlCQUFpQixDQUFDLElBQUksQ0FBQyxpQkFBaUIsRUFBRTtZQUM5RSxLQUFLLEVBQUUsSUFBSTtTQUNaLENBQUMsQ0FBQyxDQUFDO1FBRUosa0RBQWtEO1FBQ2xELFVBQVUsQ0FBQyxTQUFTLENBQUMsS0FBSyxFQUFFLElBQUksVUFBVSxDQUFDLGlCQUFpQixDQUFDLElBQUksQ0FBQyxpQkFBaUIsRUFBRTtZQUNuRixLQUFLLEVBQUUsSUFBSTtTQUNaLENBQUMsQ0FBQyxDQUFDO1FBRUoscUJBQXFCO1FBQ3JCLElBQUksR0FBRyxDQUFDLFNBQVMsQ0FBQyxJQUFJLEVBQUUsUUFBUSxFQUFFO1lBQ2hDLEtBQUssRUFBRSxJQUFJLENBQUMsR0FBRyxDQUFDLEdBQUc7WUFDbkIsV0FBVyxFQUFFLDRCQUE0QjtTQUMxQyxDQUFDLENBQUM7SUFDTCxDQUFDO0NBQ0Y7QUF2dkJELDBDQXV2QkMiLCJzb3VyY2VzQ29udGVudCI6WyIvKipcbiAqIENESyBTdGFjayBmb3IgQVBJIEdhdGV3YXkgYW5kIExhbWJkYSBpbnRlZ3JhdGlvblxuICogXG4gKiBSZXF1aXJlbWVudHM6IDEuMSwgNS4xLCA2LjFcbiAqL1xuXG5pbXBvcnQgKiBhcyBjZGsgZnJvbSAnYXdzLWNkay1saWInO1xuaW1wb3J0ICogYXMgYXBpZ2F0ZXdheSBmcm9tICdhd3MtY2RrLWxpYi9hd3MtYXBpZ2F0ZXdheSc7XG5pbXBvcnQgKiBhcyBsYW1iZGEgZnJvbSAnYXdzLWNkay1saWIvYXdzLWxhbWJkYSc7XG5pbXBvcnQgKiBhcyBpYW0gZnJvbSAnYXdzLWNkay1saWIvYXdzLWlhbSc7XG5pbXBvcnQgKiBhcyBkeW5hbW9kYiBmcm9tICdhd3MtY2RrLWxpYi9hd3MtZHluYW1vZGInO1xuaW1wb3J0ICogYXMgc25zIGZyb20gJ2F3cy1jZGstbGliL2F3cy1zbnMnO1xuaW1wb3J0IHsgQ29uc3RydWN0IH0gZnJvbSAnY29uc3RydWN0cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgQXBpU3RhY2tQcm9wcyBleHRlbmRzIGNkay5TdGFja1Byb3BzIHtcbiAgc2FuZGJveFRhYmxlOiBkeW5hbW9kYi5JVGFibGU7XG4gIHJlcXVlc3RzVGFibGU6IGR5bmFtb2RiLklUYWJsZTtcbiAgc2V0dGluZ3NUYWJsZTogZHluYW1vZGIuSVRhYmxlO1xuICB1c2VyTm90aWZpY2F0aW9uVG9waWM/OiBzbnMuSVRvcGljO1xuICBhZG1pbk5vdGlmaWNhdGlvblRvcGljPzogc25zLklUb3BpYztcbiAgcm9sZUNyZWF0b3JMYW1iZGE/OiBsYW1iZGEuSUZ1bmN0aW9uO1xuICB1c2VyUG9vbElkPzogc3RyaW5nO1xufVxuXG4vKipcbiAqIENESyBTdGFjayB0aGF0IGNyZWF0ZXMgQVBJIEdhdGV3YXkgUkVTVCBBUEkgYW5kIExhbWJkYSBmdW5jdGlvbnNcbiAqIGZvciB0aGUgSW5ub3ZhdGlvbiBTYW5kYm94IHN5c3RlbS5cbiAqL1xuZXhwb3J0IGNsYXNzIFNhbmRib3hBcGlTdGFjayBleHRlbmRzIGNkay5TdGFjayB7XG4gIHB1YmxpYyByZWFkb25seSBhcGk6IGFwaWdhdGV3YXkuUmVzdEFwaTtcbiAgcHVibGljIHJlYWRvbmx5IHByb3Zpc2lvbkxhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgaW52ZW50b3J5TGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBleHRlbnNpb25MYW1iZGE6IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IGJ1ZGdldEFsZXJ0TGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBjbGVhbnVwTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSByZXF1ZXN0TGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBzZXR0aW5nc0xhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgdXNlckxhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgc2NwTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBzY3BBaUxhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgY291cnNlTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBjb3Vyc2VzVGFibGU6IGR5bmFtb2RiLlRhYmxlO1xuICBwdWJsaWMgcmVhZG9ubHkgbGFiTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBsYWJzVGFibGU6IGR5bmFtb2RiLlRhYmxlO1xuICBwdWJsaWMgcmVhZG9ubHkgbGFiU3RhdHVzU3luY0xhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgYXNzaWdubWVudExhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgYXNzaWdubWVudHNUYWJsZTogZHluYW1vZGIuVGFibGU7XG4gIHB1YmxpYyByZWFkb25seSB1c2FnZVJlcG9ydExhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuXG4gIGNvbnN0cnVjdG9yKHNjb3BlOiBDb25zdHJ1Y3QsIGlkOiBzdHJpbmcsIHByb3BzOiBBcGlTdGFja1Byb3BzKSB7XG4gICAgc3VwZXIoc2NvcGUsIGlkLCBwcm9wcyk7XG5cbiAgICAvLyBDcmVhdGUgSUFNIHJvbGUgZm9yIExhbWJkYSBmdW5jdGlvbnMgd2l0aCBEeW5hbW9EQiBhY2Nlc3NcbiAgICBjb25zdCBsYW1iZGFSb2xlID0gbmV3IGlhbS5Sb2xlKHRoaXMsICdTYW5kYm94TGFtYmRhUm9sZScsIHtcbiAgICAgIGFzc3VtZWRCeTogbmV3IGlhbS5TZXJ2aWNlUHJpbmNpcGFsKCdsYW1iZGEuYW1hem9uYXdzLmNvbScpLFxuICAgICAgbWFuYWdlZFBvbGljaWVzOiBbXG4gICAgICAgIGlhbS5NYW5hZ2VkUG9saWN5LmZyb21Bd3NNYW5hZ2VkUG9saWN5TmFtZSgnc2VydmljZS1yb2xlL0FXU0xhbWJkYUJhc2ljRXhlY3V0aW9uUm9sZScpLFxuICAgICAgXSxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IER5bmFtb0RCIHBlcm1pc3Npb25zXG4gICAgcHJvcHMuc2FuZGJveFRhYmxlLmdyYW50UmVhZFdyaXRlRGF0YShsYW1iZGFSb2xlKTtcblxuXG4gICAgLy8gQWRkIE9yZ2FuaXphdGlvbnMgcGVybWlzc2lvbnMgZm9yIHByb3Zpc2lvbmluZ1xuICAgIGxhbWJkYVJvbGUuYWRkVG9Qb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogW1xuICAgICAgICAnb3JnYW5pemF0aW9uczpDcmVhdGVBY2NvdW50JyxcbiAgICAgICAgJ29yZ2FuaXphdGlvbnM6RGVzY3JpYmVBY2NvdW50JyxcbiAgICAgICAgJ29yZ2FuaXphdGlvbnM6TW92ZUFjY291bnQnLFxuICAgICAgICAnb3JnYW5pemF0aW9uczpMaXN0QWNjb3VudHMnLFxuICAgICAgICAnb3JnYW5pemF0aW9uczpMaXN0QWNjb3VudHNGb3JQYXJlbnQnLFxuICAgICAgXSxcbiAgICAgIHJlc291cmNlczogWycqJ10sXG4gICAgfSkpO1xuXG4gICAgLy8gQWRkIEJ1ZGdldHMgcGVybWlzc2lvbnNcbiAgICBsYW1iZGFSb2xlLmFkZFRvUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgIGVmZmVjdDogaWFtLkVmZmVjdC5BTExPVyxcbiAgICAgIGFjdGlvbnM6IFtcbiAgICAgICAgJ2J1ZGdldHM6Q3JlYXRlQnVkZ2V0JyxcbiAgICAgICAgJ2J1ZGdldHM6TW9kaWZ5QnVkZ2V0JyxcbiAgICAgICAgJ2J1ZGdldHM6Vmlld0J1ZGdldCcsXG4gICAgICBdLFxuICAgICAgcmVzb3VyY2VzOiBbJyonXSxcbiAgICB9KSk7XG5cbiAgICAvLyBBZGQgU05TIHBlcm1pc3Npb25zIGZvciBub3RpZmljYXRpb25zXG4gICAgaWYgKHByb3BzLnVzZXJOb3RpZmljYXRpb25Ub3BpYykge1xuICAgICAgcHJvcHMudXNlck5vdGlmaWNhdGlvblRvcGljLmdyYW50UHVibGlzaChsYW1iZGFSb2xlKTtcbiAgICB9XG4gICAgaWYgKHByb3BzLmFkbWluTm90aWZpY2F0aW9uVG9waWMpIHtcbiAgICAgIHByb3BzLmFkbWluTm90aWZpY2F0aW9uVG9waWMuZ3JhbnRQdWJsaXNoKGxhbWJkYVJvbGUpO1xuICAgIH1cblxuICAgIC8vIENvbW1vbiBMYW1iZGEgZW52aXJvbm1lbnQgdmFyaWFibGVzXG4gICAgY29uc3QgY29tbW9uRW52ID0ge1xuICAgICAgU0FOREJPWF9UQUJMRV9OQU1FOiBwcm9wcy5zYW5kYm94VGFibGUudGFibGVOYW1lLFxuICAgICAgVVNFUl9OT1RJRklDQVRJT05fVE9QSUNfQVJOOiBwcm9wcy51c2VyTm90aWZpY2F0aW9uVG9waWM/LnRvcGljQXJuID8/ICcnLFxuICAgICAgQURNSU5fTk9USUZJQ0FUSU9OX1RPUElDX0FSTjogcHJvcHMuYWRtaW5Ob3RpZmljYXRpb25Ub3BpYz8udG9waWNBcm4gPz8gJycsXG4gICAgfTtcblxuICAgIC8vIFByb3Zpc2lvbiBMYW1iZGEgLSBQT1NUIC9zYW5kYm94ZXNcbiAgICAvLyBSZXF1aXJlbWVudHM6IDEuMSwgMS4yLCAxLjMsIDEuNCwgMS41LCAyLjFcbiAgICB0aGlzLnByb3Zpc2lvbkxhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1Byb3Zpc2lvbkhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvcHJvdmlzaW9uLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcyg2MCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICAuLi5jb21tb25FbnYsXG4gICAgICAgIFJPTEVfQ1JFQVRPUl9BUk46IHByb3BzLnJvbGVDcmVhdG9yTGFtYmRhPy5mdW5jdGlvbkFybiA/PyAnJyxcbiAgICAgICAgQVdTX0FDQ09VTlRfSUQ6IGNkay5Bd3MuQUNDT1VOVF9JRCxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgc2FuZGJveCBwcm92aXNpb25pbmcgcmVxdWVzdHMnLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgcGVybWlzc2lvbiB0byBpbnZva2Ugcm9sZSBjcmVhdG9yXG4gICAgaWYgKHByb3BzLnJvbGVDcmVhdG9yTGFtYmRhKSB7XG4gICAgICBwcm9wcy5yb2xlQ3JlYXRvckxhbWJkYS5ncmFudEludm9rZSh0aGlzLnByb3Zpc2lvbkxhbWJkYSk7XG4gICAgfVxuXG4gICAgLy8gSW52ZW50b3J5IExhbWJkYSAtIEdFVCAvc2FuZGJveGVzLCBHRVQgL2FkbWluL3NhbmRib3hlc1xuICAgIC8vIFJlcXVpcmVtZW50czogNi4xLCA2LjIsIDYuNFxuICAgIHRoaXMuaW52ZW50b3J5TGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnSW52ZW50b3J5SGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9pbnZlbnRvcnktaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDE1KSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiBjb21tb25FbnYsXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgc2FuZGJveCBpbnZlbnRvcnkgcXVlcmllcycsXG4gICAgfSk7XG5cbiAgICAvLyBFeHRlbnNpb24gTGFtYmRhIC0gUE9TVCAvc2FuZGJveGVzL3tpZH0vZXh0ZW5kXG4gICAgLy8gUmVxdWlyZW1lbnRzOiA1LjEsIDUuMiwgNS4zLCA1LjRcbiAgICB0aGlzLmV4dGVuc2lvbkxhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ0V4dGVuc2lvbkhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvZXh0ZW5zaW9uLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygxNSksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDogY29tbW9uRW52LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIGxlYXNlIGV4dGVuc2lvbiByZXF1ZXN0cycsXG4gICAgfSk7XG5cbiAgICAvLyBCdWRnZXQgQWxlcnQgTGFtYmRhIC0gU05TIHRyaWdnZXJcbiAgICAvLyBSZXF1aXJlbWVudHM6IDIuMiwgMi4zLCAyLjVcbiAgICB0aGlzLmJ1ZGdldEFsZXJ0TGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnQnVkZ2V0QWxlcnRIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL2J1ZGdldC1hbGVydC1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMzApLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZW52aXJvbm1lbnQ6IGNvbW1vbkVudixcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBidWRnZXQgYWxlcnQgbm90aWZpY2F0aW9ucycsXG4gICAgfSk7XG5cbiAgICAvLyBDbGVhbnVwIExhbWJkYSAtIEV2ZW50QnJpZGdlIHRyaWdnZXJcbiAgICAvLyBSZXF1aXJlbWVudHM6IDQuMSwgNC4yLCA0LjMsIDQuNFxuICAgIHRoaXMuY2xlYW51cExhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ0NsZWFudXBIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL2NsZWFudXAtaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5taW51dGVzKDUpLFxuICAgICAgbWVtb3J5U2l6ZTogNTEyLFxuICAgICAgZW52aXJvbm1lbnQ6IGNvbW1vbkVudixcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBzY2hlZHVsZWQgc2FuZGJveCBjbGVhbnVwJyxcbiAgICB9KTtcblxuICAgIC8vIFJlcXVlc3QgSGFuZGxlciAtIEFwcHJvdmFsIHdvcmtmbG93XG4gICAgdGhpcy5yZXF1ZXN0TGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnUmVxdWVzdEhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvcmVxdWVzdC1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoNjApLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZW52aXJvbm1lbnQ6IHtcbiAgICAgICAgLi4uY29tbW9uRW52LFxuICAgICAgICBSRVFVRVNUU19UQUJMRV9OQU1FOiBwcm9wcy5yZXF1ZXN0c1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgICAgUk9MRV9DUkVBVE9SX0FSTjogcHJvcHMucm9sZUNyZWF0b3JMYW1iZGE/LmZ1bmN0aW9uQXJuID8/ICcnLFxuICAgICAgICBBV1NfQUNDT1VOVF9JRDogY2RrLkF3cy5BQ0NPVU5UX0lELFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBzYW5kYm94IHJlcXVlc3QgYXBwcm92YWwgd29ya2Zsb3cnLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgcmVxdWVzdCBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgcHJvcHMucmVxdWVzdHNUYWJsZS5ncmFudFJlYWRXcml0ZURhdGEodGhpcy5yZXF1ZXN0TGFtYmRhKTtcbiAgICBpZiAocHJvcHMucm9sZUNyZWF0b3JMYW1iZGEpIHtcbiAgICAgIHByb3BzLnJvbGVDcmVhdG9yTGFtYmRhLmdyYW50SW52b2tlKHRoaXMucmVxdWVzdExhbWJkYSk7XG4gICAgfVxuXG4gICAgLy8gU2V0dGluZ3MgSGFuZGxlciAtIERvbWFpbiBtYW5hZ2VtZW50XG4gICAgdGhpcy5zZXR0aW5nc0xhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1NldHRpbmdzSGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9zZXR0aW5ncy1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMTUpLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZW52aXJvbm1lbnQ6IHtcbiAgICAgICAgU0VUVElOR1NfVEFCTEVfTkFNRTogcHJvcHMuc2V0dGluZ3NUYWJsZS50YWJsZU5hbWUsXG4gICAgICB9LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIHNldHRpbmdzIGFuZCBkb21haW4gbWFuYWdlbWVudCcsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBzZXR0aW5ncyBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgcHJvcHMuc2V0dGluZ3NUYWJsZS5ncmFudFJlYWRXcml0ZURhdGEodGhpcy5zZXR0aW5nc0xhbWJkYSk7XG5cbiAgICAvLyBVc2VyIEhhbmRsZXIgLSBVc2VyIG1hbmFnZW1lbnQgKGFkbWluKVxuICAgIHRoaXMudXNlckxhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1VzZXJIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL3VzZXItaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDMwKSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIFVTRVJfUE9PTF9JRDogcHJvcHMudXNlclBvb2xJZCA/PyAnJyxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgdXNlciBtYW5hZ2VtZW50IGZvciBhZG1pbnMnLFxuICAgIH0pO1xuXG4gICAgLy8gU0NQIFRlbXBsYXRlIEhhbmRsZXJcbiAgICB0aGlzLnNjcExhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1NDUEhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvc2NwLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygxNSksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICBTRVRUSU5HU19UQUJMRV9OQU1FOiBwcm9wcy5zZXR0aW5nc1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgU0NQIHRlbXBsYXRlIG1hbmFnZW1lbnQnLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgU0NQIGhhbmRsZXIgcGVybWlzc2lvbnNcbiAgICBwcm9wcy5zZXR0aW5nc1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLnNjcExhbWJkYSk7XG5cbiAgICAvLyBTQ1AgQUkgSGFuZGxlciAtIEdlbmVyYXRlIGFuZCB2YWxpZGF0ZSBTQ1BzIHVzaW5nIEJlZHJvY2tcbiAgICB0aGlzLnNjcEFpTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnU0NQQUlIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL3NjcC1haS1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoNjApLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZGVzY3JpcHRpb246ICdBSS1wb3dlcmVkIFNDUCBnZW5lcmF0aW9uIGFuZCB2YWxpZGF0aW9uJyxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IEJlZHJvY2sgcGVybWlzc2lvbnNcbiAgICB0aGlzLnNjcEFpTGFtYmRhLmFkZFRvUm9sZVBvbGljeShuZXcgaWFtLlBvbGljeVN0YXRlbWVudCh7XG4gICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICBhY3Rpb25zOiBbJ2JlZHJvY2s6SW52b2tlTW9kZWwnXSxcbiAgICAgIHJlc291cmNlczogWydhcm46YXdzOmJlZHJvY2s6Kjo6Zm91bmRhdGlvbi1tb2RlbC9hbnRocm9waWMuY2xhdWRlLTMtaGFpa3UtMjAyNDAzMDctdjE6MCddLFxuICAgIH0pKTtcblxuICAgIC8vIENyZWF0ZSBDb3Vyc2VzIER5bmFtb0RCIHRhYmxlXG4gICAgdGhpcy5jb3Vyc2VzVGFibGUgPSBuZXcgZHluYW1vZGIuVGFibGUodGhpcywgJ0NvdXJzZXNUYWJsZScsIHtcbiAgICAgIHRhYmxlTmFtZTogJ1NhbmRib3hDb3Vyc2VzJyxcbiAgICAgIHBhcnRpdGlvbktleTogeyBuYW1lOiAnaWQnLCB0eXBlOiBkeW5hbW9kYi5BdHRyaWJ1dGVUeXBlLlNUUklORyB9LFxuICAgICAgYmlsbGluZ01vZGU6IGR5bmFtb2RiLkJpbGxpbmdNb2RlLlBBWV9QRVJfUkVRVUVTVCxcbiAgICAgIHJlbW92YWxQb2xpY3k6IGNkay5SZW1vdmFsUG9saWN5LkRFU1RST1ksXG4gICAgfSk7XG5cbiAgICAvLyBDb3Vyc2UgSGFuZGxlciAtIENvdXJzZSBtYW5hZ2VtZW50XG4gICAgdGhpcy5jb3Vyc2VMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdDb3Vyc2VIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL2NvdXJzZS1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMTIwKSxcbiAgICAgIG1lbW9yeVNpemU6IDUxMixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIENPVVJTRVNfVEFCTEVfTkFNRTogdGhpcy5jb3Vyc2VzVGFibGUudGFibGVOYW1lLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBjb3Vyc2UgbWFuYWdlbWVudCBhbmQgQUkgZ2VuZXJhdGlvbicsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBDb3Vyc2UgaGFuZGxlciBwZXJtaXNzaW9uc1xuICAgIHRoaXMuY291cnNlc1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLmNvdXJzZUxhbWJkYSk7XG4gICAgdGhpcy5jb3Vyc2VMYW1iZGEuYWRkVG9Sb2xlUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgIGVmZmVjdDogaWFtLkVmZmVjdC5BTExPVyxcbiAgICAgIGFjdGlvbnM6IFsnYmVkcm9jazpJbnZva2VNb2RlbCddLFxuICAgICAgcmVzb3VyY2VzOiBbJ2Fybjphd3M6YmVkcm9jazoqOjpmb3VuZGF0aW9uLW1vZGVsL2FudGhyb3BpYy5jbGF1ZGUtMy1oYWlrdS0yMDI0MDMwNy12MTowJ10sXG4gICAgfSkpO1xuXG4gICAgLy8gQ3JlYXRlIExhYnMgRHluYW1vREIgdGFibGVcbiAgICB0aGlzLmxhYnNUYWJsZSA9IG5ldyBkeW5hbW9kYi5UYWJsZSh0aGlzLCAnTGFic1RhYmxlJywge1xuICAgICAgdGFibGVOYW1lOiAnU2FuZGJveExhYnMnLFxuICAgICAgcGFydGl0aW9uS2V5OiB7IG5hbWU6ICdpZCcsIHR5cGU6IGR5bmFtb2RiLkF0dHJpYnV0ZVR5cGUuU1RSSU5HIH0sXG4gICAgICBiaWxsaW5nTW9kZTogZHluYW1vZGIuQmlsbGluZ01vZGUuUEFZX1BFUl9SRVFVRVNULFxuICAgICAgcmVtb3ZhbFBvbGljeTogY2RrLlJlbW92YWxQb2xpY3kuREVTVFJPWSxcbiAgICB9KTtcblxuICAgIC8vIExhYiBIYW5kbGVyIC0gTGFiIGVudmlyb25tZW50IG1hbmFnZW1lbnRcbiAgICB0aGlzLmxhYkxhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ0xhYkhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvbGFiLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcyg2MCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICBMQUJTX1RBQkxFX05BTUU6IHRoaXMubGFic1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgICAgU0FOREJPWF9UQUJMRV9OQU1FOiBwcm9wcy5zYW5kYm94VGFibGUudGFibGVOYW1lLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBsYWIgZW52aXJvbm1lbnQgcHJvdmlzaW9uaW5nIGluIHNhbmRib3hlcycsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBMYWIgaGFuZGxlciBwZXJtaXNzaW9uc1xuICAgIHRoaXMubGFic1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLmxhYkxhbWJkYSk7XG4gICAgcHJvcHMuc2FuZGJveFRhYmxlLmdyYW50UmVhZERhdGEodGhpcy5sYWJMYW1iZGEpO1xuICAgIHRoaXMubGFiTGFtYmRhLmFkZFRvUm9sZVBvbGljeShuZXcgaWFtLlBvbGljeVN0YXRlbWVudCh7XG4gICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICBhY3Rpb25zOiBbJ3N0czpBc3N1bWVSb2xlJ10sXG4gICAgICByZXNvdXJjZXM6IFsnYXJuOmF3czppYW06Oio6cm9sZS9TYW5kYm94Um9sZS0qJ10sXG4gICAgfSkpO1xuICAgIFxuICAgIC8vIEdyYW50IEVDMiBwZXJtaXNzaW9ucyBmb3IgbGFiIHByb3Zpc2lvbmluZyBpbiBjdXJyZW50IGFjY291bnRcbiAgICB0aGlzLmxhYkxhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogW1xuICAgICAgICAnZWMyOlJ1bkluc3RhbmNlcycsXG4gICAgICAgICdlYzI6VGVybWluYXRlSW5zdGFuY2VzJyxcbiAgICAgICAgJ2VjMjpTdGFydEluc3RhbmNlcycsXG4gICAgICAgICdlYzI6U3RvcEluc3RhbmNlcycsXG4gICAgICAgICdlYzI6RGVzY3JpYmVJbnN0YW5jZXMnLFxuICAgICAgICAnZWMyOkRlc2NyaWJlU2VjdXJpdHlHcm91cHMnLFxuICAgICAgICAnZWMyOkF1dGhvcml6ZVNlY3VyaXR5R3JvdXBJbmdyZXNzJyxcbiAgICAgICAgJ2VjMjpSZXZva2VTZWN1cml0eUdyb3VwSW5ncmVzcycsXG4gICAgICAgICdlYzI6Q3JlYXRlVGFncycsXG4gICAgICAgICdlYzI6RGVzY3JpYmVTdWJuZXRzJyxcbiAgICAgICAgJ2VjMjpEZXNjcmliZVZwY3MnLFxuICAgICAgXSxcbiAgICAgIHJlc291cmNlczogWycqJ10sXG4gICAgfSkpO1xuICAgIFxuICAgIC8vIEdyYW50IElBTSBwYXNzIHJvbGUgZm9yIEVDMiBpbnN0YW5jZSBwcm9maWxlXG4gICAgdGhpcy5sYWJMYW1iZGEuYWRkVG9Sb2xlUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgIGVmZmVjdDogaWFtLkVmZmVjdC5BTExPVyxcbiAgICAgIGFjdGlvbnM6IFsnaWFtOlBhc3NSb2xlJ10sXG4gICAgICByZXNvdXJjZXM6IFsnKiddLFxuICAgICAgY29uZGl0aW9uczoge1xuICAgICAgICBTdHJpbmdFcXVhbHM6IHtcbiAgICAgICAgICAnaWFtOlBhc3NlZFRvU2VydmljZSc6ICdlYzIuYW1hem9uYXdzLmNvbScsXG4gICAgICAgIH0sXG4gICAgICB9LFxuICAgIH0pKTtcblxuICAgIC8vIExhYiBTdGF0dXMgU3luYyBMYW1iZGEgLSBTY2hlZHVsZWQgc3luYyBvZiBFQzIgaW5zdGFuY2Ugc3RhdHVzIHRvIER5bmFtb0RCXG4gICAgdGhpcy5sYWJTdGF0dXNTeW5jTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnTGFiU3RhdHVzU3luY0hhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvbGFiLXN0YXR1cy1zeW5jLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcyg2MCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICBMQUJTX1RBQkxFX05BTUU6IHRoaXMubGFic1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgICAgU0FOREJPWF9UQUJMRV9OQU1FOiBwcm9wcy5zYW5kYm94VGFibGUudGFibGVOYW1lLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnU3luY3MgbGFiIEVDMiBpbnN0YW5jZSBzdGF0dXMgdG8gRHluYW1vREIgb24gc2NoZWR1bGUnLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgTGFiIFN0YXR1cyBTeW5jIGhhbmRsZXIgcGVybWlzc2lvbnNcbiAgICB0aGlzLmxhYnNUYWJsZS5ncmFudFJlYWRXcml0ZURhdGEodGhpcy5sYWJTdGF0dXNTeW5jTGFtYmRhKTtcbiAgICBwcm9wcy5zYW5kYm94VGFibGUuZ3JhbnRSZWFkRGF0YSh0aGlzLmxhYlN0YXR1c1N5bmNMYW1iZGEpO1xuICAgIHRoaXMubGFiU3RhdHVzU3luY0xhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogWydzdHM6QXNzdW1lUm9sZSddLFxuICAgICAgcmVzb3VyY2VzOiBbJ2Fybjphd3M6aWFtOjoqOnJvbGUvU2FuZGJveFJvbGUtKiddLFxuICAgIH0pKTtcbiAgICB0aGlzLmxhYlN0YXR1c1N5bmNMYW1iZGEuYWRkVG9Sb2xlUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgIGVmZmVjdDogaWFtLkVmZmVjdC5BTExPVyxcbiAgICAgIGFjdGlvbnM6IFsnZWMyOkRlc2NyaWJlSW5zdGFuY2VzJ10sXG4gICAgICByZXNvdXJjZXM6IFsnKiddLFxuICAgIH0pKTtcblxuICAgIC8vIENyZWF0ZSBDb3Vyc2UgQXNzaWdubWVudHMgRHluYW1vREIgdGFibGVcbiAgICB0aGlzLmFzc2lnbm1lbnRzVGFibGUgPSBuZXcgZHluYW1vZGIuVGFibGUodGhpcywgJ0Fzc2lnbm1lbnRzVGFibGUnLCB7XG4gICAgICB0YWJsZU5hbWU6ICdDb3Vyc2VBc3NpZ25tZW50cycsXG4gICAgICBwYXJ0aXRpb25LZXk6IHsgbmFtZTogJ2lkJywgdHlwZTogZHluYW1vZGIuQXR0cmlidXRlVHlwZS5TVFJJTkcgfSxcbiAgICAgIGJpbGxpbmdNb2RlOiBkeW5hbW9kYi5CaWxsaW5nTW9kZS5QQVlfUEVSX1JFUVVFU1QsXG4gICAgICByZW1vdmFsUG9saWN5OiBjZGsuUmVtb3ZhbFBvbGljeS5ERVNUUk9ZLFxuICAgIH0pO1xuXG4gICAgLy8gQ291cnNlIEFzc2lnbm1lbnQgSGFuZGxlclxuICAgIHRoaXMuYXNzaWdubWVudExhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ0Fzc2lnbm1lbnRIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL2NvdXJzZS1hc3NpZ25tZW50LWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygzMCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICBBU1NJR05NRU5UU19UQUJMRV9OQU1FOiB0aGlzLmFzc2lnbm1lbnRzVGFibGUudGFibGVOYW1lLFxuICAgICAgICBDT1VSU0VTX1RBQkxFX05BTUU6IHRoaXMuY291cnNlc1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgY291cnNlIGFzc2lnbm1lbnRzIHRvIHVzZXJzJyxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IEFzc2lnbm1lbnQgaGFuZGxlciBwZXJtaXNzaW9uc1xuICAgIHRoaXMuYXNzaWdubWVudHNUYWJsZS5ncmFudFJlYWRXcml0ZURhdGEodGhpcy5hc3NpZ25tZW50TGFtYmRhKTtcbiAgICB0aGlzLmNvdXJzZXNUYWJsZS5ncmFudFJlYWREYXRhKHRoaXMuYXNzaWdubWVudExhbWJkYSk7XG5cbiAgICAvLyBVc2FnZSBSZXBvcnQgSGFuZGxlclxuICAgIHRoaXMudXNhZ2VSZXBvcnRMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdVc2FnZVJlcG9ydEhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvdXNhZ2UtcmVwb3J0LWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygzMCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICBMQUJTX1RBQkxFX05BTUU6IHRoaXMubGFic1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0dlbmVyYXRlcyB1c2FnZSByZXBvcnRzIHBlciB1c2VyJyxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IFVzYWdlIFJlcG9ydCBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgdGhpcy5sYWJzVGFibGUuZ3JhbnRSZWFkRGF0YSh0aGlzLnVzYWdlUmVwb3J0TGFtYmRhKTtcblxuICAgIC8vIEdyYW50IENvZ25pdG8gcGVybWlzc2lvbnMgdG8gdXNlciBoYW5kbGVyXG4gICAgaWYgKHByb3BzLnVzZXJQb29sSWQpIHtcbiAgICAgIHRoaXMudXNlckxhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICAgIGFjdGlvbnM6IFtcbiAgICAgICAgICAnY29nbml0by1pZHA6TGlzdFVzZXJzJyxcbiAgICAgICAgICAnY29nbml0by1pZHA6QWRtaW5DcmVhdGVVc2VyJyxcbiAgICAgICAgICAnY29nbml0by1pZHA6QWRtaW5EZWxldGVVc2VyJyxcbiAgICAgICAgICAnY29nbml0by1pZHA6QWRtaW5BZGRVc2VyVG9Hcm91cCcsXG4gICAgICAgICAgJ2NvZ25pdG8taWRwOkFkbWluR2V0VXNlcicsXG4gICAgICAgICAgJ2NvZ25pdG8taWRwOkFkbWluU2V0VXNlclBhc3N3b3JkJyxcbiAgICAgICAgXSxcbiAgICAgICAgcmVzb3VyY2VzOiBbYGFybjphd3M6Y29nbml0by1pZHA6JHt0aGlzLnJlZ2lvbn06JHt0aGlzLmFjY291bnR9OnVzZXJwb29sLyR7cHJvcHMudXNlclBvb2xJZH1gXSxcbiAgICAgIH0pKTtcbiAgICB9XG5cbiAgICAvLyBDcmVhdGUgUkVTVCBBUElcbiAgICB0aGlzLmFwaSA9IG5ldyBhcGlnYXRld2F5LlJlc3RBcGkodGhpcywgJ1NhbmRib3hBcGknLCB7XG4gICAgICByZXN0QXBpTmFtZTogJ0lubm92YXRpb24gU2FuZGJveCBBUEknLFxuICAgICAgZGVzY3JpcHRpb246ICdBUEkgZm9yIElubm92YXRpb24gU2FuZGJveCBzZWxmLXNlcnZpY2Ugb3BlcmF0aW9ucycsXG4gICAgICBkZXBsb3lPcHRpb25zOiB7XG4gICAgICAgIHN0YWdlTmFtZTogJ3Byb2QnLFxuICAgICAgICB0aHJvdHRsaW5nQnVyc3RMaW1pdDogMTAwLFxuICAgICAgICB0aHJvdHRsaW5nUmF0ZUxpbWl0OiA1MCxcbiAgICAgIH0sXG4gICAgICBkZWZhdWx0Q29yc1ByZWZsaWdodE9wdGlvbnM6IHtcbiAgICAgICAgYWxsb3dPcmlnaW5zOiBhcGlnYXRld2F5LkNvcnMuQUxMX09SSUdJTlMsXG4gICAgICAgIGFsbG93TWV0aG9kczogYXBpZ2F0ZXdheS5Db3JzLkFMTF9NRVRIT0RTLFxuICAgICAgICBhbGxvd0hlYWRlcnM6IFsnQ29udGVudC1UeXBlJywgJ0F1dGhvcml6YXRpb24nLCAnWC1Vc2VyLUlkJ10sXG4gICAgICB9LFxuICAgIH0pO1xuXG4gICAgLy8gQ3JlYXRlIEFQSSByZXNvdXJjZXMgYW5kIG1ldGhvZHNcbiAgICBjb25zdCBzYW5kYm94ZXMgPSB0aGlzLmFwaS5yb290LmFkZFJlc291cmNlKCdzYW5kYm94ZXMnKTtcbiAgICBjb25zdCBzYW5kYm94QnlJZCA9IHNhbmRib3hlcy5hZGRSZXNvdXJjZSgne2lkfScpO1xuICAgIGNvbnN0IGV4dGVuZCA9IHNhbmRib3hCeUlkLmFkZFJlc291cmNlKCdleHRlbmQnKTtcbiAgICBjb25zdCBhZG1pbiA9IHRoaXMuYXBpLnJvb3QuYWRkUmVzb3VyY2UoJ2FkbWluJyk7XG4gICAgY29uc3QgYWRtaW5TYW5kYm94ZXMgPSBhZG1pbi5hZGRSZXNvdXJjZSgnc2FuZGJveGVzJyk7XG5cbiAgICAvLyBQT1NUIC9zYW5kYm94ZXMgLSBDcmVhdGUgbmV3IHNhbmRib3hcbiAgICBzYW5kYm94ZXMuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5wcm92aXNpb25MYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIEdFVCAvc2FuZGJveGVzIC0gTGlzdCB1c2VyJ3Mgc2FuZGJveGVzXG4gICAgc2FuZGJveGVzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5pbnZlbnRvcnlMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIEdFVCAvc2FuZGJveGVzL3tpZH0gLSBHZXQgc2FuZGJveCBkZXRhaWxzXG4gICAgc2FuZGJveEJ5SWQuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmludmVudG9yeUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gREVMRVRFIC9zYW5kYm94ZXMve2lkfSAtIFJlcXVlc3QgZWFybHkgdGVybWluYXRpb25cbiAgICBzYW5kYm94QnlJZC5hZGRNZXRob2QoJ0RFTEVURScsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuY2xlYW51cExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gUE9TVCAvc2FuZGJveGVzL3tpZH0vZXh0ZW5kIC0gUmVxdWVzdCBsZWFzZSBleHRlbnNpb25cbiAgICBleHRlbmQuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5leHRlbnNpb25MYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vc2FuZGJveGVzIC0gTGlzdCBhbGwgc2FuZGJveGVzIChhZG1pbilcbiAgICBhZG1pblNhbmRib3hlcy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuaW52ZW50b3J5TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBSZXF1ZXN0IHdvcmtmbG93IGVuZHBvaW50c1xuICAgIGNvbnN0IHJlcXVlc3RzID0gdGhpcy5hcGkucm9vdC5hZGRSZXNvdXJjZSgncmVxdWVzdHMnKTtcbiAgICBjb25zdCBhZG1pblJlcXVlc3RzID0gYWRtaW4uYWRkUmVzb3VyY2UoJ3JlcXVlc3RzJyk7XG4gICAgY29uc3QgYWRtaW5SZXF1ZXN0QnlJZCA9IGFkbWluUmVxdWVzdHMuYWRkUmVzb3VyY2UoJ3tpZH0nKTtcbiAgICBjb25zdCBhcHByb3ZlUmVxdWVzdCA9IGFkbWluUmVxdWVzdEJ5SWQuYWRkUmVzb3VyY2UoJ2FwcHJvdmUnKTtcbiAgICBjb25zdCByZWplY3RSZXF1ZXN0ID0gYWRtaW5SZXF1ZXN0QnlJZC5hZGRSZXNvdXJjZSgncmVqZWN0Jyk7XG4gICAgY29uc3QgYnVsa0FwcHJvdmUgPSBhZG1pblJlcXVlc3RzLmFkZFJlc291cmNlKCdidWxrLWFwcHJvdmUnKTtcblxuICAgIC8vIFBPU1QgL3JlcXVlc3RzIC0gU3VibWl0IG5ldyBzYW5kYm94IHJlcXVlc3RcbiAgICByZXF1ZXN0cy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnJlcXVlc3RMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIEdFVCAvcmVxdWVzdHMgLSBMaXN0IHVzZXIncyByZXF1ZXN0c1xuICAgIHJlcXVlc3RzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5yZXF1ZXN0TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBHRVQgL2FkbWluL3JlcXVlc3RzIC0gTGlzdCBwZW5kaW5nIHJlcXVlc3RzIChhZG1pbilcbiAgICBhZG1pblJlcXVlc3RzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5yZXF1ZXN0TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi9yZXF1ZXN0cy97aWR9L2FwcHJvdmUgLSBBcHByb3ZlIHJlcXVlc3QgKGFkbWluKVxuICAgIGFwcHJvdmVSZXF1ZXN0LmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMucmVxdWVzdExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vcmVxdWVzdHMve2lkfS9yZWplY3QgLSBSZWplY3QgcmVxdWVzdCAoYWRtaW4pXG4gICAgcmVqZWN0UmVxdWVzdC5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnJlcXVlc3RMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3JlcXVlc3RzL2J1bGstYXBwcm92ZSAtIEJ1bGsgYXBwcm92ZSAoYWRtaW4pXG4gICAgYnVsa0FwcHJvdmUuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5yZXF1ZXN0TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBTZXR0aW5ncyBlbmRwb2ludHNcbiAgICBjb25zdCBzZXR0aW5ncyA9IHRoaXMuYXBpLnJvb3QuYWRkUmVzb3VyY2UoJ3NldHRpbmdzJyk7XG4gICAgY29uc3Qgc2V0dGluZ3NEb21haW5zID0gc2V0dGluZ3MuYWRkUmVzb3VyY2UoJ2RvbWFpbnMnKTtcbiAgICBjb25zdCBzZXR0aW5nc0RvbWFpbnNWYWxpZGF0ZSA9IHNldHRpbmdzRG9tYWlucy5hZGRSZXNvdXJjZSgndmFsaWRhdGUnKTtcbiAgICBjb25zdCBhZG1pblNldHRpbmdzID0gYWRtaW4uYWRkUmVzb3VyY2UoJ3NldHRpbmdzJyk7XG4gICAgY29uc3QgYWRtaW5TZXR0aW5nc0RvbWFpbnMgPSBhZG1pblNldHRpbmdzLmFkZFJlc291cmNlKCdkb21haW5zJyk7XG4gICAgY29uc3QgYWRtaW5TZXR0aW5nc0RvbWFpbkJ5SWQgPSBhZG1pblNldHRpbmdzRG9tYWlucy5hZGRSZXNvdXJjZSgne2RvbWFpbn0nKTtcblxuICAgIC8vIEdFVCAvc2V0dGluZ3MvZG9tYWlucyAtIFB1YmxpYyBsaXN0IG9mIGFsbG93ZWQgZG9tYWluc1xuICAgIHNldHRpbmdzRG9tYWlucy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2V0dGluZ3NMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIEdFVCAvc2V0dGluZ3MvZG9tYWlucy92YWxpZGF0ZSAtIFZhbGlkYXRlIGVtYWlsIGRvbWFpblxuICAgIHNldHRpbmdzRG9tYWluc1ZhbGlkYXRlLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zZXR0aW5nc0xhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi9zZXR0aW5ncy9kb21haW5zIC0gTGlzdCBkb21haW5zIChhZG1pbilcbiAgICBhZG1pblNldHRpbmdzRG9tYWlucy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2V0dGluZ3NMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3NldHRpbmdzL2RvbWFpbnMgLSBBZGQgZG9tYWluIChhZG1pbilcbiAgICBhZG1pblNldHRpbmdzRG9tYWlucy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNldHRpbmdzTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBERUxFVEUgL2FkbWluL3NldHRpbmdzL2RvbWFpbnMve2RvbWFpbn0gLSBSZW1vdmUgZG9tYWluIChhZG1pbilcbiAgICBhZG1pblNldHRpbmdzRG9tYWluQnlJZC5hZGRNZXRob2QoJ0RFTEVURScsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2V0dGluZ3NMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIFVzZXIgbWFuYWdlbWVudCBlbmRwb2ludHNcbiAgICBjb25zdCBhZG1pblVzZXJzID0gYWRtaW4uYWRkUmVzb3VyY2UoJ3VzZXJzJyk7XG4gICAgY29uc3QgYWRtaW5Vc2VyQnlJZCA9IGFkbWluVXNlcnMuYWRkUmVzb3VyY2UoJ3t1c2VybmFtZX0nKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vdXNlcnMgLSBMaXN0IHVzZXJzIChhZG1pbilcbiAgICBhZG1pblVzZXJzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy51c2VyTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi91c2VycyAtIENyZWF0ZSB1c2VyIChhZG1pbilcbiAgICBhZG1pblVzZXJzLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMudXNlckxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gREVMRVRFIC9hZG1pbi91c2Vycy97dXNlcm5hbWV9IC0gRGVsZXRlIHVzZXIgKGFkbWluKVxuICAgIGFkbWluVXNlckJ5SWQuYWRkTWV0aG9kKCdERUxFVEUnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnVzZXJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3VzZXJzL3t1c2VybmFtZX0vcmVzZXQtcGFzc3dvcmQgLSBSZXNldCB1c2VyIHBhc3N3b3JkIChhZG1pbilcbiAgICBjb25zdCB1c2VyUmVzZXRQYXNzd29yZCA9IGFkbWluVXNlckJ5SWQuYWRkUmVzb3VyY2UoJ3Jlc2V0LXBhc3N3b3JkJyk7XG4gICAgdXNlclJlc2V0UGFzc3dvcmQuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy51c2VyTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBTQ1AgVGVtcGxhdGUgZW5kcG9pbnRzXG4gICAgY29uc3QgYWRtaW5TY3BUZW1wbGF0ZXMgPSBhZG1pbi5hZGRSZXNvdXJjZSgnc2NwLXRlbXBsYXRlcycpO1xuICAgIGNvbnN0IGFkbWluU2NwVGVtcGxhdGVCeUlkID0gYWRtaW5TY3BUZW1wbGF0ZXMuYWRkUmVzb3VyY2UoJ3tpZH0nKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vc2NwLXRlbXBsYXRlcyAtIExpc3QgdGVtcGxhdGVzXG4gICAgYWRtaW5TY3BUZW1wbGF0ZXMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNjcExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vc2NwLXRlbXBsYXRlcyAtIENyZWF0ZSB0ZW1wbGF0ZVxuICAgIGFkbWluU2NwVGVtcGxhdGVzLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2NwTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBQVVQgL2FkbWluL3NjcC10ZW1wbGF0ZXMve2lkfSAtIFVwZGF0ZSB0ZW1wbGF0ZVxuICAgIGFkbWluU2NwVGVtcGxhdGVCeUlkLmFkZE1ldGhvZCgnUFVUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zY3BMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIERFTEVURSAvYWRtaW4vc2NwLXRlbXBsYXRlcy97aWR9IC0gRGVsZXRlIHRlbXBsYXRlXG4gICAgYWRtaW5TY3BUZW1wbGF0ZUJ5SWQuYWRkTWV0aG9kKCdERUxFVEUnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNjcExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gU0NQIEFJIGVuZHBvaW50c1xuICAgIGNvbnN0IHNjcEdlbmVyYXRlID0gYWRtaW5TY3BUZW1wbGF0ZXMuYWRkUmVzb3VyY2UoJ2dlbmVyYXRlJyk7XG4gICAgY29uc3Qgc2NwVmFsaWRhdGUgPSBhZG1pblNjcFRlbXBsYXRlcy5hZGRSZXNvdXJjZSgndmFsaWRhdGUnKTtcbiAgICBjb25zdCBzY3BTaW11bGF0ZSA9IGFkbWluU2NwVGVtcGxhdGVzLmFkZFJlc291cmNlKCdzaW11bGF0ZScpO1xuICAgIGNvbnN0IHNjcEV4YW1wbGVzID0gYWRtaW5TY3BUZW1wbGF0ZXMuYWRkUmVzb3VyY2UoJ2V4YW1wbGVzJyk7XG4gICAgY29uc3Qgc2NwU2VydmljZXMgPSBhZG1pblNjcFRlbXBsYXRlcy5hZGRSZXNvdXJjZSgnc2VydmljZXMnKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3NjcC10ZW1wbGF0ZXMvZ2VuZXJhdGUgLSBBSSBnZW5lcmF0ZSBTQ1BcbiAgICBzY3BHZW5lcmF0ZS5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNjcEFpTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi9zY3AtdGVtcGxhdGVzL3ZhbGlkYXRlIC0gVmFsaWRhdGUgU0NQXG4gICAgc2NwVmFsaWRhdGUuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zY3BBaUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vc2NwLXRlbXBsYXRlcy9zaW11bGF0ZSAtIFNpbXVsYXRlIFNDUCBhZ2FpbnN0IHRlc3QgYWN0aW9uc1xuICAgIHNjcFNpbXVsYXRlLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2NwQWlMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vc2NwLXRlbXBsYXRlcy9leGFtcGxlcyAtIEdldCBleGFtcGxlIHByb21wdHNcbiAgICBzY3BFeGFtcGxlcy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2NwQWlMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vc2NwLXRlbXBsYXRlcy9zZXJ2aWNlcyAtIEdldCBBV1Mgc2VydmljZXMgbGlzdFxuICAgIHNjcFNlcnZpY2VzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zY3BBaUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gQ291cnNlIG1hbmFnZW1lbnQgZW5kcG9pbnRzXG4gICAgY29uc3QgYWRtaW5Db3Vyc2VzID0gYWRtaW4uYWRkUmVzb3VyY2UoJ2NvdXJzZXMnKTtcbiAgICBjb25zdCBhZG1pbkNvdXJzZUJ5SWQgPSBhZG1pbkNvdXJzZXMuYWRkUmVzb3VyY2UoJ3tpZH0nKTtcbiAgICBjb25zdCBjb3Vyc2VHZW5lcmF0ZSA9IGFkbWluQ291cnNlcy5hZGRSZXNvdXJjZSgnZ2VuZXJhdGUnKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vY291cnNlcyAtIExpc3QgYWxsIGNvdXJzZXNcbiAgICBhZG1pbkNvdXJzZXMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmNvdXJzZUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vY291cnNlcyAtIENyZWF0ZSBjb3Vyc2VcbiAgICBhZG1pbkNvdXJzZXMuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5jb3Vyc2VMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL2NvdXJzZXMvZ2VuZXJhdGUgLSBBSSBnZW5lcmF0ZSBjb3Vyc2VcbiAgICBjb3Vyc2VHZW5lcmF0ZS5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmNvdXJzZUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi9jb3Vyc2VzL3tpZH0gLSBHZXQgY291cnNlIGRldGFpbHNcbiAgICBhZG1pbkNvdXJzZUJ5SWQuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmNvdXJzZUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gUFVUIC9hZG1pbi9jb3Vyc2VzL3tpZH0gLSBVcGRhdGUgY291cnNlXG4gICAgYWRtaW5Db3Vyc2VCeUlkLmFkZE1ldGhvZCgnUFVUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5jb3Vyc2VMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIERFTEVURSAvYWRtaW4vY291cnNlcy97aWR9IC0gRGVsZXRlIGNvdXJzZVxuICAgIGFkbWluQ291cnNlQnlJZC5hZGRNZXRob2QoJ0RFTEVURScsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuY291cnNlTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBMYWIgbWFuYWdlbWVudCBlbmRwb2ludHNcbiAgICBjb25zdCBsYWJzID0gdGhpcy5hcGkucm9vdC5hZGRSZXNvdXJjZSgnbGFicycpO1xuICAgIGNvbnN0IGxhYkJ5SWQgPSBsYWJzLmFkZFJlc291cmNlKCd7aWR9Jyk7XG4gICAgY29uc3QgbGFiU3RhcnQgPSBsYWJCeUlkLmFkZFJlc291cmNlKCdzdGFydCcpO1xuICAgIGNvbnN0IGxhYlN0b3AgPSBsYWJCeUlkLmFkZFJlc291cmNlKCdzdG9wJyk7XG4gICAgY29uc3QgbGFiV2hpdGVsaXN0ID0gbGFiQnlJZC5hZGRSZXNvdXJjZSgnd2hpdGVsaXN0Jyk7XG5cbiAgICAvLyBHRVQgL2xhYnMgLSBMaXN0IHVzZXIncyBsYWJzXG4gICAgbGFicy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMubGFiTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBQT1NUIC9sYWJzIC0gQ3JlYXRlIGxhYiBpbiBzYW5kYm94XG4gICAgbGFicy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmxhYkxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gR0VUIC9sYWJzL3tpZH0gLSBHZXQgbGFiIGRldGFpbHNcbiAgICBsYWJCeUlkLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5sYWJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIERFTEVURSAvbGFicy97aWR9IC0gVGVybWluYXRlIGxhYlxuICAgIGxhYkJ5SWQuYWRkTWV0aG9kKCdERUxFVEUnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmxhYkxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gUE9TVCAvbGFicy97aWR9L3N0YXJ0IC0gU3RhcnQgbGFiIGluc3RhbmNlXG4gICAgbGFiU3RhcnQuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5sYWJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIFBPU1QgL2xhYnMve2lkfS9zdG9wIC0gU3RvcCBsYWIgaW5zdGFuY2VcbiAgICBsYWJTdG9wLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMubGFiTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBQT1NUIC9sYWJzL3tpZH0vd2hpdGVsaXN0IC0gV2hpdGVsaXN0IElQIGZvciBTU0ggYWNjZXNzXG4gICAgbGFiV2hpdGVsaXN0LmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMubGFiTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBDb3Vyc2UgQXNzaWdubWVudCBlbmRwb2ludHNcbiAgICBjb25zdCBhc3NpZ25tZW50cyA9IHRoaXMuYXBpLnJvb3QuYWRkUmVzb3VyY2UoJ2Fzc2lnbm1lbnRzJyk7XG4gICAgY29uc3QgYXNzaWdubWVudEJ5SWQgPSBhc3NpZ25tZW50cy5hZGRSZXNvdXJjZSgne2lkfScpO1xuICAgIGNvbnN0IGFzc2lnbm1lbnRQcm9ncmVzcyA9IGFzc2lnbm1lbnRCeUlkLmFkZFJlc291cmNlKCdwcm9ncmVzcycpO1xuICAgIGNvbnN0IGFkbWluQXNzaWdubWVudHMgPSBhZG1pbi5hZGRSZXNvdXJjZSgnYXNzaWdubWVudHMnKTtcbiAgICBjb25zdCBhZG1pbkFzc2lnbm1lbnRCeUlkID0gYWRtaW5Bc3NpZ25tZW50cy5hZGRSZXNvdXJjZSgne2lkfScpO1xuXG4gICAgLy8gR0VUIC9hc3NpZ25tZW50cyAtIEdldCB1c2VyJ3MgYXNzaWduZWQgY291cnNlc1xuICAgIGFzc2lnbm1lbnRzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5hc3NpZ25tZW50TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBHRVQgL2Fzc2lnbm1lbnRzL3tpZH0gLSBHZXQgc3BlY2lmaWMgYXNzaWdubWVudFxuICAgIGFzc2lnbm1lbnRCeUlkLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5hc3NpZ25tZW50TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBQVVQgL2Fzc2lnbm1lbnRzL3tpZH0vcHJvZ3Jlc3MgLSBVcGRhdGUgY291cnNlIHByb2dyZXNzXG4gICAgYXNzaWdubWVudFByb2dyZXNzLmFkZE1ldGhvZCgnUFVUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5hc3NpZ25tZW50TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBHRVQgL2FkbWluL2Fzc2lnbm1lbnRzIC0gTGlzdCBhbGwgYXNzaWdubWVudHMgKGFkbWluKVxuICAgIGFkbWluQXNzaWdubWVudHMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmFzc2lnbm1lbnRMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL2Fzc2lnbm1lbnRzIC0gQXNzaWduIGNvdXJzZSB0byB1c2VyKHMpXG4gICAgYWRtaW5Bc3NpZ25tZW50cy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmFzc2lnbm1lbnRMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIERFTEVURSAvYWRtaW4vYXNzaWdubWVudHMve2lkfSAtIFJlbW92ZSBhc3NpZ25tZW50XG4gICAgYWRtaW5Bc3NpZ25tZW50QnlJZC5hZGRNZXRob2QoJ0RFTEVURScsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuYXNzaWdubWVudExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gVXNhZ2UgUmVwb3J0IGVuZHBvaW50c1xuICAgIGNvbnN0IHVzYWdlID0gdGhpcy5hcGkucm9vdC5hZGRSZXNvdXJjZSgndXNhZ2UnKTtcbiAgICBjb25zdCBhZG1pblVzYWdlID0gYWRtaW4uYWRkUmVzb3VyY2UoJ3VzYWdlJyk7XG5cbiAgICAvLyBHRVQgL3VzYWdlIC0gR2V0IHVzZXIncyB1c2FnZVxuICAgIHVzYWdlLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy51c2FnZVJlcG9ydExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi91c2FnZSAtIEdldCBhbGwgdXNlcnMnIHVzYWdlIChhZG1pbilcbiAgICBhZG1pblVzYWdlLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy51c2FnZVJlcG9ydExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gT3V0cHV0IHRoZSBBUEkgVVJMXG4gICAgbmV3IGNkay5DZm5PdXRwdXQodGhpcywgJ0FwaVVybCcsIHtcbiAgICAgIHZhbHVlOiB0aGlzLmFwaS51cmwsXG4gICAgICBkZXNjcmlwdGlvbjogJ0lubm92YXRpb24gU2FuZGJveCBBUEkgVVJMJyxcbiAgICB9KTtcbiAgfVxufVxuIl19