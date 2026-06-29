/**
 * CDK Stack for EventBridge rules
 *
 * Requirements: 4.1, 2.2
 */
import * as cdk from 'aws-cdk-lib';
import * as events from 'aws-cdk-lib/aws-events';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as sns from 'aws-cdk-lib/aws-sns';
import { Construct } from 'constructs';
export interface EventBridgeStackProps extends cdk.StackProps {
    cleanupLambda: lambda.IFunction;
    budgetAlertLambda: lambda.IFunction;
    budgetAlertTopic?: sns.ITopic;
    labStatusSyncLambda?: lambda.IFunction;
}
/**
 * CDK Stack that creates EventBridge rules for scheduled operations
 * and budget alert processing.
 */
export declare class SandboxEventBridgeStack extends cdk.Stack {
    readonly leaseExpirationRule: events.Rule;
    readonly budgetAlertRule: events.Rule;
    readonly labStatusSyncRule?: events.Rule;
    constructor(scope: Construct, id: string, props: EventBridgeStackProps);
}
