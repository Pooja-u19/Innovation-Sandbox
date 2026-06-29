/**
 * Main CDK Stack that orchestrates all Innovation Sandbox infrastructure
 * 
 * This stack creates and wires together all the component stacks:
 * - DynamoDB for state management
 * - SNS for notifications
 * - API Gateway and Lambda for API operations
 * - EventBridge for scheduled operations
 * - Organizations for account management
 */

import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { SandboxDynamoDBStack } from './dynamodb-stack';
import { SandboxNotificationsStack } from './notifications-stack';
import { SandboxApiStack } from './api-stack';
import { SandboxEventBridgeStack } from './eventbridge-stack';
import { SandboxOrganizationsStack } from './organizations-stack';
import { SandboxFrontendStack } from './frontend-stack';
import { SandboxCognitoStack } from './cognito-stack';
import { SandboxRolesStack } from './sandbox-roles-stack';

export interface MainStackProps extends cdk.StackProps {
  /**
   * The root ID of the AWS Organization (required for Organizations stack)
   * Set to empty string to skip Organizations stack creation
   */
  organizationRootId?: string;
}

/**
 * Main stack that creates all Innovation Sandbox infrastructure
 */
export class InnovationSandboxMainStack extends cdk.Stack {
  public readonly dynamoDBStack: SandboxDynamoDBStack;
  public readonly notificationsStack: SandboxNotificationsStack;
  public readonly apiStack: SandboxApiStack;
  public readonly eventBridgeStack: SandboxEventBridgeStack;
  public readonly organizationsStack?: SandboxOrganizationsStack;
  public readonly frontendStack: SandboxFrontendStack;
  public readonly cognitoStack: SandboxCognitoStack;
  public readonly sandboxRolesStack: SandboxRolesStack;

  constructor(scope: Construct, id: string, props?: MainStackProps) {
    super(scope, id, props);

    // Create DynamoDB stack for state management
    this.dynamoDBStack = new SandboxDynamoDBStack(this, 'DynamoDB');

    // Create SNS notifications stack
    this.notificationsStack = new SandboxNotificationsStack(this, 'Notifications');


    // Create Sandbox Roles stack for IAM role management (before API)
    this.sandboxRolesStack = new SandboxRolesStack(this, 'SandboxRoles', {
      sandboxTable: this.dynamoDBStack.sandboxTable,
    });

    // Create Cognito stack early (needed for user management in API)
    // Use placeholder URLs initially, will be updated after frontend
    this.cognitoStack = new SandboxCognitoStack(this, 'Cognito', {
      callbackUrls: ['http://localhost:5173'],
      logoutUrls: ['http://localhost:5173'],
    });

    // Create API Gateway and Lambda stack
    this.apiStack = new SandboxApiStack(this, 'Api', {
      sandboxTable: this.dynamoDBStack.sandboxTable,
      requestsTable: this.dynamoDBStack.requestsTable,
      settingsTable: this.dynamoDBStack.settingsTable,
      userNotificationTopic: this.notificationsStack.userNotificationTopic,
      adminNotificationTopic: this.notificationsStack.adminAlertTopic,
      roleCreatorLambda: this.sandboxRolesStack.sandboxRoleCreator,
      userPoolId: this.cognitoStack.userPool.userPoolId,
    });

    // Create EventBridge stack for scheduled operations
    this.eventBridgeStack = new SandboxEventBridgeStack(this, 'EventBridge', {
      cleanupLambda: this.apiStack.cleanupLambda,
      budgetAlertLambda: this.apiStack.budgetAlertLambda,
      budgetAlertTopic: this.notificationsStack.budgetAlertTopic,
      labStatusSyncLambda: this.apiStack.labStatusSyncLambda,
    });

    // Create Organizations stack if root ID is provided
    if (props?.organizationRootId) {
      this.organizationsStack = new SandboxOrganizationsStack(this, 'Organizations', {
        organizationRootId: props.organizationRootId,
      });
    }

    // Create Frontend stack
    this.frontendStack = new SandboxFrontendStack(this, 'Frontend', {
      apiUrl: this.apiStack.api.url,
    });

    // Add stack dependencies
    this.sandboxRolesStack.addDependency(this.dynamoDBStack);
    this.cognitoStack.addDependency(this.dynamoDBStack);
    this.apiStack.addDependency(this.dynamoDBStack);
    this.apiStack.addDependency(this.notificationsStack);
    this.apiStack.addDependency(this.sandboxRolesStack);
    this.apiStack.addDependency(this.cognitoStack);
    this.eventBridgeStack.addDependency(this.apiStack);
    this.frontendStack.addDependency(this.apiStack);
  }
}

/**
 * CDK App entry point
 */
export function createApp(): cdk.App {
  const app = new cdk.App();

  // Get organization root ID from context or environment
  const orgRootId = app.node.tryGetContext('organizationRootId') 
    || process.env.ORGANIZATION_ROOT_ID 
    || '';

  new InnovationSandboxMainStack(app, 'InnovationSandbox', {
    env: {
      account: process.env.CDK_DEFAULT_ACCOUNT,
      region: process.env.CDK_DEFAULT_REGION || 'us-east-1',
    },
    organizationRootId: orgRootId,
  });

  return app;
}
