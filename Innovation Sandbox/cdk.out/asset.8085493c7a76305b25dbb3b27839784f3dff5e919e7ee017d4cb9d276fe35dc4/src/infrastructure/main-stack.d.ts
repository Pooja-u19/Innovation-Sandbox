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
export declare class InnovationSandboxMainStack extends cdk.Stack {
    readonly dynamoDBStack: SandboxDynamoDBStack;
    readonly notificationsStack: SandboxNotificationsStack;
    readonly apiStack: SandboxApiStack;
    readonly eventBridgeStack: SandboxEventBridgeStack;
    readonly organizationsStack?: SandboxOrganizationsStack;
    readonly frontendStack: SandboxFrontendStack;
    readonly cognitoStack: SandboxCognitoStack;
    readonly sandboxRolesStack: SandboxRolesStack;
    constructor(scope: Construct, id: string, props?: MainStackProps);
}
/**
 * CDK App entry point
 */
export declare function createApp(): cdk.App;
