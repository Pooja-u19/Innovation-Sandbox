/**
 * CDK Stack for SNS topics and notifications
 * 
 * Requirements: 1.5, 2.2, 4.4, 4.5
 */

import * as cdk from 'aws-cdk-lib';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as iam from 'aws-cdk-lib/aws-iam';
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
export class SandboxNotificationsStack extends cdk.Stack {
  public readonly userNotificationTopic: sns.Topic;
  public readonly adminAlertTopic: sns.Topic;
  public readonly budgetAlertTopic: sns.Topic;

  constructor(scope: Construct, id: string, props?: NotificationsStackProps) {
    super(scope, id, props);

    // Create KMS key for SNS encryption if not provided
    const snsKey = props?.encryptionKey ?? new kms.Key(this, 'SnsEncryptionKey', {
      description: 'KMS key for Innovation Sandbox SNS topics',
      enableKeyRotation: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // User Notification Topic
    // Requirements: 1.5, 4.4, 4.5
    // Used for: provisioning complete, budget warnings, lease reminders, cleanup summaries
    this.userNotificationTopic = new sns.Topic(this, 'UserNotificationTopic', {
      topicName: 'sandbox-user-notifications',
      displayName: 'Innovation Sandbox User Notifications',
      masterKey: snsKey,
    });


    // Admin Alert Topic
    // Requirements: 2.2 (budget exceeded alerts to admins)
    // Used for: system errors, budget exceeded, cleanup failures, security alerts
    this.adminAlertTopic = new sns.Topic(this, 'AdminAlertTopic', {
      topicName: 'sandbox-admin-alerts',
      displayName: 'Innovation Sandbox Admin Alerts',
      masterKey: snsKey,
    });

    // Budget Alert Topic
    // Requirements: 2.2
    // Receives alerts from AWS Budgets service
    this.budgetAlertTopic = new sns.Topic(this, 'BudgetAlertTopic', {
      topicName: 'sandbox-budget-alerts',
      displayName: 'Innovation Sandbox Budget Alerts',
      masterKey: snsKey,
    });

    // Allow AWS Budgets service to publish to budget alert topic
    this.budgetAlertTopic.addToResourcePolicy(new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      principals: [new iam.ServicePrincipal('budgets.amazonaws.com')],
      actions: ['sns:Publish'],
      resources: [this.budgetAlertTopic.topicArn],
    }));

    // Output topic ARNs
    new cdk.CfnOutput(this, 'UserNotificationTopicArn', {
      value: this.userNotificationTopic.topicArn,
      description: 'ARN of the user notification SNS topic',
      exportName: 'SandboxUserNotificationTopicArn',
    });

    new cdk.CfnOutput(this, 'AdminAlertTopicArn', {
      value: this.adminAlertTopic.topicArn,
      description: 'ARN of the admin alert SNS topic',
      exportName: 'SandboxAdminAlertTopicArn',
    });

    new cdk.CfnOutput(this, 'BudgetAlertTopicArn', {
      value: this.budgetAlertTopic.topicArn,
      description: 'ARN of the budget alert SNS topic',
      exportName: 'SandboxBudgetAlertTopicArn',
    });
  }
}
