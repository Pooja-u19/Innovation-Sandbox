/**
 * CDK Stack for SNS topics and notifications
 *
 * Requirements: 1.5, 2.2, 4.4, 4.5
 */
import * as cdk from 'aws-cdk-lib';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as kms from 'aws-cdk-lib/aws-kms';
import { Construct } from 'constructs';
export interface NotificationsStackProps extends cdk.StackProps {
    /**
     * Optional KMS key for encrypting SNS topics
     */
    encryptionKey?: kms.IKey;
}
/**
 * CDK Stack that creates SNS topics for user and admin notifications.
 *
 * Topics:
 * - User Notifications: Provisioning complete, budget warnings, lease reminders, cleanup summaries
 * - Admin Alerts: System errors, budget exceeded, cleanup failures
 * - Budget Alerts: Receives alerts from AWS Budgets service
 */
export declare class SandboxNotificationsStack extends cdk.Stack {
    readonly userNotificationTopic: sns.Topic;
    readonly adminAlertTopic: sns.Topic;
    readonly budgetAlertTopic: sns.Topic;
    constructor(scope: Construct, id: string, props?: NotificationsStackProps);
}
