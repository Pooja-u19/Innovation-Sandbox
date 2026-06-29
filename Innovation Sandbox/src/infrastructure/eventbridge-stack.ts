/**
 * CDK Stack for EventBridge rules
 * 
 * Requirements: 4.1, 2.2
 */

import * as cdk from 'aws-cdk-lib';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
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
export class SandboxEventBridgeStack extends cdk.Stack {
  public readonly leaseExpirationRule: events.Rule;
  public readonly budgetAlertRule: events.Rule;
  public readonly labStatusSyncRule?: events.Rule;

  constructor(scope: Construct, id: string, props: EventBridgeStackProps) {
    super(scope, id, props);

    // Create scheduled rule for lease expiration check (daily at 2 AM UTC)
    // Requirements: 4.1
    this.leaseExpirationRule = new events.Rule(this, 'LeaseExpirationRule', {
      ruleName: 'sandbox-lease-expiration-check',
      description: 'Daily check for expired sandbox leases',
      schedule: events.Schedule.cron({
        minute: '0',
        hour: '2',
        day: '*',
        month: '*',
        year: '*',
      }),
      enabled: true,
    });

    // Add cleanup Lambda as target
    this.leaseExpirationRule.addTarget(
      new targets.LambdaFunction(props.cleanupLambda, {
        retryAttempts: 2,
      })
    );

    // Create rule for budget alert processing
    // Requirements: 2.2
    // This rule triggers on custom budget alert events
    this.budgetAlertRule = new events.Rule(this, 'BudgetAlertRule', {
      ruleName: 'sandbox-budget-alert-processing',
      description: 'Process budget alerts for sandbox accounts',
      eventPattern: {
        source: ['aws.budgets'],
        detailType: ['Budget Threshold Breached'],
      },
      enabled: true,
    });


    // Add budget alert Lambda as target for EventBridge rule
    this.budgetAlertRule.addTarget(
      new targets.LambdaFunction(props.budgetAlertLambda, {
        retryAttempts: 2,
      })
    );

    // If a budget alert SNS topic is provided, subscribe the Lambda to it
    // This handles budget alerts sent via SNS from AWS Budgets
    if (props.budgetAlertTopic) {
      props.budgetAlertTopic.addSubscription(
        new subscriptions.LambdaSubscription(props.budgetAlertLambda)
      );
    }

    // Create scheduled rule for lab status sync (every 1 minute - minimum for EventBridge)
    // This keeps DynamoDB in sync with actual EC2 instance state
    if (props.labStatusSyncLambda) {
      this.labStatusSyncRule = new events.Rule(this, 'LabStatusSyncRule', {
        ruleName: 'sandbox-lab-status-sync',
        description: 'Sync lab EC2 instance status to DynamoDB every minute',
        schedule: events.Schedule.rate(cdk.Duration.minutes(1)),
        enabled: true,
      });

      this.labStatusSyncRule.addTarget(
        new targets.LambdaFunction(props.labStatusSyncLambda, {
          retryAttempts: 1,
        })
      );
    }

    // Output rule ARNs
    new cdk.CfnOutput(this, 'LeaseExpirationRuleArn', {
      value: this.leaseExpirationRule.ruleArn,
      description: 'ARN of the lease expiration check rule',
    });

    new cdk.CfnOutput(this, 'BudgetAlertRuleArn', {
      value: this.budgetAlertRule.ruleArn,
      description: 'ARN of the budget alert processing rule',
    });

    if (this.labStatusSyncRule) {
      new cdk.CfnOutput(this, 'LabStatusSyncRuleArn', {
        value: this.labStatusSyncRule.ruleArn,
        description: 'ARN of the lab status sync rule',
      });
    }
  }
}
