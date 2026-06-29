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
        // Output the API URL
        new cdk.CfnOutput(this, 'ApiUrl', {
            value: this.api.url,
            description: 'Innovation Sandbox API URL',
        });
    }
}
exports.SandboxApiStack = SandboxApiStack;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYXBpLXN0YWNrLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vc3JjL2luZnJhc3RydWN0dXJlL2FwaS1zdGFjay50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUE7Ozs7R0FJRzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBRUgsaURBQW1DO0FBQ25DLHVFQUF5RDtBQUN6RCwrREFBaUQ7QUFDakQseURBQTJDO0FBQzNDLG1FQUFxRDtBQWNyRDs7O0dBR0c7QUFDSCxNQUFhLGVBQWdCLFNBQVEsR0FBRyxDQUFDLEtBQUs7SUFDNUIsR0FBRyxDQUFxQjtJQUN4QixlQUFlLENBQWtCO0lBQ2pDLGVBQWUsQ0FBa0I7SUFDakMsZUFBZSxDQUFrQjtJQUNqQyxpQkFBaUIsQ0FBa0I7SUFDbkMsYUFBYSxDQUFrQjtJQUMvQixhQUFhLENBQWtCO0lBQy9CLGNBQWMsQ0FBa0I7SUFDaEMsVUFBVSxDQUFrQjtJQUM1QixTQUFTLENBQWtCO0lBQzNCLFdBQVcsQ0FBa0I7SUFDN0IsWUFBWSxDQUFrQjtJQUM5QixZQUFZLENBQWlCO0lBQzdCLFNBQVMsQ0FBa0I7SUFDM0IsU0FBUyxDQUFpQjtJQUMxQixtQkFBbUIsQ0FBa0I7SUFDckMsZ0JBQWdCLENBQWtCO0lBQ2xDLGdCQUFnQixDQUFpQjtJQUVqRCxZQUFZLEtBQWdCLEVBQUUsRUFBVSxFQUFFLEtBQW9CO1FBQzVELEtBQUssQ0FBQyxLQUFLLEVBQUUsRUFBRSxFQUFFLEtBQUssQ0FBQyxDQUFDO1FBRXhCLDREQUE0RDtRQUM1RCxNQUFNLFVBQVUsR0FBRyxJQUFJLEdBQUcsQ0FBQyxJQUFJLENBQUMsSUFBSSxFQUFFLG1CQUFtQixFQUFFO1lBQ3pELFNBQVMsRUFBRSxJQUFJLEdBQUcsQ0FBQyxnQkFBZ0IsQ0FBQyxzQkFBc0IsQ0FBQztZQUMzRCxlQUFlLEVBQUU7Z0JBQ2YsR0FBRyxDQUFDLGFBQWEsQ0FBQyx3QkFBd0IsQ0FBQywwQ0FBMEMsQ0FBQzthQUN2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SSxDQUFDLGdCQUFnQixFQUFFO1lBQ3hGLEtBQUssRUFBRSxJQUFJO1NBQ1osQ0FBQyxDQUFDLENBQUM7UUFFSixxREFBcUQ7UUFDckQsZ0JBQWdCLENBQUMsU0FBUyxDQUFDLE1BQU0sRUFBRSxJQUFJLFVBQVUsQ0FBQyxpQkFBaUIsQ0FBQyxJQUFJLENBQUMsZ0JBQWdCLEVBQUU7WUFDekYsS0FBSyxFQUFFLElBQUk7U0FDWixDQUFDLENBQUMsQ0FBQztRQUVKLHFEQUFxRDtRQUNyRCxtQkFBbUIsQ0FBQyxTQUFTLENBQUMsUUFBUSxFQUFFLElBQUksVUFBVSxDQUFDLGlCQUFpQixDQUFDLElBQUksQ0FBQyxnQkFBZ0IsRUFBRTtZQUM5RixLQUFLLEVBQUUsSUFBSTtTQUNaLENBQUMsQ0FBQyxDQUFDO1FBRUoscUJBQXFCO1FBQ3JCLElBQUksR0FBRyxDQUFDLFNBQVMsQ0FBQyxJQUFJLEVBQUUsUUFBUSxFQUFFO1lBQ2hDLEtBQUssRUFBRSxJQUFJLENBQUMsR0FBRyxDQUFDLEdBQUc7WUFDbkIsV0FBVyxFQUFFLDRCQUE0QjtTQUMxQyxDQUFDLENBQUM7SUFDTCxDQUFDO0NBQ0Y7QUF2dEJELDBDQXV0QkMiLCJzb3VyY2VzQ29udGVudCI6WyIvKipcbiAqIENESyBTdGFjayBmb3IgQVBJIEdhdGV3YXkgYW5kIExhbWJkYSBpbnRlZ3JhdGlvblxuICogXG4gKiBSZXF1aXJlbWVudHM6IDEuMSwgNS4xLCA2LjFcbiAqL1xuXG5pbXBvcnQgKiBhcyBjZGsgZnJvbSAnYXdzLWNkay1saWInO1xuaW1wb3J0ICogYXMgYXBpZ2F0ZXdheSBmcm9tICdhd3MtY2RrLWxpYi9hd3MtYXBpZ2F0ZXdheSc7XG5pbXBvcnQgKiBhcyBsYW1iZGEgZnJvbSAnYXdzLWNkay1saWIvYXdzLWxhbWJkYSc7XG5pbXBvcnQgKiBhcyBpYW0gZnJvbSAnYXdzLWNkay1saWIvYXdzLWlhbSc7XG5pbXBvcnQgKiBhcyBkeW5hbW9kYiBmcm9tICdhd3MtY2RrLWxpYi9hd3MtZHluYW1vZGInO1xuaW1wb3J0ICogYXMgc25zIGZyb20gJ2F3cy1jZGstbGliL2F3cy1zbnMnO1xuaW1wb3J0IHsgQ29uc3RydWN0IH0gZnJvbSAnY29uc3RydWN0cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgQXBpU3RhY2tQcm9wcyBleHRlbmRzIGNkay5TdGFja1Byb3BzIHtcbiAgc2FuZGJveFRhYmxlOiBkeW5hbW9kYi5JVGFibGU7XG4gIHJlcXVlc3RzVGFibGU6IGR5bmFtb2RiLklUYWJsZTtcbiAgc2V0dGluZ3NUYWJsZTogZHluYW1vZGIuSVRhYmxlO1xuICB1c2VyTm90aWZpY2F0aW9uVG9waWM/OiBzbnMuSVRvcGljO1xuICBhZG1pbk5vdGlmaWNhdGlvblRvcGljPzogc25zLklUb3BpYztcbiAgcm9sZUNyZWF0b3JMYW1iZGE/OiBsYW1iZGEuSUZ1bmN0aW9uO1xuICB1c2VyUG9vbElkPzogc3RyaW5nO1xufVxuXG4vKipcbiAqIENESyBTdGFjayB0aGF0IGNyZWF0ZXMgQVBJIEdhdGV3YXkgUkVTVCBBUEkgYW5kIExhbWJkYSBmdW5jdGlvbnNcbiAqIGZvciB0aGUgSW5ub3ZhdGlvbiBTYW5kYm94IHN5c3RlbS5cbiAqL1xuZXhwb3J0IGNsYXNzIFNhbmRib3hBcGlTdGFjayBleHRlbmRzIGNkay5TdGFjayB7XG4gIHB1YmxpYyByZWFkb25seSBhcGk6IGFwaWdhdGV3YXkuUmVzdEFwaTtcbiAgcHVibGljIHJlYWRvbmx5IHByb3Zpc2lvbkxhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgaW52ZW50b3J5TGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBleHRlbnNpb25MYW1iZGE6IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IGJ1ZGdldEFsZXJ0TGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBjbGVhbnVwTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSByZXF1ZXN0TGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBzZXR0aW5nc0xhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgdXNlckxhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgc2NwTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBzY3BBaUxhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgY291cnNlTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBjb3Vyc2VzVGFibGU6IGR5bmFtb2RiLlRhYmxlO1xuICBwdWJsaWMgcmVhZG9ubHkgbGFiTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBsYWJzVGFibGU6IGR5bmFtb2RiLlRhYmxlO1xuICBwdWJsaWMgcmVhZG9ubHkgbGFiU3RhdHVzU3luY0xhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgYXNzaWdubWVudExhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgYXNzaWdubWVudHNUYWJsZTogZHluYW1vZGIuVGFibGU7XG5cbiAgY29uc3RydWN0b3Ioc2NvcGU6IENvbnN0cnVjdCwgaWQ6IHN0cmluZywgcHJvcHM6IEFwaVN0YWNrUHJvcHMpIHtcbiAgICBzdXBlcihzY29wZSwgaWQsIHByb3BzKTtcblxuICAgIC8vIENyZWF0ZSBJQU0gcm9sZSBmb3IgTGFtYmRhIGZ1bmN0aW9ucyB3aXRoIER5bmFtb0RCIGFjY2Vzc1xuICAgIGNvbnN0IGxhbWJkYVJvbGUgPSBuZXcgaWFtLlJvbGUodGhpcywgJ1NhbmRib3hMYW1iZGFSb2xlJywge1xuICAgICAgYXNzdW1lZEJ5OiBuZXcgaWFtLlNlcnZpY2VQcmluY2lwYWwoJ2xhbWJkYS5hbWF6b25hd3MuY29tJyksXG4gICAgICBtYW5hZ2VkUG9saWNpZXM6IFtcbiAgICAgICAgaWFtLk1hbmFnZWRQb2xpY3kuZnJvbUF3c01hbmFnZWRQb2xpY3lOYW1lKCdzZXJ2aWNlLXJvbGUvQVdTTGFtYmRhQmFzaWNFeGVjdXRpb25Sb2xlJyksXG4gICAgICBdLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgRHluYW1vREIgcGVybWlzc2lvbnNcbiAgICBwcm9wcy5zYW5kYm94VGFibGUuZ3JhbnRSZWFkV3JpdGVEYXRhKGxhbWJkYVJvbGUpO1xuXG5cbiAgICAvLyBBZGQgT3JnYW5pemF0aW9ucyBwZXJtaXNzaW9ucyBmb3IgcHJvdmlzaW9uaW5nXG4gICAgbGFtYmRhUm9sZS5hZGRUb1BvbGljeShuZXcgaWFtLlBvbGljeVN0YXRlbWVudCh7XG4gICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICBhY3Rpb25zOiBbXG4gICAgICAgICdvcmdhbml6YXRpb25zOkNyZWF0ZUFjY291bnQnLFxuICAgICAgICAnb3JnYW5pemF0aW9uczpEZXNjcmliZUFjY291bnQnLFxuICAgICAgICAnb3JnYW5pemF0aW9uczpNb3ZlQWNjb3VudCcsXG4gICAgICAgICdvcmdhbml6YXRpb25zOkxpc3RBY2NvdW50cycsXG4gICAgICAgICdvcmdhbml6YXRpb25zOkxpc3RBY2NvdW50c0ZvclBhcmVudCcsXG4gICAgICBdLFxuICAgICAgcmVzb3VyY2VzOiBbJyonXSxcbiAgICB9KSk7XG5cbiAgICAvLyBBZGQgQnVkZ2V0cyBwZXJtaXNzaW9uc1xuICAgIGxhbWJkYVJvbGUuYWRkVG9Qb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogW1xuICAgICAgICAnYnVkZ2V0czpDcmVhdGVCdWRnZXQnLFxuICAgICAgICAnYnVkZ2V0czpNb2RpZnlCdWRnZXQnLFxuICAgICAgICAnYnVkZ2V0czpWaWV3QnVkZ2V0JyxcbiAgICAgIF0sXG4gICAgICByZXNvdXJjZXM6IFsnKiddLFxuICAgIH0pKTtcblxuICAgIC8vIEFkZCBTTlMgcGVybWlzc2lvbnMgZm9yIG5vdGlmaWNhdGlvbnNcbiAgICBpZiAocHJvcHMudXNlck5vdGlmaWNhdGlvblRvcGljKSB7XG4gICAgICBwcm9wcy51c2VyTm90aWZpY2F0aW9uVG9waWMuZ3JhbnRQdWJsaXNoKGxhbWJkYVJvbGUpO1xuICAgIH1cbiAgICBpZiAocHJvcHMuYWRtaW5Ob3RpZmljYXRpb25Ub3BpYykge1xuICAgICAgcHJvcHMuYWRtaW5Ob3RpZmljYXRpb25Ub3BpYy5ncmFudFB1Ymxpc2gobGFtYmRhUm9sZSk7XG4gICAgfVxuXG4gICAgLy8gQ29tbW9uIExhbWJkYSBlbnZpcm9ubWVudCB2YXJpYWJsZXNcbiAgICBjb25zdCBjb21tb25FbnYgPSB7XG4gICAgICBTQU5EQk9YX1RBQkxFX05BTUU6IHByb3BzLnNhbmRib3hUYWJsZS50YWJsZU5hbWUsXG4gICAgICBVU0VSX05PVElGSUNBVElPTl9UT1BJQ19BUk46IHByb3BzLnVzZXJOb3RpZmljYXRpb25Ub3BpYz8udG9waWNBcm4gPz8gJycsXG4gICAgICBBRE1JTl9OT1RJRklDQVRJT05fVE9QSUNfQVJOOiBwcm9wcy5hZG1pbk5vdGlmaWNhdGlvblRvcGljPy50b3BpY0FybiA/PyAnJyxcbiAgICB9O1xuXG4gICAgLy8gUHJvdmlzaW9uIExhbWJkYSAtIFBPU1QgL3NhbmRib3hlc1xuICAgIC8vIFJlcXVpcmVtZW50czogMS4xLCAxLjIsIDEuMywgMS40LCAxLjUsIDIuMVxuICAgIHRoaXMucHJvdmlzaW9uTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnUHJvdmlzaW9uSGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9wcm92aXNpb24taGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDYwKSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIC4uLmNvbW1vbkVudixcbiAgICAgICAgUk9MRV9DUkVBVE9SX0FSTjogcHJvcHMucm9sZUNyZWF0b3JMYW1iZGE/LmZ1bmN0aW9uQXJuID8/ICcnLFxuICAgICAgICBBV1NfQUNDT1VOVF9JRDogY2RrLkF3cy5BQ0NPVU5UX0lELFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBzYW5kYm94IHByb3Zpc2lvbmluZyByZXF1ZXN0cycsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBwZXJtaXNzaW9uIHRvIGludm9rZSByb2xlIGNyZWF0b3JcbiAgICBpZiAocHJvcHMucm9sZUNyZWF0b3JMYW1iZGEpIHtcbiAgICAgIHByb3BzLnJvbGVDcmVhdG9yTGFtYmRhLmdyYW50SW52b2tlKHRoaXMucHJvdmlzaW9uTGFtYmRhKTtcbiAgICB9XG5cbiAgICAvLyBJbnZlbnRvcnkgTGFtYmRhIC0gR0VUIC9zYW5kYm94ZXMsIEdFVCAvYWRtaW4vc2FuZGJveGVzXG4gICAgLy8gUmVxdWlyZW1lbnRzOiA2LjEsIDYuMiwgNi40XG4gICAgdGhpcy5pbnZlbnRvcnlMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdJbnZlbnRvcnlIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL2ludmVudG9yeS1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMTUpLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZW52aXJvbm1lbnQ6IGNvbW1vbkVudixcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBzYW5kYm94IGludmVudG9yeSBxdWVyaWVzJyxcbiAgICB9KTtcblxuICAgIC8vIEV4dGVuc2lvbiBMYW1iZGEgLSBQT1NUIC9zYW5kYm94ZXMve2lkfS9leHRlbmRcbiAgICAvLyBSZXF1aXJlbWVudHM6IDUuMSwgNS4yLCA1LjMsIDUuNFxuICAgIHRoaXMuZXh0ZW5zaW9uTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnRXh0ZW5zaW9uSGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9leHRlbnNpb24taGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDE1KSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiBjb21tb25FbnYsXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgbGVhc2UgZXh0ZW5zaW9uIHJlcXVlc3RzJyxcbiAgICB9KTtcblxuICAgIC8vIEJ1ZGdldCBBbGVydCBMYW1iZGEgLSBTTlMgdHJpZ2dlclxuICAgIC8vIFJlcXVpcmVtZW50czogMi4yLCAyLjMsIDIuNVxuICAgIHRoaXMuYnVkZ2V0QWxlcnRMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdCdWRnZXRBbGVydEhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvYnVkZ2V0LWFsZXJ0LWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygzMCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDogY29tbW9uRW52LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIGJ1ZGdldCBhbGVydCBub3RpZmljYXRpb25zJyxcbiAgICB9KTtcblxuICAgIC8vIENsZWFudXAgTGFtYmRhIC0gRXZlbnRCcmlkZ2UgdHJpZ2dlclxuICAgIC8vIFJlcXVpcmVtZW50czogNC4xLCA0LjIsIDQuMywgNC40XG4gICAgdGhpcy5jbGVhbnVwTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnQ2xlYW51cEhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvY2xlYW51cC1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLm1pbnV0ZXMoNSksXG4gICAgICBtZW1vcnlTaXplOiA1MTIsXG4gICAgICBlbnZpcm9ubWVudDogY29tbW9uRW52LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIHNjaGVkdWxlZCBzYW5kYm94IGNsZWFudXAnLFxuICAgIH0pO1xuXG4gICAgLy8gUmVxdWVzdCBIYW5kbGVyIC0gQXBwcm92YWwgd29ya2Zsb3dcbiAgICB0aGlzLnJlcXVlc3RMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdSZXF1ZXN0SGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9yZXF1ZXN0LWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcyg2MCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICAuLi5jb21tb25FbnYsXG4gICAgICAgIFJFUVVFU1RTX1RBQkxFX05BTUU6IHByb3BzLnJlcXVlc3RzVGFibGUudGFibGVOYW1lLFxuICAgICAgICBST0xFX0NSRUFUT1JfQVJOOiBwcm9wcy5yb2xlQ3JlYXRvckxhbWJkYT8uZnVuY3Rpb25Bcm4gPz8gJycsXG4gICAgICAgIEFXU19BQ0NPVU5UX0lEOiBjZGsuQXdzLkFDQ09VTlRfSUQsXG4gICAgICB9LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIHNhbmRib3ggcmVxdWVzdCBhcHByb3ZhbCB3b3JrZmxvdycsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCByZXF1ZXN0IGhhbmRsZXIgcGVybWlzc2lvbnNcbiAgICBwcm9wcy5yZXF1ZXN0c1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLnJlcXVlc3RMYW1iZGEpO1xuICAgIGlmIChwcm9wcy5yb2xlQ3JlYXRvckxhbWJkYSkge1xuICAgICAgcHJvcHMucm9sZUNyZWF0b3JMYW1iZGEuZ3JhbnRJbnZva2UodGhpcy5yZXF1ZXN0TGFtYmRhKTtcbiAgICB9XG5cbiAgICAvLyBTZXR0aW5ncyBIYW5kbGVyIC0gRG9tYWluIG1hbmFnZW1lbnRcbiAgICB0aGlzLnNldHRpbmdzTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnU2V0dGluZ3NIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL3NldHRpbmdzLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygxNSksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICBTRVRUSU5HU19UQUJMRV9OQU1FOiBwcm9wcy5zZXR0aW5nc1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgc2V0dGluZ3MgYW5kIGRvbWFpbiBtYW5hZ2VtZW50JyxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IHNldHRpbmdzIGhhbmRsZXIgcGVybWlzc2lvbnNcbiAgICBwcm9wcy5zZXR0aW5nc1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLnNldHRpbmdzTGFtYmRhKTtcblxuICAgIC8vIFVzZXIgSGFuZGxlciAtIFVzZXIgbWFuYWdlbWVudCAoYWRtaW4pXG4gICAgdGhpcy51c2VyTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnVXNlckhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvdXNlci1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMzApLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZW52aXJvbm1lbnQ6IHtcbiAgICAgICAgVVNFUl9QT09MX0lEOiBwcm9wcy51c2VyUG9vbElkID8/ICcnLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyB1c2VyIG1hbmFnZW1lbnQgZm9yIGFkbWlucycsXG4gICAgfSk7XG5cbiAgICAvLyBTQ1AgVGVtcGxhdGUgSGFuZGxlclxuICAgIHRoaXMuc2NwTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnU0NQSGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9zY3AtaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDE1KSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIFNFVFRJTkdTX1RBQkxFX05BTUU6IHByb3BzLnNldHRpbmdzVGFibGUudGFibGVOYW1lLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBTQ1AgdGVtcGxhdGUgbWFuYWdlbWVudCcsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBTQ1AgaGFuZGxlciBwZXJtaXNzaW9uc1xuICAgIHByb3BzLnNldHRpbmdzVGFibGUuZ3JhbnRSZWFkV3JpdGVEYXRhKHRoaXMuc2NwTGFtYmRhKTtcblxuICAgIC8vIFNDUCBBSSBIYW5kbGVyIC0gR2VuZXJhdGUgYW5kIHZhbGlkYXRlIFNDUHMgdXNpbmcgQmVkcm9ja1xuICAgIHRoaXMuc2NwQWlMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdTQ1BBSUhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvc2NwLWFpLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcyg2MCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBkZXNjcmlwdGlvbjogJ0FJLXBvd2VyZWQgU0NQIGdlbmVyYXRpb24gYW5kIHZhbGlkYXRpb24nLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgQmVkcm9jayBwZXJtaXNzaW9uc1xuICAgIHRoaXMuc2NwQWlMYW1iZGEuYWRkVG9Sb2xlUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgIGVmZmVjdDogaWFtLkVmZmVjdC5BTExPVyxcbiAgICAgIGFjdGlvbnM6IFsnYmVkcm9jazpJbnZva2VNb2RlbCddLFxuICAgICAgcmVzb3VyY2VzOiBbJ2Fybjphd3M6YmVkcm9jazoqOjpmb3VuZGF0aW9uLW1vZGVsL2FudGhyb3BpYy5jbGF1ZGUtMy1oYWlrdS0yMDI0MDMwNy12MTowJ10sXG4gICAgfSkpO1xuXG4gICAgLy8gQ3JlYXRlIENvdXJzZXMgRHluYW1vREIgdGFibGVcbiAgICB0aGlzLmNvdXJzZXNUYWJsZSA9IG5ldyBkeW5hbW9kYi5UYWJsZSh0aGlzLCAnQ291cnNlc1RhYmxlJywge1xuICAgICAgdGFibGVOYW1lOiAnU2FuZGJveENvdXJzZXMnLFxuICAgICAgcGFydGl0aW9uS2V5OiB7IG5hbWU6ICdpZCcsIHR5cGU6IGR5bmFtb2RiLkF0dHJpYnV0ZVR5cGUuU1RSSU5HIH0sXG4gICAgICBiaWxsaW5nTW9kZTogZHluYW1vZGIuQmlsbGluZ01vZGUuUEFZX1BFUl9SRVFVRVNULFxuICAgICAgcmVtb3ZhbFBvbGljeTogY2RrLlJlbW92YWxQb2xpY3kuREVTVFJPWSxcbiAgICB9KTtcblxuICAgIC8vIENvdXJzZSBIYW5kbGVyIC0gQ291cnNlIG1hbmFnZW1lbnRcbiAgICB0aGlzLmNvdXJzZUxhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ0NvdXJzZUhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvY291cnNlLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygxMjApLFxuICAgICAgbWVtb3J5U2l6ZTogNTEyLFxuICAgICAgZW52aXJvbm1lbnQ6IHtcbiAgICAgICAgQ09VUlNFU19UQUJMRV9OQU1FOiB0aGlzLmNvdXJzZXNUYWJsZS50YWJsZU5hbWUsXG4gICAgICB9LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIGNvdXJzZSBtYW5hZ2VtZW50IGFuZCBBSSBnZW5lcmF0aW9uJyxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IENvdXJzZSBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgdGhpcy5jb3Vyc2VzVGFibGUuZ3JhbnRSZWFkV3JpdGVEYXRhKHRoaXMuY291cnNlTGFtYmRhKTtcbiAgICB0aGlzLmNvdXJzZUxhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogWydiZWRyb2NrOkludm9rZU1vZGVsJ10sXG4gICAgICByZXNvdXJjZXM6IFsnYXJuOmF3czpiZWRyb2NrOio6OmZvdW5kYXRpb24tbW9kZWwvYW50aHJvcGljLmNsYXVkZS0zLWhhaWt1LTIwMjQwMzA3LXYxOjAnXSxcbiAgICB9KSk7XG5cbiAgICAvLyBDcmVhdGUgTGFicyBEeW5hbW9EQiB0YWJsZVxuICAgIHRoaXMubGFic1RhYmxlID0gbmV3IGR5bmFtb2RiLlRhYmxlKHRoaXMsICdMYWJzVGFibGUnLCB7XG4gICAgICB0YWJsZU5hbWU6ICdTYW5kYm94TGFicycsXG4gICAgICBwYXJ0aXRpb25LZXk6IHsgbmFtZTogJ2lkJywgdHlwZTogZHluYW1vZGIuQXR0cmlidXRlVHlwZS5TVFJJTkcgfSxcbiAgICAgIGJpbGxpbmdNb2RlOiBkeW5hbW9kYi5CaWxsaW5nTW9kZS5QQVlfUEVSX1JFUVVFU1QsXG4gICAgICByZW1vdmFsUG9saWN5OiBjZGsuUmVtb3ZhbFBvbGljeS5ERVNUUk9ZLFxuICAgIH0pO1xuXG4gICAgLy8gTGFiIEhhbmRsZXIgLSBMYWIgZW52aXJvbm1lbnQgbWFuYWdlbWVudFxuICAgIHRoaXMubGFiTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnTGFiSGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9sYWItaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDYwKSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIExBQlNfVEFCTEVfTkFNRTogdGhpcy5sYWJzVGFibGUudGFibGVOYW1lLFxuICAgICAgICBTQU5EQk9YX1RBQkxFX05BTUU6IHByb3BzLnNhbmRib3hUYWJsZS50YWJsZU5hbWUsXG4gICAgICB9LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIGxhYiBlbnZpcm9ubWVudCBwcm92aXNpb25pbmcgaW4gc2FuZGJveGVzJyxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IExhYiBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgdGhpcy5sYWJzVGFibGUuZ3JhbnRSZWFkV3JpdGVEYXRhKHRoaXMubGFiTGFtYmRhKTtcbiAgICBwcm9wcy5zYW5kYm94VGFibGUuZ3JhbnRSZWFkRGF0YSh0aGlzLmxhYkxhbWJkYSk7XG4gICAgdGhpcy5sYWJMYW1iZGEuYWRkVG9Sb2xlUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgIGVmZmVjdDogaWFtLkVmZmVjdC5BTExPVyxcbiAgICAgIGFjdGlvbnM6IFsnc3RzOkFzc3VtZVJvbGUnXSxcbiAgICAgIHJlc291cmNlczogWydhcm46YXdzOmlhbTo6Kjpyb2xlL1NhbmRib3hSb2xlLSonXSxcbiAgICB9KSk7XG4gICAgXG4gICAgLy8gR3JhbnQgRUMyIHBlcm1pc3Npb25zIGZvciBsYWIgcHJvdmlzaW9uaW5nIGluIGN1cnJlbnQgYWNjb3VudFxuICAgIHRoaXMubGFiTGFtYmRhLmFkZFRvUm9sZVBvbGljeShuZXcgaWFtLlBvbGljeVN0YXRlbWVudCh7XG4gICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICBhY3Rpb25zOiBbXG4gICAgICAgICdlYzI6UnVuSW5zdGFuY2VzJyxcbiAgICAgICAgJ2VjMjpUZXJtaW5hdGVJbnN0YW5jZXMnLFxuICAgICAgICAnZWMyOlN0YXJ0SW5zdGFuY2VzJyxcbiAgICAgICAgJ2VjMjpTdG9wSW5zdGFuY2VzJyxcbiAgICAgICAgJ2VjMjpEZXNjcmliZUluc3RhbmNlcycsXG4gICAgICAgICdlYzI6RGVzY3JpYmVTZWN1cml0eUdyb3VwcycsXG4gICAgICAgICdlYzI6QXV0aG9yaXplU2VjdXJpdHlHcm91cEluZ3Jlc3MnLFxuICAgICAgICAnZWMyOlJldm9rZVNlY3VyaXR5R3JvdXBJbmdyZXNzJyxcbiAgICAgICAgJ2VjMjpDcmVhdGVUYWdzJyxcbiAgICAgICAgJ2VjMjpEZXNjcmliZVN1Ym5ldHMnLFxuICAgICAgICAnZWMyOkRlc2NyaWJlVnBjcycsXG4gICAgICBdLFxuICAgICAgcmVzb3VyY2VzOiBbJyonXSxcbiAgICB9KSk7XG4gICAgXG4gICAgLy8gR3JhbnQgSUFNIHBhc3Mgcm9sZSBmb3IgRUMyIGluc3RhbmNlIHByb2ZpbGVcbiAgICB0aGlzLmxhYkxhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogWydpYW06UGFzc1JvbGUnXSxcbiAgICAgIHJlc291cmNlczogWycqJ10sXG4gICAgICBjb25kaXRpb25zOiB7XG4gICAgICAgIFN0cmluZ0VxdWFsczoge1xuICAgICAgICAgICdpYW06UGFzc2VkVG9TZXJ2aWNlJzogJ2VjMi5hbWF6b25hd3MuY29tJyxcbiAgICAgICAgfSxcbiAgICAgIH0sXG4gICAgfSkpO1xuXG4gICAgLy8gTGFiIFN0YXR1cyBTeW5jIExhbWJkYSAtIFNjaGVkdWxlZCBzeW5jIG9mIEVDMiBpbnN0YW5jZSBzdGF0dXMgdG8gRHluYW1vREJcbiAgICB0aGlzLmxhYlN0YXR1c1N5bmNMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdMYWJTdGF0dXNTeW5jSGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9sYWItc3RhdHVzLXN5bmMtaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDYwKSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIExBQlNfVEFCTEVfTkFNRTogdGhpcy5sYWJzVGFibGUudGFibGVOYW1lLFxuICAgICAgICBTQU5EQk9YX1RBQkxFX05BTUU6IHByb3BzLnNhbmRib3hUYWJsZS50YWJsZU5hbWUsXG4gICAgICB9LFxuICAgICAgZGVzY3JpcHRpb246ICdTeW5jcyBsYWIgRUMyIGluc3RhbmNlIHN0YXR1cyB0byBEeW5hbW9EQiBvbiBzY2hlZHVsZScsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBMYWIgU3RhdHVzIFN5bmMgaGFuZGxlciBwZXJtaXNzaW9uc1xuICAgIHRoaXMubGFic1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLmxhYlN0YXR1c1N5bmNMYW1iZGEpO1xuICAgIHByb3BzLnNhbmRib3hUYWJsZS5ncmFudFJlYWREYXRhKHRoaXMubGFiU3RhdHVzU3luY0xhbWJkYSk7XG4gICAgdGhpcy5sYWJTdGF0dXNTeW5jTGFtYmRhLmFkZFRvUm9sZVBvbGljeShuZXcgaWFtLlBvbGljeVN0YXRlbWVudCh7XG4gICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICBhY3Rpb25zOiBbJ3N0czpBc3N1bWVSb2xlJ10sXG4gICAgICByZXNvdXJjZXM6IFsnYXJuOmF3czppYW06Oio6cm9sZS9TYW5kYm94Um9sZS0qJ10sXG4gICAgfSkpO1xuICAgIHRoaXMubGFiU3RhdHVzU3luY0xhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogWydlYzI6RGVzY3JpYmVJbnN0YW5jZXMnXSxcbiAgICAgIHJlc291cmNlczogWycqJ10sXG4gICAgfSkpO1xuXG4gICAgLy8gQ3JlYXRlIENvdXJzZSBBc3NpZ25tZW50cyBEeW5hbW9EQiB0YWJsZVxuICAgIHRoaXMuYXNzaWdubWVudHNUYWJsZSA9IG5ldyBkeW5hbW9kYi5UYWJsZSh0aGlzLCAnQXNzaWdubWVudHNUYWJsZScsIHtcbiAgICAgIHRhYmxlTmFtZTogJ0NvdXJzZUFzc2lnbm1lbnRzJyxcbiAgICAgIHBhcnRpdGlvbktleTogeyBuYW1lOiAnaWQnLCB0eXBlOiBkeW5hbW9kYi5BdHRyaWJ1dGVUeXBlLlNUUklORyB9LFxuICAgICAgYmlsbGluZ01vZGU6IGR5bmFtb2RiLkJpbGxpbmdNb2RlLlBBWV9QRVJfUkVRVUVTVCxcbiAgICAgIHJlbW92YWxQb2xpY3k6IGNkay5SZW1vdmFsUG9saWN5LkRFU1RST1ksXG4gICAgfSk7XG5cbiAgICAvLyBDb3Vyc2UgQXNzaWdubWVudCBIYW5kbGVyXG4gICAgdGhpcy5hc3NpZ25tZW50TGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnQXNzaWdubWVudEhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvY291cnNlLWFzc2lnbm1lbnQtaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDMwKSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIEFTU0lHTk1FTlRTX1RBQkxFX05BTUU6IHRoaXMuYXNzaWdubWVudHNUYWJsZS50YWJsZU5hbWUsXG4gICAgICAgIENPVVJTRVNfVEFCTEVfTkFNRTogdGhpcy5jb3Vyc2VzVGFibGUudGFibGVOYW1lLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBjb3Vyc2UgYXNzaWdubWVudHMgdG8gdXNlcnMnLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgQXNzaWdubWVudCBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgdGhpcy5hc3NpZ25tZW50c1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLmFzc2lnbm1lbnRMYW1iZGEpO1xuICAgIHRoaXMuY291cnNlc1RhYmxlLmdyYW50UmVhZERhdGEodGhpcy5hc3NpZ25tZW50TGFtYmRhKTtcblxuICAgIC8vIEdyYW50IENvZ25pdG8gcGVybWlzc2lvbnMgdG8gdXNlciBoYW5kbGVyXG4gICAgaWYgKHByb3BzLnVzZXJQb29sSWQpIHtcbiAgICAgIHRoaXMudXNlckxhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICAgIGFjdGlvbnM6IFtcbiAgICAgICAgICAnY29nbml0by1pZHA6TGlzdFVzZXJzJyxcbiAgICAgICAgICAnY29nbml0by1pZHA6QWRtaW5DcmVhdGVVc2VyJyxcbiAgICAgICAgICAnY29nbml0by1pZHA6QWRtaW5EZWxldGVVc2VyJyxcbiAgICAgICAgICAnY29nbml0by1pZHA6QWRtaW5BZGRVc2VyVG9Hcm91cCcsXG4gICAgICAgICAgJ2NvZ25pdG8taWRwOkFkbWluR2V0VXNlcicsXG4gICAgICAgICAgJ2NvZ25pdG8taWRwOkFkbWluU2V0VXNlclBhc3N3b3JkJyxcbiAgICAgICAgXSxcbiAgICAgICAgcmVzb3VyY2VzOiBbYGFybjphd3M6Y29nbml0by1pZHA6JHt0aGlzLnJlZ2lvbn06JHt0aGlzLmFjY291bnR9OnVzZXJwb29sLyR7cHJvcHMudXNlclBvb2xJZH1gXSxcbiAgICAgIH0pKTtcbiAgICB9XG5cbiAgICAvLyBDcmVhdGUgUkVTVCBBUElcbiAgICB0aGlzLmFwaSA9IG5ldyBhcGlnYXRld2F5LlJlc3RBcGkodGhpcywgJ1NhbmRib3hBcGknLCB7XG4gICAgICByZXN0QXBpTmFtZTogJ0lubm92YXRpb24gU2FuZGJveCBBUEknLFxuICAgICAgZGVzY3JpcHRpb246ICdBUEkgZm9yIElubm92YXRpb24gU2FuZGJveCBzZWxmLXNlcnZpY2Ugb3BlcmF0aW9ucycsXG4gICAgICBkZXBsb3lPcHRpb25zOiB7XG4gICAgICAgIHN0YWdlTmFtZTogJ3Byb2QnLFxuICAgICAgICB0aHJvdHRsaW5nQnVyc3RMaW1pdDogMTAwLFxuICAgICAgICB0aHJvdHRsaW5nUmF0ZUxpbWl0OiA1MCxcbiAgICAgIH0sXG4gICAgICBkZWZhdWx0Q29yc1ByZWZsaWdodE9wdGlvbnM6IHtcbiAgICAgICAgYWxsb3dPcmlnaW5zOiBhcGlnYXRld2F5LkNvcnMuQUxMX09SSUdJTlMsXG4gICAgICAgIGFsbG93TWV0aG9kczogYXBpZ2F0ZXdheS5Db3JzLkFMTF9NRVRIT0RTLFxuICAgICAgICBhbGxvd0hlYWRlcnM6IFsnQ29udGVudC1UeXBlJywgJ0F1dGhvcml6YXRpb24nLCAnWC1Vc2VyLUlkJ10sXG4gICAgICB9LFxuICAgIH0pO1xuXG4gICAgLy8gQ3JlYXRlIEFQSSByZXNvdXJjZXMgYW5kIG1ldGhvZHNcbiAgICBjb25zdCBzYW5kYm94ZXMgPSB0aGlzLmFwaS5yb290LmFkZFJlc291cmNlKCdzYW5kYm94ZXMnKTtcbiAgICBjb25zdCBzYW5kYm94QnlJZCA9IHNhbmRib3hlcy5hZGRSZXNvdXJjZSgne2lkfScpO1xuICAgIGNvbnN0IGV4dGVuZCA9IHNhbmRib3hCeUlkLmFkZFJlc291cmNlKCdleHRlbmQnKTtcbiAgICBjb25zdCBhZG1pbiA9IHRoaXMuYXBpLnJvb3QuYWRkUmVzb3VyY2UoJ2FkbWluJyk7XG4gICAgY29uc3QgYWRtaW5TYW5kYm94ZXMgPSBhZG1pbi5hZGRSZXNvdXJjZSgnc2FuZGJveGVzJyk7XG5cbiAgICAvLyBQT1NUIC9zYW5kYm94ZXMgLSBDcmVhdGUgbmV3IHNhbmRib3hcbiAgICBzYW5kYm94ZXMuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5wcm92aXNpb25MYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIEdFVCAvc2FuZGJveGVzIC0gTGlzdCB1c2VyJ3Mgc2FuZGJveGVzXG4gICAgc2FuZGJveGVzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5pbnZlbnRvcnlMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIEdFVCAvc2FuZGJveGVzL3tpZH0gLSBHZXQgc2FuZGJveCBkZXRhaWxzXG4gICAgc2FuZGJveEJ5SWQuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmludmVudG9yeUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gREVMRVRFIC9zYW5kYm94ZXMve2lkfSAtIFJlcXVlc3QgZWFybHkgdGVybWluYXRpb25cbiAgICBzYW5kYm94QnlJZC5hZGRNZXRob2QoJ0RFTEVURScsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuY2xlYW51cExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gUE9TVCAvc2FuZGJveGVzL3tpZH0vZXh0ZW5kIC0gUmVxdWVzdCBsZWFzZSBleHRlbnNpb25cbiAgICBleHRlbmQuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5leHRlbnNpb25MYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vc2FuZGJveGVzIC0gTGlzdCBhbGwgc2FuZGJveGVzIChhZG1pbilcbiAgICBhZG1pblNhbmRib3hlcy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuaW52ZW50b3J5TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBSZXF1ZXN0IHdvcmtmbG93IGVuZHBvaW50c1xuICAgIGNvbnN0IHJlcXVlc3RzID0gdGhpcy5hcGkucm9vdC5hZGRSZXNvdXJjZSgncmVxdWVzdHMnKTtcbiAgICBjb25zdCBhZG1pblJlcXVlc3RzID0gYWRtaW4uYWRkUmVzb3VyY2UoJ3JlcXVlc3RzJyk7XG4gICAgY29uc3QgYWRtaW5SZXF1ZXN0QnlJZCA9IGFkbWluUmVxdWVzdHMuYWRkUmVzb3VyY2UoJ3tpZH0nKTtcbiAgICBjb25zdCBhcHByb3ZlUmVxdWVzdCA9IGFkbWluUmVxdWVzdEJ5SWQuYWRkUmVzb3VyY2UoJ2FwcHJvdmUnKTtcbiAgICBjb25zdCByZWplY3RSZXF1ZXN0ID0gYWRtaW5SZXF1ZXN0QnlJZC5hZGRSZXNvdXJjZSgncmVqZWN0Jyk7XG4gICAgY29uc3QgYnVsa0FwcHJvdmUgPSBhZG1pblJlcXVlc3RzLmFkZFJlc291cmNlKCdidWxrLWFwcHJvdmUnKTtcblxuICAgIC8vIFBPU1QgL3JlcXVlc3RzIC0gU3VibWl0IG5ldyBzYW5kYm94IHJlcXVlc3RcbiAgICByZXF1ZXN0cy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnJlcXVlc3RMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIEdFVCAvcmVxdWVzdHMgLSBMaXN0IHVzZXIncyByZXF1ZXN0c1xuICAgIHJlcXVlc3RzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5yZXF1ZXN0TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBHRVQgL2FkbWluL3JlcXVlc3RzIC0gTGlzdCBwZW5kaW5nIHJlcXVlc3RzIChhZG1pbilcbiAgICBhZG1pblJlcXVlc3RzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5yZXF1ZXN0TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi9yZXF1ZXN0cy97aWR9L2FwcHJvdmUgLSBBcHByb3ZlIHJlcXVlc3QgKGFkbWluKVxuICAgIGFwcHJvdmVSZXF1ZXN0LmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMucmVxdWVzdExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vcmVxdWVzdHMve2lkfS9yZWplY3QgLSBSZWplY3QgcmVxdWVzdCAoYWRtaW4pXG4gICAgcmVqZWN0UmVxdWVzdC5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnJlcXVlc3RMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3JlcXVlc3RzL2J1bGstYXBwcm92ZSAtIEJ1bGsgYXBwcm92ZSAoYWRtaW4pXG4gICAgYnVsa0FwcHJvdmUuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5yZXF1ZXN0TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBTZXR0aW5ncyBlbmRwb2ludHNcbiAgICBjb25zdCBzZXR0aW5ncyA9IHRoaXMuYXBpLnJvb3QuYWRkUmVzb3VyY2UoJ3NldHRpbmdzJyk7XG4gICAgY29uc3Qgc2V0dGluZ3NEb21haW5zID0gc2V0dGluZ3MuYWRkUmVzb3VyY2UoJ2RvbWFpbnMnKTtcbiAgICBjb25zdCBzZXR0aW5nc0RvbWFpbnNWYWxpZGF0ZSA9IHNldHRpbmdzRG9tYWlucy5hZGRSZXNvdXJjZSgndmFsaWRhdGUnKTtcbiAgICBjb25zdCBhZG1pblNldHRpbmdzID0gYWRtaW4uYWRkUmVzb3VyY2UoJ3NldHRpbmdzJyk7XG4gICAgY29uc3QgYWRtaW5TZXR0aW5nc0RvbWFpbnMgPSBhZG1pblNldHRpbmdzLmFkZFJlc291cmNlKCdkb21haW5zJyk7XG4gICAgY29uc3QgYWRtaW5TZXR0aW5nc0RvbWFpbkJ5SWQgPSBhZG1pblNldHRpbmdzRG9tYWlucy5hZGRSZXNvdXJjZSgne2RvbWFpbn0nKTtcblxuICAgIC8vIEdFVCAvc2V0dGluZ3MvZG9tYWlucyAtIFB1YmxpYyBsaXN0IG9mIGFsbG93ZWQgZG9tYWluc1xuICAgIHNldHRpbmdzRG9tYWlucy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2V0dGluZ3NMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIEdFVCAvc2V0dGluZ3MvZG9tYWlucy92YWxpZGF0ZSAtIFZhbGlkYXRlIGVtYWlsIGRvbWFpblxuICAgIHNldHRpbmdzRG9tYWluc1ZhbGlkYXRlLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zZXR0aW5nc0xhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi9zZXR0aW5ncy9kb21haW5zIC0gTGlzdCBkb21haW5zIChhZG1pbilcbiAgICBhZG1pblNldHRpbmdzRG9tYWlucy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2V0dGluZ3NMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3NldHRpbmdzL2RvbWFpbnMgLSBBZGQgZG9tYWluIChhZG1pbilcbiAgICBhZG1pblNldHRpbmdzRG9tYWlucy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNldHRpbmdzTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBERUxFVEUgL2FkbWluL3NldHRpbmdzL2RvbWFpbnMve2RvbWFpbn0gLSBSZW1vdmUgZG9tYWluIChhZG1pbilcbiAgICBhZG1pblNldHRpbmdzRG9tYWluQnlJZC5hZGRNZXRob2QoJ0RFTEVURScsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2V0dGluZ3NMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIFVzZXIgbWFuYWdlbWVudCBlbmRwb2ludHNcbiAgICBjb25zdCBhZG1pblVzZXJzID0gYWRtaW4uYWRkUmVzb3VyY2UoJ3VzZXJzJyk7XG4gICAgY29uc3QgYWRtaW5Vc2VyQnlJZCA9IGFkbWluVXNlcnMuYWRkUmVzb3VyY2UoJ3t1c2VybmFtZX0nKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vdXNlcnMgLSBMaXN0IHVzZXJzIChhZG1pbilcbiAgICBhZG1pblVzZXJzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy51c2VyTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi91c2VycyAtIENyZWF0ZSB1c2VyIChhZG1pbilcbiAgICBhZG1pblVzZXJzLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMudXNlckxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gREVMRVRFIC9hZG1pbi91c2Vycy97dXNlcm5hbWV9IC0gRGVsZXRlIHVzZXIgKGFkbWluKVxuICAgIGFkbWluVXNlckJ5SWQuYWRkTWV0aG9kKCdERUxFVEUnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnVzZXJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3VzZXJzL3t1c2VybmFtZX0vcmVzZXQtcGFzc3dvcmQgLSBSZXNldCB1c2VyIHBhc3N3b3JkIChhZG1pbilcbiAgICBjb25zdCB1c2VyUmVzZXRQYXNzd29yZCA9IGFkbWluVXNlckJ5SWQuYWRkUmVzb3VyY2UoJ3Jlc2V0LXBhc3N3b3JkJyk7XG4gICAgdXNlclJlc2V0UGFzc3dvcmQuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy51c2VyTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBTQ1AgVGVtcGxhdGUgZW5kcG9pbnRzXG4gICAgY29uc3QgYWRtaW5TY3BUZW1wbGF0ZXMgPSBhZG1pbi5hZGRSZXNvdXJjZSgnc2NwLXRlbXBsYXRlcycpO1xuICAgIGNvbnN0IGFkbWluU2NwVGVtcGxhdGVCeUlkID0gYWRtaW5TY3BUZW1wbGF0ZXMuYWRkUmVzb3VyY2UoJ3tpZH0nKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vc2NwLXRlbXBsYXRlcyAtIExpc3QgdGVtcGxhdGVzXG4gICAgYWRtaW5TY3BUZW1wbGF0ZXMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNjcExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vc2NwLXRlbXBsYXRlcyAtIENyZWF0ZSB0ZW1wbGF0ZVxuICAgIGFkbWluU2NwVGVtcGxhdGVzLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2NwTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBQVVQgL2FkbWluL3NjcC10ZW1wbGF0ZXMve2lkfSAtIFVwZGF0ZSB0ZW1wbGF0ZVxuICAgIGFkbWluU2NwVGVtcGxhdGVCeUlkLmFkZE1ldGhvZCgnUFVUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zY3BMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIERFTEVURSAvYWRtaW4vc2NwLXRlbXBsYXRlcy97aWR9IC0gRGVsZXRlIHRlbXBsYXRlXG4gICAgYWRtaW5TY3BUZW1wbGF0ZUJ5SWQuYWRkTWV0aG9kKCdERUxFVEUnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNjcExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gU0NQIEFJIGVuZHBvaW50c1xuICAgIGNvbnN0IHNjcEdlbmVyYXRlID0gYWRtaW5TY3BUZW1wbGF0ZXMuYWRkUmVzb3VyY2UoJ2dlbmVyYXRlJyk7XG4gICAgY29uc3Qgc2NwVmFsaWRhdGUgPSBhZG1pblNjcFRlbXBsYXRlcy5hZGRSZXNvdXJjZSgndmFsaWRhdGUnKTtcbiAgICBjb25zdCBzY3BTaW11bGF0ZSA9IGFkbWluU2NwVGVtcGxhdGVzLmFkZFJlc291cmNlKCdzaW11bGF0ZScpO1xuICAgIGNvbnN0IHNjcEV4YW1wbGVzID0gYWRtaW5TY3BUZW1wbGF0ZXMuYWRkUmVzb3VyY2UoJ2V4YW1wbGVzJyk7XG4gICAgY29uc3Qgc2NwU2VydmljZXMgPSBhZG1pblNjcFRlbXBsYXRlcy5hZGRSZXNvdXJjZSgnc2VydmljZXMnKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3NjcC10ZW1wbGF0ZXMvZ2VuZXJhdGUgLSBBSSBnZW5lcmF0ZSBTQ1BcbiAgICBzY3BHZW5lcmF0ZS5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNjcEFpTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi9zY3AtdGVtcGxhdGVzL3ZhbGlkYXRlIC0gVmFsaWRhdGUgU0NQXG4gICAgc2NwVmFsaWRhdGUuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zY3BBaUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vc2NwLXRlbXBsYXRlcy9zaW11bGF0ZSAtIFNpbXVsYXRlIFNDUCBhZ2FpbnN0IHRlc3QgYWN0aW9uc1xuICAgIHNjcFNpbXVsYXRlLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2NwQWlMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vc2NwLXRlbXBsYXRlcy9leGFtcGxlcyAtIEdldCBleGFtcGxlIHByb21wdHNcbiAgICBzY3BFeGFtcGxlcy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2NwQWlMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vc2NwLXRlbXBsYXRlcy9zZXJ2aWNlcyAtIEdldCBBV1Mgc2VydmljZXMgbGlzdFxuICAgIHNjcFNlcnZpY2VzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zY3BBaUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gQ291cnNlIG1hbmFnZW1lbnQgZW5kcG9pbnRzXG4gICAgY29uc3QgYWRtaW5Db3Vyc2VzID0gYWRtaW4uYWRkUmVzb3VyY2UoJ2NvdXJzZXMnKTtcbiAgICBjb25zdCBhZG1pbkNvdXJzZUJ5SWQgPSBhZG1pbkNvdXJzZXMuYWRkUmVzb3VyY2UoJ3tpZH0nKTtcbiAgICBjb25zdCBjb3Vyc2VHZW5lcmF0ZSA9IGFkbWluQ291cnNlcy5hZGRSZXNvdXJjZSgnZ2VuZXJhdGUnKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vY291cnNlcyAtIExpc3QgYWxsIGNvdXJzZXNcbiAgICBhZG1pbkNvdXJzZXMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmNvdXJzZUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vY291cnNlcyAtIENyZWF0ZSBjb3Vyc2VcbiAgICBhZG1pbkNvdXJzZXMuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5jb3Vyc2VMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL2NvdXJzZXMvZ2VuZXJhdGUgLSBBSSBnZW5lcmF0ZSBjb3Vyc2VcbiAgICBjb3Vyc2VHZW5lcmF0ZS5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmNvdXJzZUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi9jb3Vyc2VzL3tpZH0gLSBHZXQgY291cnNlIGRldGFpbHNcbiAgICBhZG1pbkNvdXJzZUJ5SWQuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmNvdXJzZUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gUFVUIC9hZG1pbi9jb3Vyc2VzL3tpZH0gLSBVcGRhdGUgY291cnNlXG4gICAgYWRtaW5Db3Vyc2VCeUlkLmFkZE1ldGhvZCgnUFVUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5jb3Vyc2VMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIERFTEVURSAvYWRtaW4vY291cnNlcy97aWR9IC0gRGVsZXRlIGNvdXJzZVxuICAgIGFkbWluQ291cnNlQnlJZC5hZGRNZXRob2QoJ0RFTEVURScsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuY291cnNlTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBMYWIgbWFuYWdlbWVudCBlbmRwb2ludHNcbiAgICBjb25zdCBsYWJzID0gdGhpcy5hcGkucm9vdC5hZGRSZXNvdXJjZSgnbGFicycpO1xuICAgIGNvbnN0IGxhYkJ5SWQgPSBsYWJzLmFkZFJlc291cmNlKCd7aWR9Jyk7XG4gICAgY29uc3QgbGFiU3RhcnQgPSBsYWJCeUlkLmFkZFJlc291cmNlKCdzdGFydCcpO1xuICAgIGNvbnN0IGxhYlN0b3AgPSBsYWJCeUlkLmFkZFJlc291cmNlKCdzdG9wJyk7XG4gICAgY29uc3QgbGFiV2hpdGVsaXN0ID0gbGFiQnlJZC5hZGRSZXNvdXJjZSgnd2hpdGVsaXN0Jyk7XG5cbiAgICAvLyBHRVQgL2xhYnMgLSBMaXN0IHVzZXIncyBsYWJzXG4gICAgbGFicy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMubGFiTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBQT1NUIC9sYWJzIC0gQ3JlYXRlIGxhYiBpbiBzYW5kYm94XG4gICAgbGFicy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmxhYkxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gR0VUIC9sYWJzL3tpZH0gLSBHZXQgbGFiIGRldGFpbHNcbiAgICBsYWJCeUlkLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5sYWJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIERFTEVURSAvbGFicy97aWR9IC0gVGVybWluYXRlIGxhYlxuICAgIGxhYkJ5SWQuYWRkTWV0aG9kKCdERUxFVEUnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmxhYkxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gUE9TVCAvbGFicy97aWR9L3N0YXJ0IC0gU3RhcnQgbGFiIGluc3RhbmNlXG4gICAgbGFiU3RhcnQuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5sYWJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIFBPU1QgL2xhYnMve2lkfS9zdG9wIC0gU3RvcCBsYWIgaW5zdGFuY2VcbiAgICBsYWJTdG9wLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMubGFiTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBQT1NUIC9sYWJzL3tpZH0vd2hpdGVsaXN0IC0gV2hpdGVsaXN0IElQIGZvciBTU0ggYWNjZXNzXG4gICAgbGFiV2hpdGVsaXN0LmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMubGFiTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBDb3Vyc2UgQXNzaWdubWVudCBlbmRwb2ludHNcbiAgICBjb25zdCBhc3NpZ25tZW50cyA9IHRoaXMuYXBpLnJvb3QuYWRkUmVzb3VyY2UoJ2Fzc2lnbm1lbnRzJyk7XG4gICAgY29uc3QgYXNzaWdubWVudEJ5SWQgPSBhc3NpZ25tZW50cy5hZGRSZXNvdXJjZSgne2lkfScpO1xuICAgIGNvbnN0IGFzc2lnbm1lbnRQcm9ncmVzcyA9IGFzc2lnbm1lbnRCeUlkLmFkZFJlc291cmNlKCdwcm9ncmVzcycpO1xuICAgIGNvbnN0IGFkbWluQXNzaWdubWVudHMgPSBhZG1pbi5hZGRSZXNvdXJjZSgnYXNzaWdubWVudHMnKTtcbiAgICBjb25zdCBhZG1pbkFzc2lnbm1lbnRCeUlkID0gYWRtaW5Bc3NpZ25tZW50cy5hZGRSZXNvdXJjZSgne2lkfScpO1xuXG4gICAgLy8gR0VUIC9hc3NpZ25tZW50cyAtIEdldCB1c2VyJ3MgYXNzaWduZWQgY291cnNlc1xuICAgIGFzc2lnbm1lbnRzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5hc3NpZ25tZW50TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBHRVQgL2Fzc2lnbm1lbnRzL3tpZH0gLSBHZXQgc3BlY2lmaWMgYXNzaWdubWVudFxuICAgIGFzc2lnbm1lbnRCeUlkLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5hc3NpZ25tZW50TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBQVVQgL2Fzc2lnbm1lbnRzL3tpZH0vcHJvZ3Jlc3MgLSBVcGRhdGUgY291cnNlIHByb2dyZXNzXG4gICAgYXNzaWdubWVudFByb2dyZXNzLmFkZE1ldGhvZCgnUFVUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5hc3NpZ25tZW50TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSk7XG5cbiAgICAvLyBHRVQgL2FkbWluL2Fzc2lnbm1lbnRzIC0gTGlzdCBhbGwgYXNzaWdubWVudHMgKGFkbWluKVxuICAgIGFkbWluQXNzaWdubWVudHMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmFzc2lnbm1lbnRMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL2Fzc2lnbm1lbnRzIC0gQXNzaWduIGNvdXJzZSB0byB1c2VyKHMpXG4gICAgYWRtaW5Bc3NpZ25tZW50cy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmFzc2lnbm1lbnRMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIERFTEVURSAvYWRtaW4vYXNzaWdubWVudHMve2lkfSAtIFJlbW92ZSBhc3NpZ25tZW50XG4gICAgYWRtaW5Bc3NpZ25tZW50QnlJZC5hZGRNZXRob2QoJ0RFTEVURScsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuYXNzaWdubWVudExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gT3V0cHV0IHRoZSBBUEkgVVJMXG4gICAgbmV3IGNkay5DZm5PdXRwdXQodGhpcywgJ0FwaVVybCcsIHtcbiAgICAgIHZhbHVlOiB0aGlzLmFwaS51cmwsXG4gICAgICBkZXNjcmlwdGlvbjogJ0lubm92YXRpb24gU2FuZGJveCBBUEkgVVJMJyxcbiAgICB9KTtcbiAgfVxufVxuIl19