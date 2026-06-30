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
    labProgressTable;
    labInstanceProfile;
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
        // Create LabProgress DynamoDB table - tracks per-user exercise completion (cross-validation)
        // PK: userId, SK: progressKey ("<courseId>#<exerciseId>")
        // GSI CourseIndex (courseId -> userId) powers the admin completion report.
        this.labProgressTable = new dynamodb.Table(this, 'LabProgressTable', {
            tableName: 'LabProgress',
            partitionKey: { name: 'userId', type: dynamodb.AttributeType.STRING },
            sortKey: { name: 'progressKey', type: dynamodb.AttributeType.STRING },
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
        });
        this.labProgressTable.addGlobalSecondaryIndex({
            indexName: 'CourseIndex',
            partitionKey: { name: 'courseId', type: dynamodb.AttributeType.STRING },
            sortKey: { name: 'userId', type: dynamodb.AttributeType.STRING },
            projectionType: dynamodb.ProjectionType.ALL,
        });
        // Instance profile so lab EC2 instances register with SSM and can be graded
        // via SSM Run Command (the KodeKode-style "did the student finish the lab?" check).
        const labInstanceRole = new iam.Role(this, 'LabInstanceRole', {
            assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'),
            managedPolicies: [
                iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonSSMManagedInstanceCore'),
            ],
            description: 'Allows lab EC2 instances to be managed/graded via SSM Run Command',
        });
        this.labInstanceProfile = new iam.CfnInstanceProfile(this, 'LabInstanceProfile', {
            roles: [labInstanceRole.roleName],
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
                LAB_PROGRESS_TABLE_NAME: this.labProgressTable.tableName,
                COURSES_TABLE_NAME: this.coursesTable.tableName,
                LAB_INSTANCE_PROFILE_ARN: this.labInstanceProfile.attrArn,
            },
            description: 'Handles lab environment provisioning and completion grading in sandboxes',
        });
        // Grant Lab handler permissions
        this.labsTable.grantReadWriteData(this.labLambda);
        this.labProgressTable.grantReadWriteData(this.labLambda);
        this.coursesTable.grantReadData(this.labLambda);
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
        // Grant SSM Run Command permissions for grading student work on lab instances
        this.labLambda.addToRolePolicy(new iam.PolicyStatement({
            effect: iam.Effect.ALLOW,
            actions: [
                'ssm:SendCommand',
                'ssm:GetCommandInvocation',
                'ssm:ListCommandInvocations',
                'ssm:DescribeInstanceInformation',
            ],
            resources: ['*'],
        }));
        // Grant IAM pass role for EC2 instance profile (provisioning + SSM grading profile)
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
        const labVerify = labById.addResource('verify');
        const labProgress = labById.addResource('progress');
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
        // POST /labs/{id}/verify - Grade an exercise on the lab instance (authenticated)
        labVerify.addMethod('POST', new apigateway.LambdaIntegration(this.labLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // GET /labs/{id}/progress - Get the user's completion progress for this lab (authenticated)
        labProgress.addMethod('GET', new apigateway.LambdaIntegration(this.labLambda, {
            proxy: true,
        }), authorizedMethodOptions);
        // GET /admin/progress - Completion report across all users/courses (admin - authenticated)
        const adminProgress = admin.addResource('progress');
        adminProgress.addMethod('GET', new apigateway.LambdaIntegration(this.labLambda, {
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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYXBpLXN0YWNrLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vc3JjL2luZnJhc3RydWN0dXJlL2FwaS1zdGFjay50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUE7Ozs7R0FJRzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBRUgsaURBQW1DO0FBQ25DLHVFQUF5RDtBQUN6RCwrREFBaUQ7QUFDakQseURBQTJDO0FBQzNDLG1FQUFxRDtBQUVyRCxpRUFBbUQ7QUFjbkQ7OztHQUdHO0FBQ0gsTUFBYSxlQUFnQixTQUFRLEdBQUcsQ0FBQyxLQUFLO0lBQzVCLEdBQUcsQ0FBcUI7SUFDeEIsZUFBZSxDQUFrQjtJQUNqQyxlQUFlLENBQWtCO0lBQ2pDLGVBQWUsQ0FBa0I7SUFDakMsaUJBQWlCLENBQWtCO0lBQ25DLGFBQWEsQ0FBa0I7SUFDL0IsYUFBYSxDQUFrQjtJQUMvQixjQUFjLENBQWtCO0lBQ2hDLFVBQVUsQ0FBa0I7SUFDNUIsU0FBUyxDQUFrQjtJQUMzQixXQUFXLENBQWtCO0lBQzdCLFlBQVksQ0FBa0I7SUFDOUIsWUFBWSxDQUFpQjtJQUM3QixTQUFTLENBQWtCO0lBQzNCLFNBQVMsQ0FBaUI7SUFDMUIsZ0JBQWdCLENBQWlCO0lBQ2pDLGtCQUFrQixDQUF5QjtJQUMzQyxtQkFBbUIsQ0FBa0I7SUFDckMsZ0JBQWdCLENBQWtCO0lBQ2xDLGdCQUFnQixDQUFpQjtJQUNqQyxpQkFBaUIsQ0FBa0I7SUFDbkMsbUJBQW1CLENBQWtCO0lBQ3JDLFdBQVcsQ0FBaUI7SUFFNUMsWUFBWSxLQUFnQixFQUFFLEVBQVUsRUFBRSxLQUFvQjtRQUM1RCxLQUFLLENBQUMsS0FBSyxFQUFFLEVBQUUsRUFBRSxLQUFLLENBQUMsQ0FBQztRQUV4Qiw0REFBNEQ7UUFDNUQsTUFBTSxVQUFVLEdBQUcsSUFBSSxHQUFHLENBQUMsSUFBSSxDQUFDLElBQUksRUFBRSxtQkFBbUIsRUFBRTtZQUN6RCxTQUFTLEVBQUUsSUFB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LENBQUMsQ0FBQztRQUVoRCxxRkFBcUY7UUFDckYsVUFBVSxDQUFDLFNBQVMsQ0FBQyxNQUFNLEVBQUUsSUFBSSxVQUFVLENBQUMsaUJBQWlCLENBQUMsSUFBSSxDQUFDLG1CQUFtQixFQUFFO1lBQ3RGLEtBQUssRUFBRSxJQUFJO1NBQ1osQ0FBQyxFQUFFLHVCQUF1QixDQUFDLENBQUM7UUFFN0IsZ0VBQWdFO1FBQ2hFLFdBQVcsQ0FBQyxTQUFTLENBQUMsS0FBSyxFQUFFLElBQUksVUFBVSxDQUFDLGlCQUFpQixDQUFDLElBQUksQ0FBQyxtQkFBbUIsRUFBRTtZQUN0RixLQUFLLEVBQUUsSUFBSTtTQUNaLENBQUMsRUFBRSx1QkFBdUIsQ0FBQyxDQUFDO1FBRTdCLHFCQUFxQjtRQUNyQixJQUFJLEdBQUcsQ0FBQyxTQUFTLENBQUMsSUFBSSxFQUFFLFFBQVEsRUFBRTtZQUNoQyxLQUFLLEVBQUUsSUFBSSxDQUFDLEdBQUcsQ0FBQyxHQUFHO1lBQ25CLFdBQVcsRUFBRSw0QkFBNEI7U0FDMUMsQ0FBQyxDQUFDO0lBQ0wsQ0FBQztDQUNGO0FBdDVCRCwwQ0FzNUJDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBDREsgU3RhY2sgZm9yIEFQSSBHYXRld2F5IGFuZCBMYW1iZGEgaW50ZWdyYXRpb25cbiAqIFxuICogUmVxdWlyZW1lbnRzOiAxLjEsIDUuMSwgNi4xXG4gKi9cblxuaW1wb3J0ICogYXMgY2RrIGZyb20gJ2F3cy1jZGstbGliJztcbmltcG9ydCAqIGFzIGFwaWdhdGV3YXkgZnJvbSAnYXdzLWNkay1saWIvYXdzLWFwaWdhdGV3YXknO1xuaW1wb3J0ICogYXMgbGFtYmRhIGZyb20gJ2F3cy1jZGstbGliL2F3cy1sYW1iZGEnO1xuaW1wb3J0ICogYXMgaWFtIGZyb20gJ2F3cy1jZGstbGliL2F3cy1pYW0nO1xuaW1wb3J0ICogYXMgZHluYW1vZGIgZnJvbSAnYXdzLWNkay1saWIvYXdzLWR5bmFtb2RiJztcbmltcG9ydCAqIGFzIHNucyBmcm9tICdhd3MtY2RrLWxpYi9hd3Mtc25zJztcbmltcG9ydCAqIGFzIGNvZ25pdG8gZnJvbSAnYXdzLWNkay1saWIvYXdzLWNvZ25pdG8nO1xuaW1wb3J0IHsgQ29uc3RydWN0IH0gZnJvbSAnY29uc3RydWN0cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgQXBpU3RhY2tQcm9wcyBleHRlbmRzIGNkay5TdGFja1Byb3BzIHtcbiAgc2FuZGJveFRhYmxlOiBkeW5hbW9kYi5JVGFibGU7XG4gIHJlcXVlc3RzVGFibGU6IGR5bmFtb2RiLklUYWJsZTtcbiAgc2V0dGluZ3NUYWJsZTogZHluYW1vZGIuSVRhYmxlO1xuICB1c2VyTm90aWZpY2F0aW9uVG9waWM/OiBzbnMuSVRvcGljO1xuICBhZG1pbk5vdGlmaWNhdGlvblRvcGljPzogc25zLklUb3BpYztcbiAgcm9sZUNyZWF0b3JMYW1iZGE/OiBsYW1iZGEuSUZ1bmN0aW9uO1xuICB1c2VyUG9vbElkPzogc3RyaW5nO1xuICB1c2VyUG9vbEFybj86IHN0cmluZztcbn1cblxuLyoqXG4gKiBDREsgU3RhY2sgdGhhdCBjcmVhdGVzIEFQSSBHYXRld2F5IFJFU1QgQVBJIGFuZCBMYW1iZGEgZnVuY3Rpb25zXG4gKiBmb3IgdGhlIElubm92YXRpb24gU2FuZGJveCBzeXN0ZW0uXG4gKi9cbmV4cG9ydCBjbGFzcyBTYW5kYm94QXBpU3RhY2sgZXh0ZW5kcyBjZGsuU3RhY2sge1xuICBwdWJsaWMgcmVhZG9ubHkgYXBpOiBhcGlnYXRld2F5LlJlc3RBcGk7XG4gIHB1YmxpYyByZWFkb25seSBwcm92aXNpb25MYW1iZGE6IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IGludmVudG9yeUxhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgZXh0ZW5zaW9uTGFtYmRhOiBsYW1iZGEuRnVuY3Rpb247XG4gIHB1YmxpYyByZWFkb25seSBidWRnZXRBbGVydExhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgY2xlYW51cExhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgcmVxdWVzdExhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgc2V0dGluZ3NMYW1iZGE6IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IHVzZXJMYW1iZGE6IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IHNjcExhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgc2NwQWlMYW1iZGE6IGxhbWJkYS5GdW5jdGlvbjtcbiAgcHVibGljIHJlYWRvbmx5IGNvdXJzZUxhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgY291cnNlc1RhYmxlOiBkeW5hbW9kYi5UYWJsZTtcbiAgcHVibGljIHJlYWRvbmx5IGxhYkxhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgbGFic1RhYmxlOiBkeW5hbW9kYi5UYWJsZTtcbiAgcHVibGljIHJlYWRvbmx5IGxhYlByb2dyZXNzVGFibGU6IGR5bmFtb2RiLlRhYmxlO1xuICBwdWJsaWMgcmVhZG9ubHkgbGFiSW5zdGFuY2VQcm9maWxlOiBpYW0uQ2ZuSW5zdGFuY2VQcm9maWxlO1xuICBwdWJsaWMgcmVhZG9ubHkgbGFiU3RhdHVzU3luY0xhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgYXNzaWdubWVudExhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgYXNzaWdubWVudHNUYWJsZTogZHluYW1vZGIuVGFibGU7XG4gIHB1YmxpYyByZWFkb25seSB1c2FnZVJlcG9ydExhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgbG9naW5UcmFja2luZ0xhbWJkYTogbGFtYmRhLkZ1bmN0aW9uO1xuICBwdWJsaWMgcmVhZG9ubHkgbG9naW5zVGFibGU6IGR5bmFtb2RiLlRhYmxlO1xuXG4gIGNvbnN0cnVjdG9yKHNjb3BlOiBDb25zdHJ1Y3QsIGlkOiBzdHJpbmcsIHByb3BzOiBBcGlTdGFja1Byb3BzKSB7XG4gICAgc3VwZXIoc2NvcGUsIGlkLCBwcm9wcyk7XG5cbiAgICAvLyBDcmVhdGUgSUFNIHJvbGUgZm9yIExhbWJkYSBmdW5jdGlvbnMgd2l0aCBEeW5hbW9EQiBhY2Nlc3NcbiAgICBjb25zdCBsYW1iZGFSb2xlID0gbmV3IGlhbS5Sb2xlKHRoaXMsICdTYW5kYm94TGFtYmRhUm9sZScsIHtcbiAgICAgIGFzc3VtZWRCeTogbmV3IGlhbS5TZXJ2aWNlUHJpbmNpcGFsKCdsYW1iZGEuYW1hem9uYXdzLmNvbScpLFxuICAgICAgbWFuYWdlZFBvbGljaWVzOiBbXG4gICAgICAgIGlhbS5NYW5hZ2VkUG9saWN5LmZyb21Bd3NNYW5hZ2VkUG9saWN5TmFtZSgnc2VydmljZS1yb2xlL0FXU0xhbWJkYUJhc2ljRXhlY3V0aW9uUm9sZScpLFxuICAgICAgXSxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IER5bmFtb0RCIHBlcm1pc3Npb25zXG4gICAgcHJvcHMuc2FuZGJveFRhYmxlLmdyYW50UmVhZFdyaXRlRGF0YShsYW1iZGFSb2xlKTtcblxuXG4gICAgLy8gQWRkIE9yZ2FuaXphdGlvbnMgcGVybWlzc2lvbnMgZm9yIHByb3Zpc2lvbmluZ1xuICAgIGxhbWJkYVJvbGUuYWRkVG9Qb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogW1xuICAgICAgICAnb3JnYW5pemF0aW9uczpDcmVhdGVBY2NvdW50JyxcbiAgICAgICAgJ29yZ2FuaXphdGlvbnM6RGVzY3JpYmVBY2NvdW50JyxcbiAgICAgICAgJ29yZ2FuaXphdGlvbnM6TW92ZUFjY291bnQnLFxuICAgICAgICAnb3JnYW5pemF0aW9uczpMaXN0QWNjb3VudHMnLFxuICAgICAgICAnb3JnYW5pemF0aW9uczpMaXN0QWNjb3VudHNGb3JQYXJlbnQnLFxuICAgICAgXSxcbiAgICAgIHJlc291cmNlczogWycqJ10sXG4gICAgfSkpO1xuXG4gICAgLy8gQWRkIEJ1ZGdldHMgcGVybWlzc2lvbnNcbiAgICBsYW1iZGFSb2xlLmFkZFRvUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgIGVmZmVjdDogaWFtLkVmZmVjdC5BTExPVyxcbiAgICAgIGFjdGlvbnM6IFtcbiAgICAgICAgJ2J1ZGdldHM6Q3JlYXRlQnVkZ2V0JyxcbiAgICAgICAgJ2J1ZGdldHM6TW9kaWZ5QnVkZ2V0JyxcbiAgICAgICAgJ2J1ZGdldHM6Vmlld0J1ZGdldCcsXG4gICAgICBdLFxuICAgICAgcmVzb3VyY2VzOiBbJyonXSxcbiAgICB9KSk7XG5cbiAgICAvLyBBZGQgU05TIHBlcm1pc3Npb25zIGZvciBub3RpZmljYXRpb25zXG4gICAgaWYgKHByb3BzLnVzZXJOb3RpZmljYXRpb25Ub3BpYykge1xuICAgICAgcHJvcHMudXNlck5vdGlmaWNhdGlvblRvcGljLmdyYW50UHVibGlzaChsYW1iZGFSb2xlKTtcbiAgICB9XG4gICAgaWYgKHByb3BzLmFkbWluTm90aWZpY2F0aW9uVG9waWMpIHtcbiAgICAgIHByb3BzLmFkbWluTm90aWZpY2F0aW9uVG9waWMuZ3JhbnRQdWJsaXNoKGxhbWJkYVJvbGUpO1xuICAgIH1cblxuICAgIC8vIENvbW1vbiBMYW1iZGEgZW52aXJvbm1lbnQgdmFyaWFibGVzXG4gICAgY29uc3QgY29tbW9uRW52ID0ge1xuICAgICAgU0FOREJPWF9UQUJMRV9OQU1FOiBwcm9wcy5zYW5kYm94VGFibGUudGFibGVOYW1lLFxuICAgICAgVVNFUl9OT1RJRklDQVRJT05fVE9QSUNfQVJOOiBwcm9wcy51c2VyTm90aWZpY2F0aW9uVG9waWM/LnRvcGljQXJuID8/ICcnLFxuICAgICAgQURNSU5fTk9USUZJQ0FUSU9OX1RPUElDX0FSTjogcHJvcHMuYWRtaW5Ob3RpZmljYXRpb25Ub3BpYz8udG9waWNBcm4gPz8gJycsXG4gICAgfTtcblxuICAgIC8vIFByb3Zpc2lvbiBMYW1iZGEgLSBQT1NUIC9zYW5kYm94ZXNcbiAgICAvLyBSZXF1aXJlbWVudHM6IDEuMSwgMS4yLCAxLjMsIDEuNCwgMS41LCAyLjFcbiAgICB0aGlzLnByb3Zpc2lvbkxhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1Byb3Zpc2lvbkhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvcHJvdmlzaW9uLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcyg2MCksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICAuLi5jb21tb25FbnYsXG4gICAgICAgIFJPTEVfQ1JFQVRPUl9BUk46IHByb3BzLnJvbGVDcmVhdG9yTGFtYmRhPy5mdW5jdGlvbkFybiA/PyAnJyxcbiAgICAgICAgQVdTX0FDQ09VTlRfSUQ6IGNkay5Bd3MuQUNDT1VOVF9JRCxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgc2FuZGJveCBwcm92aXNpb25pbmcgcmVxdWVzdHMnLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgcGVybWlzc2lvbiB0byBpbnZva2Ugcm9sZSBjcmVhdG9yXG4gICAgaWYgKHByb3BzLnJvbGVDcmVhdG9yTGFtYmRhKSB7XG4gICAgICBwcm9wcy5yb2xlQ3JlYXRvckxhbWJkYS5ncmFudEludm9rZSh0aGlzLnByb3Zpc2lvbkxhbWJkYSk7XG4gICAgfVxuXG4gICAgLy8gSW52ZW50b3J5IExhbWJkYSAtIEdFVCAvc2FuZGJveGVzLCBHRVQgL2FkbWluL3NhbmRib3hlc1xuICAgIC8vIFJlcXVpcmVtZW50czogNi4xLCA2LjIsIDYuNFxuICAgIHRoaXMuaW52ZW50b3J5TGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnSW52ZW50b3J5SGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9pbnZlbnRvcnktaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDE1KSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiBjb21tb25FbnYsXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgc2FuZGJveCBpbnZlbnRvcnkgcXVlcmllcycsXG4gICAgfSk7XG5cbiAgICAvLyBFeHRlbnNpb24gTGFtYmRhIC0gUE9TVCAvc2FuZGJveGVzL3tpZH0vZXh0ZW5kXG4gICAgLy8gUmVxdWlyZW1lbnRzOiA1LjEsIDUuMiwgNS4zLCA1LjRcbiAgICB0aGlzLmV4dGVuc2lvbkxhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ0V4dGVuc2lvbkhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvZXh0ZW5zaW9uLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygxNSksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDogY29tbW9uRW52LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIGxlYXNlIGV4dGVuc2lvbiByZXF1ZXN0cycsXG4gICAgfSk7XG5cbiAgICAvLyBCdWRnZXQgQWxlcnQgTGFtYmRhIC0gU05TIHRyaWdnZXJcbiAgICAvLyBSZXF1aXJlbWVudHM6IDIuMiwgMi4zLCAyLjVcbiAgICB0aGlzLmJ1ZGdldEFsZXJ0TGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnQnVkZ2V0QWxlcnRIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL2J1ZGdldC1hbGVydC1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMzApLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZW52aXJvbm1lbnQ6IGNvbW1vbkVudixcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBidWRnZXQgYWxlcnQgbm90aWZpY2F0aW9ucycsXG4gICAgfSk7XG5cbiAgICAvLyBDbGVhbnVwIExhbWJkYSAtIEV2ZW50QnJpZGdlIHRyaWdnZXJcbiAgICAvLyBSZXF1aXJlbWVudHM6IDQuMSwgNC4yLCA0LjMsIDQuNFxuICAgIHRoaXMuY2xlYW51cExhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ0NsZWFudXBIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL2NsZWFudXAtaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5taW51dGVzKDUpLFxuICAgICAgbWVtb3J5U2l6ZTogNTEyLFxuICAgICAgZW52aXJvbm1lbnQ6IGNvbW1vbkVudixcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBzY2hlZHVsZWQgc2FuZGJveCBjbGVhbnVwJyxcbiAgICB9KTtcblxuICAgIC8vIFJlcXVlc3QgSGFuZGxlciAtIEFwcHJvdmFsIHdvcmtmbG93XG4gICAgdGhpcy5yZXF1ZXN0TGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnUmVxdWVzdEhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvcmVxdWVzdC1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoNjApLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZW52aXJvbm1lbnQ6IHtcbiAgICAgICAgLi4uY29tbW9uRW52LFxuICAgICAgICBSRVFVRVNUU19UQUJMRV9OQU1FOiBwcm9wcy5yZXF1ZXN0c1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgICAgUk9MRV9DUkVBVE9SX0FSTjogcHJvcHMucm9sZUNyZWF0b3JMYW1iZGE/LmZ1bmN0aW9uQXJuID8/ICcnLFxuICAgICAgICBBV1NfQUNDT1VOVF9JRDogY2RrLkF3cy5BQ0NPVU5UX0lELFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBzYW5kYm94IHJlcXVlc3QgYXBwcm92YWwgd29ya2Zsb3cnLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgcmVxdWVzdCBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgcHJvcHMucmVxdWVzdHNUYWJsZS5ncmFudFJlYWRXcml0ZURhdGEodGhpcy5yZXF1ZXN0TGFtYmRhKTtcbiAgICBpZiAocHJvcHMucm9sZUNyZWF0b3JMYW1iZGEpIHtcbiAgICAgIHByb3BzLnJvbGVDcmVhdG9yTGFtYmRhLmdyYW50SW52b2tlKHRoaXMucmVxdWVzdExhbWJkYSk7XG4gICAgfVxuXG4gICAgLy8gU2V0dGluZ3MgSGFuZGxlciAtIERvbWFpbiBtYW5hZ2VtZW50XG4gICAgdGhpcy5zZXR0aW5nc0xhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1NldHRpbmdzSGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9zZXR0aW5ncy1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMTUpLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZW52aXJvbm1lbnQ6IHtcbiAgICAgICAgU0VUVElOR1NfVEFCTEVfTkFNRTogcHJvcHMuc2V0dGluZ3NUYWJsZS50YWJsZU5hbWUsXG4gICAgICB9LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIHNldHRpbmdzIGFuZCBkb21haW4gbWFuYWdlbWVudCcsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBzZXR0aW5ncyBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgcHJvcHMuc2V0dGluZ3NUYWJsZS5ncmFudFJlYWRXcml0ZURhdGEodGhpcy5zZXR0aW5nc0xhbWJkYSk7XG5cbiAgICAvLyBVc2VyIEhhbmRsZXIgLSBVc2VyIG1hbmFnZW1lbnQgKGFkbWluKVxuICAgIHRoaXMudXNlckxhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1VzZXJIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL3VzZXItaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDMwKSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIFVTRVJfUE9PTF9JRDogcHJvcHMudXNlclBvb2xJZCA/PyAnJyxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgdXNlciBtYW5hZ2VtZW50IGZvciBhZG1pbnMnLFxuICAgIH0pO1xuXG4gICAgLy8gU0NQIFRlbXBsYXRlIEhhbmRsZXJcbiAgICB0aGlzLnNjcExhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1NDUEhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvc2NwLWhhbmRsZXIuaGFuZGxlcicsXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tQXNzZXQoJ2Rpc3QnKSxcbiAgICAgIHJvbGU6IGxhbWJkYVJvbGUsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcygxNSksXG4gICAgICBtZW1vcnlTaXplOiAyNTYsXG4gICAgICBlbnZpcm9ubWVudDoge1xuICAgICAgICBTRVRUSU5HU19UQUJMRV9OQU1FOiBwcm9wcy5zZXR0aW5nc1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0hhbmRsZXMgU0NQIHRlbXBsYXRlIG1hbmFnZW1lbnQnLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgU0NQIGhhbmRsZXIgcGVybWlzc2lvbnNcbiAgICBwcm9wcy5zZXR0aW5nc1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLnNjcExhbWJkYSk7XG5cbiAgICAvLyBTQ1AgQUkgSGFuZGxlciAtIEdlbmVyYXRlIGFuZCB2YWxpZGF0ZSBTQ1BzIHVzaW5nIEJlZHJvY2tcbiAgICB0aGlzLnNjcEFpTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnU0NQQUlIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL3NjcC1haS1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoNjApLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZGVzY3JpcHRpb246ICdBSS1wb3dlcmVkIFNDUCBnZW5lcmF0aW9uIGFuZCB2YWxpZGF0aW9uJyxcbiAgICB9KTtcblxuICAgIC8vIEdyYW50IEJlZHJvY2sgcGVybWlzc2lvbnNcbiAgICB0aGlzLnNjcEFpTGFtYmRhLmFkZFRvUm9sZVBvbGljeShuZXcgaWFtLlBvbGljeVN0YXRlbWVudCh7XG4gICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICBhY3Rpb25zOiBbJ2JlZHJvY2s6SW52b2tlTW9kZWwnXSxcbiAgICAgIHJlc291cmNlczogWydhcm46YXdzOmJlZHJvY2s6Kjo6Zm91bmRhdGlvbi1tb2RlbC9hbnRocm9waWMuY2xhdWRlLTMtaGFpa3UtMjAyNDAzMDctdjE6MCddLFxuICAgIH0pKTtcblxuICAgIC8vIENyZWF0ZSBDb3Vyc2VzIER5bmFtb0RCIHRhYmxlXG4gICAgdGhpcy5jb3Vyc2VzVGFibGUgPSBuZXcgZHluYW1vZGIuVGFibGUodGhpcywgJ0NvdXJzZXNUYWJsZScsIHtcbiAgICAgIHRhYmxlTmFtZTogJ1NhbmRib3hDb3Vyc2VzJyxcbiAgICAgIHBhcnRpdGlvbktleTogeyBuYW1lOiAnaWQnLCB0eXBlOiBkeW5hbW9kYi5BdHRyaWJ1dGVUeXBlLlNUUklORyB9LFxuICAgICAgYmlsbGluZ01vZGU6IGR5bmFtb2RiLkJpbGxpbmdNb2RlLlBBWV9QRVJfUkVRVUVTVCxcbiAgICAgIHJlbW92YWxQb2xpY3k6IGNkay5SZW1vdmFsUG9saWN5LkRFU1RST1ksXG4gICAgfSk7XG5cbiAgICAvLyBDb3Vyc2UgSGFuZGxlciAtIENvdXJzZSBtYW5hZ2VtZW50XG4gICAgdGhpcy5jb3Vyc2VMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdDb3Vyc2VIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL2NvdXJzZS1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoMTIwKSxcbiAgICAgIG1lbW9yeVNpemU6IDUxMixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIENPVVJTRVNfVEFCTEVfTkFNRTogdGhpcy5jb3Vyc2VzVGFibGUudGFibGVOYW1lLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBjb3Vyc2UgbWFuYWdlbWVudCBhbmQgQUkgZ2VuZXJhdGlvbicsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBDb3Vyc2UgaGFuZGxlciBwZXJtaXNzaW9uc1xuICAgIHRoaXMuY291cnNlc1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLmNvdXJzZUxhbWJkYSk7XG4gICAgdGhpcy5jb3Vyc2VMYW1iZGEuYWRkVG9Sb2xlUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgIGVmZmVjdDogaWFtLkVmZmVjdC5BTExPVyxcbiAgICAgIGFjdGlvbnM6IFsnYmVkcm9jazpJbnZva2VNb2RlbCddLFxuICAgICAgcmVzb3VyY2VzOiBbJ2Fybjphd3M6YmVkcm9jazoqOjpmb3VuZGF0aW9uLW1vZGVsL2FudGhyb3BpYy5jbGF1ZGUtMy1oYWlrdS0yMDI0MDMwNy12MTowJ10sXG4gICAgfSkpO1xuXG4gICAgLy8gQ3JlYXRlIExhYnMgRHluYW1vREIgdGFibGVcbiAgICB0aGlzLmxhYnNUYWJsZSA9IG5ldyBkeW5hbW9kYi5UYWJsZSh0aGlzLCAnTGFic1RhYmxlJywge1xuICAgICAgdGFibGVOYW1lOiAnU2FuZGJveExhYnMnLFxuICAgICAgcGFydGl0aW9uS2V5OiB7IG5hbWU6ICdpZCcsIHR5cGU6IGR5bmFtb2RiLkF0dHJpYnV0ZVR5cGUuU1RSSU5HIH0sXG4gICAgICBiaWxsaW5nTW9kZTogZHluYW1vZGIuQmlsbGluZ01vZGUuUEFZX1BFUl9SRVFVRVNULFxuICAgICAgcmVtb3ZhbFBvbGljeTogY2RrLlJlbW92YWxQb2xpY3kuREVTVFJPWSxcbiAgICB9KTtcblxuICAgIC8vIENyZWF0ZSBMYWJQcm9ncmVzcyBEeW5hbW9EQiB0YWJsZSAtIHRyYWNrcyBwZXItdXNlciBleGVyY2lzZSBjb21wbGV0aW9uIChjcm9zcy12YWxpZGF0aW9uKVxuICAgIC8vIFBLOiB1c2VySWQsIFNLOiBwcm9ncmVzc0tleSAoXCI8Y291cnNlSWQ+IzxleGVyY2lzZUlkPlwiKVxuICAgIC8vIEdTSSBDb3Vyc2VJbmRleCAoY291cnNlSWQgLT4gdXNlcklkKSBwb3dlcnMgdGhlIGFkbWluIGNvbXBsZXRpb24gcmVwb3J0LlxuICAgIHRoaXMubGFiUHJvZ3Jlc3NUYWJsZSA9IG5ldyBkeW5hbW9kYi5UYWJsZSh0aGlzLCAnTGFiUHJvZ3Jlc3NUYWJsZScsIHtcbiAgICAgIHRhYmxlTmFtZTogJ0xhYlByb2dyZXNzJyxcbiAgICAgIHBhcnRpdGlvbktleTogeyBuYW1lOiAndXNlcklkJywgdHlwZTogZHluYW1vZGIuQXR0cmlidXRlVHlwZS5TVFJJTkcgfSxcbiAgICAgIHNvcnRLZXk6IHsgbmFtZTogJ3Byb2dyZXNzS2V5JywgdHlwZTogZHluYW1vZGIuQXR0cmlidXRlVHlwZS5TVFJJTkcgfSxcbiAgICAgIGJpbGxpbmdNb2RlOiBkeW5hbW9kYi5CaWxsaW5nTW9kZS5QQVlfUEVSX1JFUVVFU1QsXG4gICAgICByZW1vdmFsUG9saWN5OiBjZGsuUmVtb3ZhbFBvbGljeS5ERVNUUk9ZLFxuICAgIH0pO1xuICAgIHRoaXMubGFiUHJvZ3Jlc3NUYWJsZS5hZGRHbG9iYWxTZWNvbmRhcnlJbmRleCh7XG4gICAgICBpbmRleE5hbWU6ICdDb3Vyc2VJbmRleCcsXG4gICAgICBwYXJ0aXRpb25LZXk6IHsgbmFtZTogJ2NvdXJzZUlkJywgdHlwZTogZHluYW1vZGIuQXR0cmlidXRlVHlwZS5TVFJJTkcgfSxcbiAgICAgIHNvcnRLZXk6IHsgbmFtZTogJ3VzZXJJZCcsIHR5cGU6IGR5bmFtb2RiLkF0dHJpYnV0ZVR5cGUuU1RSSU5HIH0sXG4gICAgICBwcm9qZWN0aW9uVHlwZTogZHluYW1vZGIuUHJvamVjdGlvblR5cGUuQUxMLFxuICAgIH0pO1xuXG4gICAgLy8gSW5zdGFuY2UgcHJvZmlsZSBzbyBsYWIgRUMyIGluc3RhbmNlcyByZWdpc3RlciB3aXRoIFNTTSBhbmQgY2FuIGJlIGdyYWRlZFxuICAgIC8vIHZpYSBTU00gUnVuIENvbW1hbmQgKHRoZSBLb2RlS29kZS1zdHlsZSBcImRpZCB0aGUgc3R1ZGVudCBmaW5pc2ggdGhlIGxhYj9cIiBjaGVjaykuXG4gICAgY29uc3QgbGFiSW5zdGFuY2VSb2xlID0gbmV3IGlhbS5Sb2xlKHRoaXMsICdMYWJJbnN0YW5jZVJvbGUnLCB7XG4gICAgICBhc3N1bWVkQnk6IG5ldyBpYW0uU2VydmljZVByaW5jaXBhbCgnZWMyLmFtYXpvbmF3cy5jb20nKSxcbiAgICAgIG1hbmFnZWRQb2xpY2llczogW1xuICAgICAgICBpYW0uTWFuYWdlZFBvbGljeS5mcm9tQXdzTWFuYWdlZFBvbGljeU5hbWUoJ0FtYXpvblNTTU1hbmFnZWRJbnN0YW5jZUNvcmUnKSxcbiAgICAgIF0sXG4gICAgICBkZXNjcmlwdGlvbjogJ0FsbG93cyBsYWIgRUMyIGluc3RhbmNlcyB0byBiZSBtYW5hZ2VkL2dyYWRlZCB2aWEgU1NNIFJ1biBDb21tYW5kJyxcbiAgICB9KTtcbiAgICB0aGlzLmxhYkluc3RhbmNlUHJvZmlsZSA9IG5ldyBpYW0uQ2ZuSW5zdGFuY2VQcm9maWxlKHRoaXMsICdMYWJJbnN0YW5jZVByb2ZpbGUnLCB7XG4gICAgICByb2xlczogW2xhYkluc3RhbmNlUm9sZS5yb2xlTmFtZV0sXG4gICAgfSk7XG5cbiAgICAvLyBMYWIgSGFuZGxlciAtIExhYiBlbnZpcm9ubWVudCBtYW5hZ2VtZW50XG4gICAgdGhpcy5sYWJMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdMYWJIYW5kbGVyJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnc3JjL2hhbmRsZXJzL2xhYi1oYW5kbGVyLmhhbmRsZXInLFxuICAgICAgY29kZTogbGFtYmRhLkNvZGUuZnJvbUFzc2V0KCdkaXN0JyksXG4gICAgICByb2xlOiBsYW1iZGFSb2xlLFxuICAgICAgdGltZW91dDogY2RrLkR1cmF0aW9uLnNlY29uZHMoNjApLFxuICAgICAgbWVtb3J5U2l6ZTogMjU2LFxuICAgICAgZW52aXJvbm1lbnQ6IHtcbiAgICAgICAgTEFCU19UQUJMRV9OQU1FOiB0aGlzLmxhYnNUYWJsZS50YWJsZU5hbWUsXG4gICAgICAgIFNBTkRCT1hfVEFCTEVfTkFNRTogcHJvcHMuc2FuZGJveFRhYmxlLnRhYmxlTmFtZSxcbiAgICAgICAgTEFCX1BST0dSRVNTX1RBQkxFX05BTUU6IHRoaXMubGFiUHJvZ3Jlc3NUYWJsZS50YWJsZU5hbWUsXG4gICAgICAgIENPVVJTRVNfVEFCTEVfTkFNRTogdGhpcy5jb3Vyc2VzVGFibGUudGFibGVOYW1lLFxuICAgICAgICBMQUJfSU5TVEFOQ0VfUFJPRklMRV9BUk46IHRoaXMubGFiSW5zdGFuY2VQcm9maWxlLmF0dHJBcm4sXG4gICAgICB9LFxuICAgICAgZGVzY3JpcHRpb246ICdIYW5kbGVzIGxhYiBlbnZpcm9ubWVudCBwcm92aXNpb25pbmcgYW5kIGNvbXBsZXRpb24gZ3JhZGluZyBpbiBzYW5kYm94ZXMnLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgTGFiIGhhbmRsZXIgcGVybWlzc2lvbnNcbiAgICB0aGlzLmxhYnNUYWJsZS5ncmFudFJlYWRXcml0ZURhdGEodGhpcy5sYWJMYW1iZGEpO1xuICAgIHRoaXMubGFiUHJvZ3Jlc3NUYWJsZS5ncmFudFJlYWRXcml0ZURhdGEodGhpcy5sYWJMYW1iZGEpO1xuICAgIHRoaXMuY291cnNlc1RhYmxlLmdyYW50UmVhZERhdGEodGhpcy5sYWJMYW1iZGEpO1xuICAgIHByb3BzLnNhbmRib3hUYWJsZS5ncmFudFJlYWREYXRhKHRoaXMubGFiTGFtYmRhKTtcbiAgICB0aGlzLmxhYkxhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogWydzdHM6QXNzdW1lUm9sZSddLFxuICAgICAgcmVzb3VyY2VzOiBbJ2Fybjphd3M6aWFtOjoqOnJvbGUvU2FuZGJveFJvbGUtKiddLFxuICAgIH0pKTtcblxuICAgIC8vIEdyYW50IEVDMiBwZXJtaXNzaW9ucyBmb3IgbGFiIHByb3Zpc2lvbmluZyBpbiBjdXJyZW50IGFjY291bnRcbiAgICB0aGlzLmxhYkxhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogW1xuICAgICAgICAnZWMyOlJ1bkluc3RhbmNlcycsXG4gICAgICAgICdlYzI6VGVybWluYXRlSW5zdGFuY2VzJyxcbiAgICAgICAgJ2VjMjpTdGFydEluc3RhbmNlcycsXG4gICAgICAgICdlYzI6U3RvcEluc3RhbmNlcycsXG4gICAgICAgICdlYzI6RGVzY3JpYmVJbnN0YW5jZXMnLFxuICAgICAgICAnZWMyOkRlc2NyaWJlU2VjdXJpdHlHcm91cHMnLFxuICAgICAgICAnZWMyOkF1dGhvcml6ZVNlY3VyaXR5R3JvdXBJbmdyZXNzJyxcbiAgICAgICAgJ2VjMjpSZXZva2VTZWN1cml0eUdyb3VwSW5ncmVzcycsXG4gICAgICAgICdlYzI6Q3JlYXRlVGFncycsXG4gICAgICAgICdlYzI6RGVzY3JpYmVTdWJuZXRzJyxcbiAgICAgICAgJ2VjMjpEZXNjcmliZVZwY3MnLFxuICAgICAgXSxcbiAgICAgIHJlc291cmNlczogWycqJ10sXG4gICAgfSkpO1xuXG4gICAgLy8gR3JhbnQgU1NNIFJ1biBDb21tYW5kIHBlcm1pc3Npb25zIGZvciBncmFkaW5nIHN0dWRlbnQgd29yayBvbiBsYWIgaW5zdGFuY2VzXG4gICAgdGhpcy5sYWJMYW1iZGEuYWRkVG9Sb2xlUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgIGVmZmVjdDogaWFtLkVmZmVjdC5BTExPVyxcbiAgICAgIGFjdGlvbnM6IFtcbiAgICAgICAgJ3NzbTpTZW5kQ29tbWFuZCcsXG4gICAgICAgICdzc206R2V0Q29tbWFuZEludm9jYXRpb24nLFxuICAgICAgICAnc3NtOkxpc3RDb21tYW5kSW52b2NhdGlvbnMnLFxuICAgICAgICAnc3NtOkRlc2NyaWJlSW5zdGFuY2VJbmZvcm1hdGlvbicsXG4gICAgICBdLFxuICAgICAgcmVzb3VyY2VzOiBbJyonXSxcbiAgICB9KSk7XG5cbiAgICAvLyBHcmFudCBJQU0gcGFzcyByb2xlIGZvciBFQzIgaW5zdGFuY2UgcHJvZmlsZSAocHJvdmlzaW9uaW5nICsgU1NNIGdyYWRpbmcgcHJvZmlsZSlcbiAgICB0aGlzLmxhYkxhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogWydpYW06UGFzc1JvbGUnXSxcbiAgICAgIHJlc291cmNlczogWycqJ10sXG4gICAgICBjb25kaXRpb25zOiB7XG4gICAgICAgIFN0cmluZ0VxdWFsczoge1xuICAgICAgICAgICdpYW06UGFzc2VkVG9TZXJ2aWNlJzogJ2VjMi5hbWF6b25hd3MuY29tJyxcbiAgICAgICAgfSxcbiAgICAgIH0sXG4gICAgfSkpO1xuXG4gICAgLy8gTGFiIFN0YXR1cyBTeW5jIExhbWJkYSAtIFNjaGVkdWxlZCBzeW5jIG9mIEVDMiBpbnN0YW5jZSBzdGF0dXMgdG8gRHluYW1vREJcbiAgICB0aGlzLmxhYlN0YXR1c1N5bmNMYW1iZGEgPSBuZXcgbGFtYmRhLkZ1bmN0aW9uKHRoaXMsICdMYWJTdGF0dXNTeW5jSGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy9sYWItc3RhdHVzLXN5bmMtaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDYwKSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIExBQlNfVEFCTEVfTkFNRTogdGhpcy5sYWJzVGFibGUudGFibGVOYW1lLFxuICAgICAgICBTQU5EQk9YX1RBQkxFX05BTUU6IHByb3BzLnNhbmRib3hUYWJsZS50YWJsZU5hbWUsXG4gICAgICB9LFxuICAgICAgZGVzY3JpcHRpb246ICdTeW5jcyBsYWIgRUMyIGluc3RhbmNlIHN0YXR1cyB0byBEeW5hbW9EQiBvbiBzY2hlZHVsZScsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBMYWIgU3RhdHVzIFN5bmMgaGFuZGxlciBwZXJtaXNzaW9uc1xuICAgIHRoaXMubGFic1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLmxhYlN0YXR1c1N5bmNMYW1iZGEpO1xuICAgIHByb3BzLnNhbmRib3hUYWJsZS5ncmFudFJlYWREYXRhKHRoaXMubGFiU3RhdHVzU3luY0xhbWJkYSk7XG4gICAgdGhpcy5sYWJTdGF0dXNTeW5jTGFtYmRhLmFkZFRvUm9sZVBvbGljeShuZXcgaWFtLlBvbGljeVN0YXRlbWVudCh7XG4gICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICBhY3Rpb25zOiBbJ3N0czpBc3N1bWVSb2xlJ10sXG4gICAgICByZXNvdXJjZXM6IFsnYXJuOmF3czppYW06Oio6cm9sZS9TYW5kYm94Um9sZS0qJ10sXG4gICAgfSkpO1xuICAgIHRoaXMubGFiU3RhdHVzU3luY0xhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgZWZmZWN0OiBpYW0uRWZmZWN0LkFMTE9XLFxuICAgICAgYWN0aW9uczogWydlYzI6RGVzY3JpYmVJbnN0YW5jZXMnXSxcbiAgICAgIHJlc291cmNlczogWycqJ10sXG4gICAgfSkpO1xuXG4gICAgLy8gQ3JlYXRlIENvdXJzZSBBc3NpZ25tZW50cyBEeW5hbW9EQiB0YWJsZVxuICAgIHRoaXMuYXNzaWdubWVudHNUYWJsZSA9IG5ldyBkeW5hbW9kYi5UYWJsZSh0aGlzLCAnQXNzaWdubWVudHNUYWJsZScsIHtcbiAgICAgIHRhYmxlTmFtZTogJ0NvdXJzZUFzc2lnbm1lbnRzJyxcbiAgICAgIHBhcnRpdGlvbktleTogeyBuYW1lOiAnaWQnLCB0eXBlOiBkeW5hbW9kYi5BdHRyaWJ1dGVUeXBlLlNUUklORyB9LFxuICAgICAgYmlsbGluZ01vZGU6IGR5bmFtb2RiLkJpbGxpbmdNb2RlLlBBWV9QRVJfUkVRVUVTVCxcbiAgICAgIHJlbW92YWxQb2xpY3k6IGNkay5SZW1vdmFsUG9saWN5LkRFU1RST1ksXG4gICAgfSk7XG5cbiAgICAvLyBDb3Vyc2UgQXNzaWdubWVudCBIYW5kbGVyXG4gICAgdGhpcy5hc3NpZ25tZW50TGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnQXNzaWdubWVudEhhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvY291cnNlLWFzc2lnbm1lbnQtaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDMwKSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIEFTU0lHTk1FTlRTX1RBQkxFX05BTUU6IHRoaXMuYXNzaWdubWVudHNUYWJsZS50YWJsZU5hbWUsXG4gICAgICAgIENPVVJTRVNfVEFCTEVfTkFNRTogdGhpcy5jb3Vyc2VzVGFibGUudGFibGVOYW1lLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSGFuZGxlcyBjb3Vyc2UgYXNzaWdubWVudHMgdG8gdXNlcnMnLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgQXNzaWdubWVudCBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgdGhpcy5hc3NpZ25tZW50c1RhYmxlLmdyYW50UmVhZFdyaXRlRGF0YSh0aGlzLmFzc2lnbm1lbnRMYW1iZGEpO1xuICAgIHRoaXMuY291cnNlc1RhYmxlLmdyYW50UmVhZERhdGEodGhpcy5hc3NpZ25tZW50TGFtYmRhKTtcblxuICAgIC8vIFVzYWdlIFJlcG9ydCBIYW5kbGVyXG4gICAgdGhpcy51c2FnZVJlcG9ydExhbWJkYSA9IG5ldyBsYW1iZGEuRnVuY3Rpb24odGhpcywgJ1VzYWdlUmVwb3J0SGFuZGxlcicsIHtcbiAgICAgIHJ1bnRpbWU6IGxhbWJkYS5SdW50aW1lLk5PREVKU18xOF9YLFxuICAgICAgaGFuZGxlcjogJ3NyYy9oYW5kbGVycy91c2FnZS1yZXBvcnQtaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDMwKSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIExBQlNfVEFCTEVfTkFNRTogdGhpcy5sYWJzVGFibGUudGFibGVOYW1lLFxuICAgICAgfSxcbiAgICAgIGRlc2NyaXB0aW9uOiAnR2VuZXJhdGVzIHVzYWdlIHJlcG9ydHMgcGVyIHVzZXInLFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgVXNhZ2UgUmVwb3J0IGhhbmRsZXIgcGVybWlzc2lvbnNcbiAgICB0aGlzLmxhYnNUYWJsZS5ncmFudFJlYWREYXRhKHRoaXMudXNhZ2VSZXBvcnRMYW1iZGEpO1xuXG4gICAgLy8gQ3JlYXRlIFVzZXIgTG9naW5zIER5bmFtb0RCIHRhYmxlXG4gICAgdGhpcy5sb2dpbnNUYWJsZSA9IG5ldyBkeW5hbW9kYi5UYWJsZSh0aGlzLCAnTG9naW5zVGFibGUnLCB7XG4gICAgICB0YWJsZU5hbWU6ICdVc2VyTG9naW5zJyxcbiAgICAgIHBhcnRpdGlvbktleTogeyBuYW1lOiAnaWQnLCB0eXBlOiBkeW5hbW9kYi5BdHRyaWJ1dGVUeXBlLlNUUklORyB9LFxuICAgICAgYmlsbGluZ01vZGU6IGR5bmFtb2RiLkJpbGxpbmdNb2RlLlBBWV9QRVJfUkVRVUVTVCxcbiAgICAgIHJlbW92YWxQb2xpY3k6IGNkay5SZW1vdmFsUG9saWN5LkRFU1RST1ksXG4gICAgfSk7XG5cbiAgICAvLyBMb2dpbiBUcmFja2luZyBIYW5kbGVyXG4gICAgdGhpcy5sb2dpblRyYWNraW5nTGFtYmRhID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnTG9naW5UcmFja2luZ0hhbmRsZXInLCB7XG4gICAgICBydW50aW1lOiBsYW1iZGEuUnVudGltZS5OT0RFSlNfMThfWCxcbiAgICAgIGhhbmRsZXI6ICdzcmMvaGFuZGxlcnMvbG9naW4tdHJhY2tpbmctaGFuZGxlci5oYW5kbGVyJyxcbiAgICAgIGNvZGU6IGxhbWJkYS5Db2RlLmZyb21Bc3NldCgnZGlzdCcpLFxuICAgICAgcm9sZTogbGFtYmRhUm9sZSxcbiAgICAgIHRpbWVvdXQ6IGNkay5EdXJhdGlvbi5zZWNvbmRzKDE1KSxcbiAgICAgIG1lbW9yeVNpemU6IDI1NixcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIExPR0lOU19UQUJMRV9OQU1FOiB0aGlzLmxvZ2luc1RhYmxlLnRhYmxlTmFtZSxcbiAgICAgIH0sXG4gICAgICBkZXNjcmlwdGlvbjogJ1RyYWNrcyB1c2VyIGxvZ2luIGV2ZW50cycsXG4gICAgfSk7XG5cbiAgICAvLyBHcmFudCBMb2dpbiBUcmFja2luZyBoYW5kbGVyIHBlcm1pc3Npb25zXG4gICAgdGhpcy5sb2dpbnNUYWJsZS5ncmFudFJlYWRXcml0ZURhdGEodGhpcy5sb2dpblRyYWNraW5nTGFtYmRhKTtcblxuICAgIC8vIEdyYW50IENvZ25pdG8gcGVybWlzc2lvbnMgdG8gdXNlciBoYW5kbGVyXG4gICAgaWYgKHByb3BzLnVzZXJQb29sSWQpIHtcbiAgICAgIHRoaXMudXNlckxhbWJkYS5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgICBlZmZlY3Q6IGlhbS5FZmZlY3QuQUxMT1csXG4gICAgICAgIGFjdGlvbnM6IFtcbiAgICAgICAgICAnY29nbml0by1pZHA6TGlzdFVzZXJzJyxcbiAgICAgICAgICAnY29nbml0by1pZHA6QWRtaW5DcmVhdGVVc2VyJyxcbiAgICAgICAgICAnY29nbml0by1pZHA6QWRtaW5EZWxldGVVc2VyJyxcbiAgICAgICAgICAnY29nbml0by1pZHA6QWRtaW5BZGRVc2VyVG9Hcm91cCcsXG4gICAgICAgICAgJ2NvZ25pdG8taWRwOkFkbWluR2V0VXNlcicsXG4gICAgICAgICAgJ2NvZ25pdG8taWRwOkFkbWluU2V0VXNlclBhc3N3b3JkJyxcbiAgICAgICAgXSxcbiAgICAgICAgcmVzb3VyY2VzOiBbYGFybjphd3M6Y29nbml0by1pZHA6JHt0aGlzLnJlZ2lvbn06JHt0aGlzLmFjY291bnR9OnVzZXJwb29sLyR7cHJvcHMudXNlclBvb2xJZH1gXSxcbiAgICAgIH0pKTtcbiAgICB9XG5cbiAgICAvLyBDcmVhdGUgUkVTVCBBUElcbiAgICB0aGlzLmFwaSA9IG5ldyBhcGlnYXRld2F5LlJlc3RBcGkodGhpcywgJ1NhbmRib3hBcGknLCB7XG4gICAgICByZXN0QXBpTmFtZTogJ0lubm92YXRpb24gU2FuZGJveCBBUEknLFxuICAgICAgZGVzY3JpcHRpb246ICdBUEkgZm9yIElubm92YXRpb24gU2FuZGJveCBzZWxmLXNlcnZpY2Ugb3BlcmF0aW9ucycsXG4gICAgICBkZXBsb3lPcHRpb25zOiB7XG4gICAgICAgIHN0YWdlTmFtZTogJ3Byb2QnLFxuICAgICAgICB0aHJvdHRsaW5nQnVyc3RMaW1pdDogMTAwLFxuICAgICAgICB0aHJvdHRsaW5nUmF0ZUxpbWl0OiA1MCxcbiAgICAgIH0sXG4gICAgICBkZWZhdWx0Q29yc1ByZWZsaWdodE9wdGlvbnM6IHtcbiAgICAgICAgYWxsb3dPcmlnaW5zOiBhcGlnYXRld2F5LkNvcnMuQUxMX09SSUdJTlMsXG4gICAgICAgIGFsbG93TWV0aG9kczogYXBpZ2F0ZXdheS5Db3JzLkFMTF9NRVRIT0RTLFxuICAgICAgICBhbGxvd0hlYWRlcnM6IFsnQ29udGVudC1UeXBlJywgJ0F1dGhvcml6YXRpb24nLCAnWC1Vc2VyLUlkJ10sXG4gICAgICB9LFxuICAgIH0pO1xuXG4gICAgLy8gQWRkIEdhdGV3YXkgUmVzcG9uc2VzIGZvciBDT1JTIG9uIGVycm9yIHJlc3BvbnNlcyAoNFhYLCA1WFgpXG4gICAgLy8gVGhpcyBlbnN1cmVzIENPUlMgaGVhZGVycyBhcmUgcmV0dXJuZWQgZXZlbiB3aGVuIGF1dGhvcml6ZXIgcmVqZWN0cyByZXF1ZXN0XG4gICAgdGhpcy5hcGkuYWRkR2F0ZXdheVJlc3BvbnNlKCdVbmF1dGhvcml6ZWRSZXNwb25zZScsIHtcbiAgICAgIHR5cGU6IGFwaWdhdGV3YXkuUmVzcG9uc2VUeXBlLlVOQVVUSE9SSVpFRCxcbiAgICAgIHJlc3BvbnNlSGVhZGVyczoge1xuICAgICAgICAnQWNjZXNzLUNvbnRyb2wtQWxsb3ctT3JpZ2luJzogXCInKidcIixcbiAgICAgICAgJ0FjY2Vzcy1Db250cm9sLUFsbG93LUhlYWRlcnMnOiBcIidDb250ZW50LVR5cGUsQXV0aG9yaXphdGlvbixYLVVzZXItSWQnXCIsXG4gICAgICB9LFxuICAgIH0pO1xuXG4gICAgdGhpcy5hcGkuYWRkR2F0ZXdheVJlc3BvbnNlKCdBY2Nlc3NEZW5pZWRSZXNwb25zZScsIHtcbiAgICAgIHR5cGU6IGFwaWdhdGV3YXkuUmVzcG9uc2VUeXBlLkFDQ0VTU19ERU5JRUQsXG4gICAgICByZXNwb25zZUhlYWRlcnM6IHtcbiAgICAgICAgJ0FjY2Vzcy1Db250cm9sLUFsbG93LU9yaWdpbic6IFwiJyonXCIsXG4gICAgICAgICdBY2Nlc3MtQ29udHJvbC1BbGxvdy1IZWFkZXJzJzogXCInQ29udGVudC1UeXBlLEF1dGhvcml6YXRpb24sWC1Vc2VyLUlkJ1wiLFxuICAgICAgfSxcbiAgICB9KTtcblxuICAgIHRoaXMuYXBpLmFkZEdhdGV3YXlSZXNwb25zZSgnRGVmYXVsdDRYWFJlc3BvbnNlJywge1xuICAgICAgdHlwZTogYXBpZ2F0ZXdheS5SZXNwb25zZVR5cGUuREVGQVVMVF80WFgsXG4gICAgICByZXNwb25zZUhlYWRlcnM6IHtcbiAgICAgICAgJ0FjY2Vzcy1Db250cm9sLUFsbG93LU9yaWdpbic6IFwiJyonXCIsXG4gICAgICAgICdBY2Nlc3MtQ29udHJvbC1BbGxvdy1IZWFkZXJzJzogXCInQ29udGVudC1UeXBlLEF1dGhvcml6YXRpb24sWC1Vc2VyLUlkJ1wiLFxuICAgICAgfSxcbiAgICB9KTtcblxuICAgIHRoaXMuYXBpLmFkZEdhdGV3YXlSZXNwb25zZSgnRGVmYXVsdDVYWFJlc3BvbnNlJywge1xuICAgICAgdHlwZTogYXBpZ2F0ZXdheS5SZXNwb25zZVR5cGUuREVGQVVMVF81WFgsXG4gICAgICByZXNwb25zZUhlYWRlcnM6IHtcbiAgICAgICAgJ0FjY2Vzcy1Db250cm9sLUFsbG93LU9yaWdpbic6IFwiJyonXCIsXG4gICAgICAgICdBY2Nlc3MtQ29udHJvbC1BbGxvdy1IZWFkZXJzJzogXCInQ29udGVudC1UeXBlLEF1dGhvcml6YXRpb24sWC1Vc2VyLUlkJ1wiLFxuICAgICAgfSxcbiAgICB9KTtcblxuICAgIC8vIENyZWF0ZSBDb2duaXRvIGF1dGhvcml6ZXIgZm9yIHByb3RlY3RlZCBlbmRwb2ludHNcbiAgICBsZXQgY29nbml0b0F1dGhvcml6ZXI6IGFwaWdhdGV3YXkuQ29nbml0b1VzZXJQb29sc0F1dGhvcml6ZXIgfCB1bmRlZmluZWQ7XG4gICAgaWYgKHByb3BzLnVzZXJQb29sSWQpIHtcbiAgICAgIGNvbnN0IHVzZXJQb29sID0gY29nbml0by5Vc2VyUG9vbC5mcm9tVXNlclBvb2xJZCh0aGlzLCAnSW1wb3J0ZWRVc2VyUG9vbCcsIHByb3BzLnVzZXJQb29sSWQpO1xuICAgICAgY29nbml0b0F1dGhvcml6ZXIgPSBuZXcgYXBpZ2F0ZXdheS5Db2duaXRvVXNlclBvb2xzQXV0aG9yaXplcih0aGlzLCAnQ29nbml0b0F1dGhvcml6ZXInLCB7XG4gICAgICAgIGNvZ25pdG9Vc2VyUG9vbHM6IFt1c2VyUG9vbF0sXG4gICAgICAgIGF1dGhvcml6ZXJOYW1lOiAnU2FuZGJveENvZ25pdG9BdXRob3JpemVyJyxcbiAgICAgICAgaWRlbnRpdHlTb3VyY2U6ICdtZXRob2QucmVxdWVzdC5oZWFkZXIuQXV0aG9yaXphdGlvbicsXG4gICAgICB9KTtcbiAgICB9XG5cbiAgICAvLyBIZWxwZXIgdG8gY3JlYXRlIGF1dGhvcml6ZWQgbWV0aG9kIG9wdGlvbnNcbiAgICBjb25zdCBhdXRob3JpemVkTWV0aG9kT3B0aW9uczogYXBpZ2F0ZXdheS5NZXRob2RPcHRpb25zID0gY29nbml0b0F1dGhvcml6ZXIgPyB7XG4gICAgICBhdXRob3JpemVyOiBjb2duaXRvQXV0aG9yaXplcixcbiAgICAgIGF1dGhvcml6YXRpb25UeXBlOiBhcGlnYXRld2F5LkF1dGhvcml6YXRpb25UeXBlLkNPR05JVE8sXG4gICAgfSA6IHt9O1xuXG4gICAgLy8gQ3JlYXRlIEFQSSByZXNvdXJjZXMgYW5kIG1ldGhvZHNcbiAgICBjb25zdCBzYW5kYm94ZXMgPSB0aGlzLmFwaS5yb290LmFkZFJlc291cmNlKCdzYW5kYm94ZXMnKTtcbiAgICBjb25zdCBzYW5kYm94QnlJZCA9IHNhbmRib3hlcy5hZGRSZXNvdXJjZSgne2lkfScpO1xuICAgIGNvbnN0IGV4dGVuZCA9IHNhbmRib3hCeUlkLmFkZFJlc291cmNlKCdleHRlbmQnKTtcbiAgICBjb25zdCBhZG1pbiA9IHRoaXMuYXBpLnJvb3QuYWRkUmVzb3VyY2UoJ2FkbWluJyk7XG4gICAgY29uc3QgYWRtaW5TYW5kYm94ZXMgPSBhZG1pbi5hZGRSZXNvdXJjZSgnc2FuZGJveGVzJyk7XG5cbiAgICAvLyBQT1NUIC9zYW5kYm94ZXMgLSBDcmVhdGUgbmV3IHNhbmRib3ggKGF1dGhlbnRpY2F0ZWQpXG4gICAgc2FuZGJveGVzLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMucHJvdmlzaW9uTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gR0VUIC9zYW5kYm94ZXMgLSBMaXN0IHVzZXIncyBzYW5kYm94ZXMgKGF1dGhlbnRpY2F0ZWQpXG4gICAgc2FuZGJveGVzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5pbnZlbnRvcnlMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBHRVQgL3NhbmRib3hlcy97aWR9IC0gR2V0IHNhbmRib3ggZGV0YWlscyAoYXV0aGVudGljYXRlZClcbiAgICBzYW5kYm94QnlJZC5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuaW52ZW50b3J5TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gREVMRVRFIC9zYW5kYm94ZXMve2lkfSAtIFJlcXVlc3QgZWFybHkgdGVybWluYXRpb24gKGF1dGhlbnRpY2F0ZWQpXG4gICAgc2FuZGJveEJ5SWQuYWRkTWV0aG9kKCdERUxFVEUnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmNsZWFudXBMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9zYW5kYm94ZXMve2lkfS9leHRlbmQgLSBSZXF1ZXN0IGxlYXNlIGV4dGVuc2lvbiAoYXV0aGVudGljYXRlZClcbiAgICBleHRlbmQuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5leHRlbnNpb25MYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBHRVQgL2FkbWluL3NhbmRib3hlcyAtIExpc3QgYWxsIHNhbmRib3hlcyAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluU2FuZGJveGVzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5pbnZlbnRvcnlMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBSZXF1ZXN0IHdvcmtmbG93IGVuZHBvaW50c1xuICAgIGNvbnN0IHJlcXVlc3RzID0gdGhpcy5hcGkucm9vdC5hZGRSZXNvdXJjZSgncmVxdWVzdHMnKTtcbiAgICBjb25zdCBhZG1pblJlcXVlc3RzID0gYWRtaW4uYWRkUmVzb3VyY2UoJ3JlcXVlc3RzJyk7XG4gICAgY29uc3QgYWRtaW5SZXF1ZXN0QnlJZCA9IGFkbWluUmVxdWVzdHMuYWRkUmVzb3VyY2UoJ3tpZH0nKTtcbiAgICBjb25zdCBhcHByb3ZlUmVxdWVzdCA9IGFkbWluUmVxdWVzdEJ5SWQuYWRkUmVzb3VyY2UoJ2FwcHJvdmUnKTtcbiAgICBjb25zdCByZWplY3RSZXF1ZXN0ID0gYWRtaW5SZXF1ZXN0QnlJZC5hZGRSZXNvdXJjZSgncmVqZWN0Jyk7XG4gICAgY29uc3QgYnVsa0FwcHJvdmUgPSBhZG1pblJlcXVlc3RzLmFkZFJlc291cmNlKCdidWxrLWFwcHJvdmUnKTtcblxuICAgIC8vIFBPU1QgL3JlcXVlc3RzIC0gU3VibWl0IG5ldyBzYW5kYm94IHJlcXVlc3QgKGF1dGhlbnRpY2F0ZWQpXG4gICAgcmVxdWVzdHMuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5yZXF1ZXN0TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gR0VUIC9yZXF1ZXN0cyAtIExpc3QgdXNlcidzIHJlcXVlc3RzIChhdXRoZW50aWNhdGVkKVxuICAgIHJlcXVlc3RzLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5yZXF1ZXN0TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi9yZXF1ZXN0cyAtIExpc3QgcGVuZGluZyByZXF1ZXN0cyAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluUmVxdWVzdHMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnJlcXVlc3RMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi9yZXF1ZXN0cy97aWR9L2FwcHJvdmUgLSBBcHByb3ZlIHJlcXVlc3QgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhcHByb3ZlUmVxdWVzdC5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnJlcXVlc3RMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi9yZXF1ZXN0cy97aWR9L3JlamVjdCAtIFJlamVjdCByZXF1ZXN0IChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgcmVqZWN0UmVxdWVzdC5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnJlcXVlc3RMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi9yZXF1ZXN0cy9idWxrLWFwcHJvdmUgLSBCdWxrIGFwcHJvdmUgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBidWxrQXBwcm92ZS5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnJlcXVlc3RMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBTZXR0aW5ncyBlbmRwb2ludHNcbiAgICBjb25zdCBzZXR0aW5ncyA9IHRoaXMuYXBpLnJvb3QuYWRkUmVzb3VyY2UoJ3NldHRpbmdzJyk7XG4gICAgY29uc3Qgc2V0dGluZ3NEb21haW5zID0gc2V0dGluZ3MuYWRkUmVzb3VyY2UoJ2RvbWFpbnMnKTtcbiAgICBjb25zdCBzZXR0aW5nc0RvbWFpbnNWYWxpZGF0ZSA9IHNldHRpbmdzRG9tYWlucy5hZGRSZXNvdXJjZSgndmFsaWRhdGUnKTtcbiAgICBjb25zdCBhZG1pblNldHRpbmdzID0gYWRtaW4uYWRkUmVzb3VyY2UoJ3NldHRpbmdzJyk7XG4gICAgY29uc3QgYWRtaW5TZXR0aW5nc0RvbWFpbnMgPSBhZG1pblNldHRpbmdzLmFkZFJlc291cmNlKCdkb21haW5zJyk7XG4gICAgY29uc3QgYWRtaW5TZXR0aW5nc0RvbWFpbkJ5SWQgPSBhZG1pblNldHRpbmdzRG9tYWlucy5hZGRSZXNvdXJjZSgne2RvbWFpbn0nKTtcblxuICAgIC8vIEdFVCAvc2V0dGluZ3MvZG9tYWlucyAtIFB1YmxpYyBsaXN0IG9mIGFsbG93ZWQgZG9tYWlucyAobm8gYXV0aCAtIG5lZWRlZCBmb3Igc2lnbnVwKVxuICAgIHNldHRpbmdzRG9tYWlucy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2V0dGluZ3NMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pKTtcblxuICAgIC8vIEdFVCAvc2V0dGluZ3MvZG9tYWlucy92YWxpZGF0ZSAtIFZhbGlkYXRlIGVtYWlsIGRvbWFpbiAobm8gYXV0aCAtIG5lZWRlZCBmb3Igc2lnbnVwKVxuICAgIHNldHRpbmdzRG9tYWluc1ZhbGlkYXRlLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zZXR0aW5nc0xhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSkpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi9zZXR0aW5ncy9kb21haW5zIC0gTGlzdCBkb21haW5zIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5TZXR0aW5nc0RvbWFpbnMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNldHRpbmdzTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vc2V0dGluZ3MvZG9tYWlucyAtIEFkZCBkb21haW4gKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pblNldHRpbmdzRG9tYWlucy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNldHRpbmdzTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gREVMRVRFIC9hZG1pbi9zZXR0aW5ncy9kb21haW5zL3tkb21haW59IC0gUmVtb3ZlIGRvbWFpbiAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluU2V0dGluZ3NEb21haW5CeUlkLmFkZE1ldGhvZCgnREVMRVRFJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zZXR0aW5nc0xhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFVzZXIgbWFuYWdlbWVudCBlbmRwb2ludHNcbiAgICBjb25zdCBhZG1pblVzZXJzID0gYWRtaW4uYWRkUmVzb3VyY2UoJ3VzZXJzJyk7XG4gICAgY29uc3QgYWRtaW5Vc2VyQnlJZCA9IGFkbWluVXNlcnMuYWRkUmVzb3VyY2UoJ3t1c2VybmFtZX0nKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vdXNlcnMgLSBMaXN0IHVzZXJzIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5Vc2Vycy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMudXNlckxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3VzZXJzIC0gQ3JlYXRlIHVzZXIgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pblVzZXJzLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMudXNlckxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIERFTEVURSAvYWRtaW4vdXNlcnMve3VzZXJuYW1lfSAtIERlbGV0ZSB1c2VyIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5Vc2VyQnlJZC5hZGRNZXRob2QoJ0RFTEVURScsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMudXNlckxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3VzZXJzL3t1c2VybmFtZX0vcmVzZXQtcGFzc3dvcmQgLSBSZXNldCB1c2VyIHBhc3N3b3JkIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgY29uc3QgdXNlclJlc2V0UGFzc3dvcmQgPSBhZG1pblVzZXJCeUlkLmFkZFJlc291cmNlKCdyZXNldC1wYXNzd29yZCcpO1xuICAgIHVzZXJSZXNldFBhc3N3b3JkLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMudXNlckxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFNDUCBUZW1wbGF0ZSBlbmRwb2ludHNcbiAgICBjb25zdCBhZG1pblNjcFRlbXBsYXRlcyA9IGFkbWluLmFkZFJlc291cmNlKCdzY3AtdGVtcGxhdGVzJyk7XG4gICAgY29uc3QgYWRtaW5TY3BUZW1wbGF0ZUJ5SWQgPSBhZG1pblNjcFRlbXBsYXRlcy5hZGRSZXNvdXJjZSgne2lkfScpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi9zY3AtdGVtcGxhdGVzIC0gTGlzdCB0ZW1wbGF0ZXMgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pblNjcFRlbXBsYXRlcy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2NwTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vc2NwLXRlbXBsYXRlcyAtIENyZWF0ZSB0ZW1wbGF0ZSAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluU2NwVGVtcGxhdGVzLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2NwTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUFVUIC9hZG1pbi9zY3AtdGVtcGxhdGVzL3tpZH0gLSBVcGRhdGUgdGVtcGxhdGUgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pblNjcFRlbXBsYXRlQnlJZC5hZGRNZXRob2QoJ1BVVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2NwTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gREVMRVRFIC9hZG1pbi9zY3AtdGVtcGxhdGVzL3tpZH0gLSBEZWxldGUgdGVtcGxhdGUgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pblNjcFRlbXBsYXRlQnlJZC5hZGRNZXRob2QoJ0RFTEVURScsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2NwTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gU0NQIEFJIGVuZHBvaW50c1xuICAgIGNvbnN0IHNjcEdlbmVyYXRlID0gYWRtaW5TY3BUZW1wbGF0ZXMuYWRkUmVzb3VyY2UoJ2dlbmVyYXRlJyk7XG4gICAgY29uc3Qgc2NwVmFsaWRhdGUgPSBhZG1pblNjcFRlbXBsYXRlcy5hZGRSZXNvdXJjZSgndmFsaWRhdGUnKTtcbiAgICBjb25zdCBzY3BTaW11bGF0ZSA9IGFkbWluU2NwVGVtcGxhdGVzLmFkZFJlc291cmNlKCdzaW11bGF0ZScpO1xuICAgIGNvbnN0IHNjcEV4YW1wbGVzID0gYWRtaW5TY3BUZW1wbGF0ZXMuYWRkUmVzb3VyY2UoJ2V4YW1wbGVzJyk7XG4gICAgY29uc3Qgc2NwU2VydmljZXMgPSBhZG1pblNjcFRlbXBsYXRlcy5hZGRSZXNvdXJjZSgnc2VydmljZXMnKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL3NjcC10ZW1wbGF0ZXMvZ2VuZXJhdGUgLSBBSSBnZW5lcmF0ZSBTQ1AgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBzY3BHZW5lcmF0ZS5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnNjcEFpTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vc2NwLXRlbXBsYXRlcy92YWxpZGF0ZSAtIFZhbGlkYXRlIFNDUCAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIHNjcFZhbGlkYXRlLmFkZE1ldGhvZCgnUE9TVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2NwQWlMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi9zY3AtdGVtcGxhdGVzL3NpbXVsYXRlIC0gU2ltdWxhdGUgU0NQIGFnYWluc3QgdGVzdCBhY3Rpb25zIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgc2NwU2ltdWxhdGUuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5zY3BBaUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vc2NwLXRlbXBsYXRlcy9leGFtcGxlcyAtIEdldCBleGFtcGxlIHByb21wdHMgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBzY3BFeGFtcGxlcy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2NwQWlMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBHRVQgL2FkbWluL3NjcC10ZW1wbGF0ZXMvc2VydmljZXMgLSBHZXQgQVdTIHNlcnZpY2VzIGxpc3QgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBzY3BTZXJ2aWNlcy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuc2NwQWlMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBDb3Vyc2UgbWFuYWdlbWVudCBlbmRwb2ludHNcbiAgICBjb25zdCBhZG1pbkNvdXJzZXMgPSBhZG1pbi5hZGRSZXNvdXJjZSgnY291cnNlcycpO1xuICAgIGNvbnN0IGFkbWluQ291cnNlQnlJZCA9IGFkbWluQ291cnNlcy5hZGRSZXNvdXJjZSgne2lkfScpO1xuICAgIGNvbnN0IGNvdXJzZUdlbmVyYXRlID0gYWRtaW5Db3Vyc2VzLmFkZFJlc291cmNlKCdnZW5lcmF0ZScpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi9jb3Vyc2VzIC0gTGlzdCBhbGwgY291cnNlcyAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluQ291cnNlcy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuY291cnNlTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUE9TVCAvYWRtaW4vY291cnNlcyAtIENyZWF0ZSBjb3Vyc2UgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pbkNvdXJzZXMuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5jb3Vyc2VMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9hZG1pbi9jb3Vyc2VzL2dlbmVyYXRlIC0gQUkgZ2VuZXJhdGUgY291cnNlIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgY291cnNlR2VuZXJhdGUuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5jb3Vyc2VMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBHRVQgL2FkbWluL2NvdXJzZXMve2lkfSAtIEdldCBjb3Vyc2UgZGV0YWlscyAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluQ291cnNlQnlJZC5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuY291cnNlTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gUFVUIC9hZG1pbi9jb3Vyc2VzL3tpZH0gLSBVcGRhdGUgY291cnNlIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5Db3Vyc2VCeUlkLmFkZE1ldGhvZCgnUFVUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5jb3Vyc2VMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBERUxFVEUgL2FkbWluL2NvdXJzZXMve2lkfSAtIERlbGV0ZSBjb3Vyc2UgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBhZG1pbkNvdXJzZUJ5SWQuYWRkTWV0aG9kKCdERUxFVEUnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmNvdXJzZUxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIExhYiBtYW5hZ2VtZW50IGVuZHBvaW50c1xuICAgIGNvbnN0IGxhYnMgPSB0aGlzLmFwaS5yb290LmFkZFJlc291cmNlKCdsYWJzJyk7XG4gICAgY29uc3QgbGFiQnlJZCA9IGxhYnMuYWRkUmVzb3VyY2UoJ3tpZH0nKTtcbiAgICBjb25zdCBsYWJTdGFydCA9IGxhYkJ5SWQuYWRkUmVzb3VyY2UoJ3N0YXJ0Jyk7XG4gICAgY29uc3QgbGFiU3RvcCA9IGxhYkJ5SWQuYWRkUmVzb3VyY2UoJ3N0b3AnKTtcbiAgICBjb25zdCBsYWJXaGl0ZWxpc3QgPSBsYWJCeUlkLmFkZFJlc291cmNlKCd3aGl0ZWxpc3QnKTtcbiAgICBjb25zdCBsYWJWZXJpZnkgPSBsYWJCeUlkLmFkZFJlc291cmNlKCd2ZXJpZnknKTtcbiAgICBjb25zdCBsYWJQcm9ncmVzcyA9IGxhYkJ5SWQuYWRkUmVzb3VyY2UoJ3Byb2dyZXNzJyk7XG5cbiAgICAvLyBHRVQgL2xhYnMgLSBMaXN0IHVzZXIncyBsYWJzIChhdXRoZW50aWNhdGVkKVxuICAgIGxhYnMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmxhYkxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBPU1QgL2xhYnMgLSBDcmVhdGUgbGFiIGluIHNhbmRib3ggKGF1dGhlbnRpY2F0ZWQpXG4gICAgbGFicy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmxhYkxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIEdFVCAvbGFicy97aWR9IC0gR2V0IGxhYiBkZXRhaWxzIChhdXRoZW50aWNhdGVkKVxuICAgIGxhYkJ5SWQuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmxhYkxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIERFTEVURSAvbGFicy97aWR9IC0gVGVybWluYXRlIGxhYiAoYXV0aGVudGljYXRlZClcbiAgICBsYWJCeUlkLmFkZE1ldGhvZCgnREVMRVRFJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5sYWJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9sYWJzL3tpZH0vc3RhcnQgLSBTdGFydCBsYWIgaW5zdGFuY2UgKGF1dGhlbnRpY2F0ZWQpXG4gICAgbGFiU3RhcnQuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5sYWJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9sYWJzL3tpZH0vc3RvcCAtIFN0b3AgbGFiIGluc3RhbmNlIChhdXRoZW50aWNhdGVkKVxuICAgIGxhYlN0b3AuYWRkTWV0aG9kKCdQT1NUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5sYWJMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBQT1NUIC9sYWJzL3tpZH0vd2hpdGVsaXN0IC0gV2hpdGVsaXN0IElQIGZvciBTU0ggYWNjZXNzIChhdXRoZW50aWNhdGVkKVxuICAgIGxhYldoaXRlbGlzdC5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmxhYkxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBPU1QgL2xhYnMve2lkfS92ZXJpZnkgLSBHcmFkZSBhbiBleGVyY2lzZSBvbiB0aGUgbGFiIGluc3RhbmNlIChhdXRoZW50aWNhdGVkKVxuICAgIGxhYlZlcmlmeS5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmxhYkxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIEdFVCAvbGFicy97aWR9L3Byb2dyZXNzIC0gR2V0IHRoZSB1c2VyJ3MgY29tcGxldGlvbiBwcm9ncmVzcyBmb3IgdGhpcyBsYWIgKGF1dGhlbnRpY2F0ZWQpXG4gICAgbGFiUHJvZ3Jlc3MuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmxhYkxhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vcHJvZ3Jlc3MgLSBDb21wbGV0aW9uIHJlcG9ydCBhY3Jvc3MgYWxsIHVzZXJzL2NvdXJzZXMgKGFkbWluIC0gYXV0aGVudGljYXRlZClcbiAgICBjb25zdCBhZG1pblByb2dyZXNzID0gYWRtaW4uYWRkUmVzb3VyY2UoJ3Byb2dyZXNzJyk7XG4gICAgYWRtaW5Qcm9ncmVzcy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMubGFiTGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gQ291cnNlIEFzc2lnbm1lbnQgZW5kcG9pbnRzXG4gICAgY29uc3QgYXNzaWdubWVudHMgPSB0aGlzLmFwaS5yb290LmFkZFJlc291cmNlKCdhc3NpZ25tZW50cycpO1xuICAgIGNvbnN0IGFzc2lnbm1lbnRCeUlkID0gYXNzaWdubWVudHMuYWRkUmVzb3VyY2UoJ3tpZH0nKTtcbiAgICBjb25zdCBhc3NpZ25tZW50UHJvZ3Jlc3MgPSBhc3NpZ25tZW50QnlJZC5hZGRSZXNvdXJjZSgncHJvZ3Jlc3MnKTtcbiAgICBjb25zdCBhZG1pbkFzc2lnbm1lbnRzID0gYWRtaW4uYWRkUmVzb3VyY2UoJ2Fzc2lnbm1lbnRzJyk7XG4gICAgY29uc3QgYWRtaW5Bc3NpZ25tZW50QnlJZCA9IGFkbWluQXNzaWdubWVudHMuYWRkUmVzb3VyY2UoJ3tpZH0nKTtcblxuICAgIC8vIEdFVCAvYXNzaWdubWVudHMgLSBHZXQgdXNlcidzIGFzc2lnbmVkIGNvdXJzZXMgKGF1dGhlbnRpY2F0ZWQpXG4gICAgYXNzaWdubWVudHMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmFzc2lnbm1lbnRMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBHRVQgL2Fzc2lnbm1lbnRzL3tpZH0gLSBHZXQgc3BlY2lmaWMgYXNzaWdubWVudCAoYXV0aGVudGljYXRlZClcbiAgICBhc3NpZ25tZW50QnlJZC5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuYXNzaWdubWVudExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBVVCAvYXNzaWdubWVudHMve2lkfS9wcm9ncmVzcyAtIFVwZGF0ZSBjb3Vyc2UgcHJvZ3Jlc3MgKGF1dGhlbnRpY2F0ZWQpXG4gICAgYXNzaWdubWVudFByb2dyZXNzLmFkZE1ldGhvZCgnUFVUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy5hc3NpZ25tZW50TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gR0VUIC9hZG1pbi9hc3NpZ25tZW50cyAtIExpc3QgYWxsIGFzc2lnbm1lbnRzIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5Bc3NpZ25tZW50cy5hZGRNZXRob2QoJ0dFVCcsIG5ldyBhcGlnYXRld2F5LkxhbWJkYUludGVncmF0aW9uKHRoaXMuYXNzaWdubWVudExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIFBPU1QgL2FkbWluL2Fzc2lnbm1lbnRzIC0gQXNzaWduIGNvdXJzZSB0byB1c2VyKHMpIChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5Bc3NpZ25tZW50cy5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmFzc2lnbm1lbnRMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBERUxFVEUgL2FkbWluL2Fzc2lnbm1lbnRzL3tpZH0gLSBSZW1vdmUgYXNzaWdubWVudCAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluQXNzaWdubWVudEJ5SWQuYWRkTWV0aG9kKCdERUxFVEUnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmFzc2lnbm1lbnRMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBVc2FnZSBSZXBvcnQgZW5kcG9pbnRzXG4gICAgY29uc3QgdXNhZ2UgPSB0aGlzLmFwaS5yb290LmFkZFJlc291cmNlKCd1c2FnZScpO1xuICAgIGNvbnN0IGFkbWluVXNhZ2UgPSBhZG1pbi5hZGRSZXNvdXJjZSgndXNhZ2UnKTtcblxuICAgIC8vIEdFVCAvdXNhZ2UgLSBHZXQgdXNlcidzIHVzYWdlIChhdXRoZW50aWNhdGVkKVxuICAgIHVzYWdlLmFkZE1ldGhvZCgnR0VUJywgbmV3IGFwaWdhdGV3YXkuTGFtYmRhSW50ZWdyYXRpb24odGhpcy51c2FnZVJlcG9ydExhbWJkYSwge1xuICAgICAgcHJveHk6IHRydWUsXG4gICAgfSksIGF1dGhvcml6ZWRNZXRob2RPcHRpb25zKTtcblxuICAgIC8vIEdFVCAvYWRtaW4vdXNhZ2UgLSBHZXQgYWxsIHVzZXJzJyB1c2FnZSAoYWRtaW4gLSBhdXRoZW50aWNhdGVkKVxuICAgIGFkbWluVXNhZ2UuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLnVzYWdlUmVwb3J0TGFtYmRhLCB7XG4gICAgICBwcm94eTogdHJ1ZSxcbiAgICB9KSwgYXV0aG9yaXplZE1ldGhvZE9wdGlvbnMpO1xuXG4gICAgLy8gTG9naW4gVHJhY2tpbmcgZW5kcG9pbnRzXG4gICAgY29uc3QgbG9naW5FdmVudCA9IHRoaXMuYXBpLnJvb3QuYWRkUmVzb3VyY2UoJ2xvZ2luLWV2ZW50Jyk7XG4gICAgY29uc3QgYWRtaW5Mb2dpbnMgPSBhZG1pbi5hZGRSZXNvdXJjZSgnbG9naW5zJyk7XG5cbiAgICAvLyBQT1NUIC9sb2dpbi1ldmVudCAtIFJlY29yZCBhIGxvZ2luIChhdXRoZW50aWNhdGVkIC0gcHJldmVudHMgZmFrZSBsb2dpbiBpbmplY3Rpb24pXG4gICAgbG9naW5FdmVudC5hZGRNZXRob2QoJ1BPU1QnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmxvZ2luVHJhY2tpbmdMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBHRVQgL2FkbWluL2xvZ2lucyAtIEdldCBsb2dpbiBoaXN0b3J5IChhZG1pbiAtIGF1dGhlbnRpY2F0ZWQpXG4gICAgYWRtaW5Mb2dpbnMuYWRkTWV0aG9kKCdHRVQnLCBuZXcgYXBpZ2F0ZXdheS5MYW1iZGFJbnRlZ3JhdGlvbih0aGlzLmxvZ2luVHJhY2tpbmdMYW1iZGEsIHtcbiAgICAgIHByb3h5OiB0cnVlLFxuICAgIH0pLCBhdXRob3JpemVkTWV0aG9kT3B0aW9ucyk7XG5cbiAgICAvLyBPdXRwdXQgdGhlIEFQSSBVUkxcbiAgICBuZXcgY2RrLkNmbk91dHB1dCh0aGlzLCAnQXBpVXJsJywge1xuICAgICAgdmFsdWU6IHRoaXMuYXBpLnVybCxcbiAgICAgIGRlc2NyaXB0aW9uOiAnSW5ub3ZhdGlvbiBTYW5kYm94IEFQSSBVUkwnLFxuICAgIH0pO1xuICB9XG59XG4iXX0=