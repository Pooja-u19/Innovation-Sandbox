/**
 * CDK Stack for API Gateway and Lambda integration
 * 
 * Requirements: 1.1, 5.1, 6.1
 */

import * as cdk from 'aws-cdk-lib';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import { Construct } from 'constructs';

export interface ApiStackProps extends cdk.StackProps {
  sandboxTable: dynamodb.ITable;
  requestsTable: dynamodb.ITable;
  settingsTable: dynamodb.ITable;
  userNotificationTopic?: sns.ITopic;
  adminNotificationTopic?: sns.ITopic;
  roleCreatorLambda?: lambda.IFunction;
  userPoolId?: string;
  userPoolArn?: string;
}

/**
 * CDK Stack that creates API Gateway REST API and Lambda functions
 * for the Innovation Sandbox system.
 */
export class SandboxApiStack extends cdk.Stack {
  public readonly api: apigateway.RestApi;
  public readonly provisionLambda: lambda.Function;
  public readonly inventoryLambda: lambda.Function;
  public readonly extensionLambda: lambda.Function;
  public readonly budgetAlertLambda: lambda.Function;
  public readonly cleanupLambda: lambda.Function;
  public readonly requestLambda: lambda.Function;
  public readonly settingsLambda: lambda.Function;
  public readonly userLambda: lambda.Function;
  public readonly scpLambda: lambda.Function;
  public readonly scpAiLambda: lambda.Function;
  public readonly courseLambda: lambda.Function;
  public readonly coursesTable: dynamodb.Table;
  public readonly labLambda: lambda.Function;
  public readonly labsTable: dynamodb.Table;
  public readonly labProgressTable: dynamodb.Table;
  public readonly labInstanceProfile: iam.CfnInstanceProfile;
  public readonly labStatusSyncLambda: lambda.Function;
  public readonly assignmentLambda: lambda.Function;
  public readonly assignmentsTable: dynamodb.Table;
  public readonly usageReportLambda: lambda.Function;
  public readonly loginTrackingLambda: lambda.Function;
  public readonly loginsTable: dynamodb.Table;

  constructor(scope: Construct, id: string, props: ApiStackProps) {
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
    let cognitoAuthorizer: apigateway.CognitoUserPoolsAuthorizer | undefined;
    if (props.userPoolId) {
      const userPool = cognito.UserPool.fromUserPoolId(this, 'ImportedUserPool', props.userPoolId);
      cognitoAuthorizer = new apigateway.CognitoUserPoolsAuthorizer(this, 'CognitoAuthorizer', {
        cognitoUserPools: [userPool],
        authorizerName: 'SandboxCognitoAuthorizer',
        identitySource: 'method.request.header.Authorization',
      });
    }

    // Helper to create authorized method options
    const authorizedMethodOptions: apigateway.MethodOptions = cognitoAuthorizer ? {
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
