"use strict";
/**
 * CDK Stack for EventBridge rules
 *
 * Requirements: 4.1, 2.2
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
exports.SandboxEventBridgeStack = void 0;
const cdk = __importStar(require("aws-cdk-lib"));
const events = __importStar(require("aws-cdk-lib/aws-events"));
const targets = __importStar(require("aws-cdk-lib/aws-events-targets"));
const subscriptions = __importStar(require("aws-cdk-lib/aws-sns-subscriptions"));
/**
 * CDK Stack that creates EventBridge rules for scheduled operations
 * and budget alert processing.
 */
class SandboxEventBridgeStack extends cdk.Stack {
    leaseExpirationRule;
    budgetAlertRule;
    labStatusSyncRule;
    constructor(scope, id, props) {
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
        this.leaseExpirationRule.addTarget(new targets.LambdaFunction(props.cleanupLambda, {
            retryAttempts: 2,
        }));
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
        this.budgetAlertRule.addTarget(new targets.LambdaFunction(props.budgetAlertLambda, {
            retryAttempts: 2,
        }));
        // If a budget alert SNS topic is provided, subscribe the Lambda to it
        // This handles budget alerts sent via SNS from AWS Budgets
        if (props.budgetAlertTopic) {
            props.budgetAlertTopic.addSubscription(new subscriptions.LambdaSubscription(props.budgetAlertLambda));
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
            this.labStatusSyncRule.addTarget(new targets.LambdaFunction(props.labStatusSyncLambda, {
                retryAttempts: 1,
            }));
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
exports.SandboxEventBridgeStack = SandboxEventBridgeStack;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiZXZlbnRicmlkZ2Utc3RhY2suanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi9zcmMvaW5mcmFzdHJ1Y3R1cmUvZXZlbnRicmlkZ2Utc3RhY2sudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7O0dBSUc7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUVILGlEQUFtQztBQUNuQywrREFBaUQ7QUFDakQsd0VBQTBEO0FBRzFELGlGQUFtRTtBQVVuRTs7O0dBR0c7QUFDSCxNQUFhLHVCQUF3QixTQUFRLEdBQUcsQ0FBQyxLQUFLO0lBQ3BDLG1CQUFtQixDQUFjO0lBQ2pDLGVBQWUsQ0FBYztJQUM3QixpQkFBaUIsQ0FBZTtJQUVoRCxZQUFZLEtBQWdCLEVBQUUsRUFBVSxFQUFFLEtBQTRCO1FBQ3BFLEtBQUssQ0FBQyxLQUFLLEVBQUUsRUFBRSxFQUFFLEtBQUssQ0FBQyxDQUFDO1FBRXhCLHVFQUF1RTtRQUN2RSxvQkFBb0I7UUFDcEIsSUFBSSxDQUFDLG1CQUFtQixHQUFHLElBQUksTUFBTSxDQUFDLElBQUksQ0FBQyxJQUFJLEVBQUUscUJBQXFCLEVBQUU7WUFDdEUsUUFBUSxFQUFFLGdDQUFnQztZQUMxQyxXQUFXLEVBQUUsd0NBQXdDO1lBQ3JELFFBQVEsRUFBRSxNQUFNLENBQUMsUUFBUSxDQUFDLElBQUksQ0FBQztnQkFDN0IsTUFBTSxFQUFFLEdBQUc7Z0JBQ1gsSUFBSSxFQUFFLEdBQUc7Z0JBQ1QsR0FBRyxFQUFFLEdBQUc7Z0JBQ1IsS0FBSyxFQUFFLEdBQUc7Z0JBQ1YsSUFBSSxFQUFFLEdBQUc7YUFDVixDQUFDO1lBQ0YsT0FBTyxFQUFFLElBQUk7U0FDZCxDQUFDLENBQUM7UUFFSCwrQkFBK0I7UUFDL0IsSUFBSSxDQUFDLG1CQUFtQixDQUFDLFNBQVMsQ0FDaEMsSUFBSSxPQUFPLENBQUMsY0FBYyxDQUFDLEtBQUssQ0FBQyxhQUFhLEVBQUU7WUFDOUMsYUFBYSxFQUFFLENBQUM7U0FDakIsQ0FBQyxDQUNILENBQUM7UUFFRiwwQ0FBMEM7UUFDMUMsb0JBQW9CO1FBQ3BCLG1EQUFtRDtRQUNuRCxJQUFJLENBQUMsZUFBZSxHQUFHLElBQUksTUFBTSxDQUFDLElBQUksQ0FBQyxJQUFJLEVBQUUsaUJBQWlCLEVBQUU7WUFDOUQsUUFBUSxFQUFFLGlDQUFpQztZQUMzQyxXQUFXLEVBQUUsNENBQTRDO1lBQ3pELFlBQVksRUFBRTtnQkFDWixNQUFNLEVBQUUsQ0FBQyxhQUFhLENBQUM7Z0JBQ3ZCLFVBQVUsRUFBRSxDQUFDLDJCQUEyQixDQUFDO2FBQzFDO1lBQ0QsT0FBTyxFQUFFLElBQUk7U0FDZCxDQUFDLENBQUM7UUFHSCx5REFBeUQ7UUFDekQsSUFBSSxDQUFDLGVBQWUsQ0FBQyxTQUFTLENBQzVCLElBQUksT0FBTyxDQUFDLGNBQWMsQ0FBQyxLQUFLLENBQUMsaUJBQWlCLEVBQUU7WUFDbEQsYUFBYSxFQUFFLENBQUM7U0FDakIsQ0FBQyxDQUNILENBQUM7UUFFRixzRUFBc0U7UUFDdEUsMkRBQTJEO1FBQzNELElBQUksS0FBSyxDQUFDLGdCQUFnQixFQUFFLENBQUM7WUFDM0IsS0FBSyxDQUFDLGdCQUFnQixDQUFDLGVBQWUsQ0FDcEMsSUFBSSxhQUFhLENBQUMsa0JBQWtCLENBQUMsS0FBSyxDQUFDLGlCQUFpQixDQUFDLENBQzlELENBQUM7UUFDSixDQUFDO1FBRUQsdUZBQXVGO1FBQ3ZGLDZEQUE2RDtRQUM3RCxJQUFJLEtBQUssQ0FBQyxtQkFBbUIsRUFBRSxDQUFDO1lBQzlCLElBQUksQ0FBQyxpQkFBaUIsR0FBRyxJQUFJLE1BQU0sQ0FBQyxJQUFJLENBQUMsSUFBSSxFQUFFLG1CQUFtQixFQUFFO2dCQUNsRSxRQUFRLEVBQUUseUJBQXlCO2dCQUNuQyxXQUFXLEVBQUUsdURBQXVEO2dCQUNwRSxRQUFRLEVBQUUsTUFBTSxDQUFDLFFBQVEsQ0FBQyxJQUFJLENBQUMsR0FBRyxDQUFDLFFBQVEsQ0FBQyxPQUFPLENBQUMsQ0FBQyxDQUFDLENBQUM7Z0JBQ3ZELE9BQU8sRUFBRSxJQUFJO2FBQ2QsQ0FBQyxDQUFDO1lBRUgsSUFBSSxDQUFDLGlCQUFpQixDQUFDLFNBQVMsQ0FDOUIsSUFBSSxPQUFPLENBQUMsY0FBYyxDQUFDLEtBQUssQ0FBQyxtQkFBbUIsRUFBRTtnQkFDcEQsYUFBYSxFQUFFLENBQUM7YUFDakIsQ0FBQyxDQUNILENBQUM7UUFDSixDQUFDO1FBRUQsbUJBQW1CO1FBQ25CLElBQUksR0FBRyxDQUFDLFNBQVMsQ0FBQyxJQUFJLEVBQUUsd0JBQXdCLEVBQUU7WUFDaEQsS0FBSyxFQUFFLElBQUksQ0FBQyxtQkFBbUIsQ0FBQyxPQUFPO1lBQ3ZDLFdBQVcsRUFBRSx3Q0FBd0M7U0FDdEQsQ0FBQyxDQUFDO1FBRUgsSUFBSSxHQUFHLENBQUMsU0FBUyxDQUFDLElBQUksRUFBRSxvQkFBb0IsRUFBRTtZQUM1QyxLQUFLLEVBQUUsSUFBSSxDQUFDLGVBQWUsQ0FBQyxPQUFPO1lBQ25DLFdBQVcsRUFBRSx5Q0FBeUM7U0FDdkQsQ0FBQyxDQUFDO1FBRUgsSUFBSSxJQUFJLENBQUMsaUJBQWlCLEVBQUUsQ0FBQztZQUMzQixJQUFJLEdBQUcsQ0FBQyxTQUFTLENBQUMsSUFBSSxFQUFFLHNCQUFzQixFQUFFO2dCQUM5QyxLQUFLLEVBQUUsSUFBSSxDQUFDLGlCQUFpQixDQUFDLE9BQU87Z0JBQ3JDLFdBQVcsRUFBRSxpQ0FBaUM7YUFDL0MsQ0FBQyxDQUFDO1FBQ0wsQ0FBQztJQUNILENBQUM7Q0FDRjtBQTlGRCwwREE4RkMiLCJzb3VyY2VzQ29udGVudCI6WyIvKipcbiAqIENESyBTdGFjayBmb3IgRXZlbnRCcmlkZ2UgcnVsZXNcbiAqIFxuICogUmVxdWlyZW1lbnRzOiA0LjEsIDIuMlxuICovXG5cbmltcG9ydCAqIGFzIGNkayBmcm9tICdhd3MtY2RrLWxpYic7XG5pbXBvcnQgKiBhcyBldmVudHMgZnJvbSAnYXdzLWNkay1saWIvYXdzLWV2ZW50cyc7XG5pbXBvcnQgKiBhcyB0YXJnZXRzIGZyb20gJ2F3cy1jZGstbGliL2F3cy1ldmVudHMtdGFyZ2V0cyc7XG5pbXBvcnQgKiBhcyBsYW1iZGEgZnJvbSAnYXdzLWNkay1saWIvYXdzLWxhbWJkYSc7XG5pbXBvcnQgKiBhcyBzbnMgZnJvbSAnYXdzLWNkay1saWIvYXdzLXNucyc7XG5pbXBvcnQgKiBhcyBzdWJzY3JpcHRpb25zIGZyb20gJ2F3cy1jZGstbGliL2F3cy1zbnMtc3Vic2NyaXB0aW9ucyc7XG5pbXBvcnQgeyBDb25zdHJ1Y3QgfSBmcm9tICdjb25zdHJ1Y3RzJztcblxuZXhwb3J0IGludGVyZmFjZSBFdmVudEJyaWRnZVN0YWNrUHJvcHMgZXh0ZW5kcyBjZGsuU3RhY2tQcm9wcyB7XG4gIGNsZWFudXBMYW1iZGE6IGxhbWJkYS5JRnVuY3Rpb247XG4gIGJ1ZGdldEFsZXJ0TGFtYmRhOiBsYW1iZGEuSUZ1bmN0aW9uO1xuICBidWRnZXRBbGVydFRvcGljPzogc25zLklUb3BpYztcbiAgbGFiU3RhdHVzU3luY0xhbWJkYT86IGxhbWJkYS5JRnVuY3Rpb247XG59XG5cbi8qKlxuICogQ0RLIFN0YWNrIHRoYXQgY3JlYXRlcyBFdmVudEJyaWRnZSBydWxlcyBmb3Igc2NoZWR1bGVkIG9wZXJhdGlvbnNcbiAqIGFuZCBidWRnZXQgYWxlcnQgcHJvY2Vzc2luZy5cbiAqL1xuZXhwb3J0IGNsYXNzIFNhbmRib3hFdmVudEJyaWRnZVN0YWNrIGV4dGVuZHMgY2RrLlN0YWNrIHtcbiAgcHVibGljIHJlYWRvbmx5IGxlYXNlRXhwaXJhdGlvblJ1bGU6IGV2ZW50cy5SdWxlO1xuICBwdWJsaWMgcmVhZG9ubHkgYnVkZ2V0QWxlcnRSdWxlOiBldmVudHMuUnVsZTtcbiAgcHVibGljIHJlYWRvbmx5IGxhYlN0YXR1c1N5bmNSdWxlPzogZXZlbnRzLlJ1bGU7XG5cbiAgY29uc3RydWN0b3Ioc2NvcGU6IENvbnN0cnVjdCwgaWQ6IHN0cmluZywgcHJvcHM6IEV2ZW50QnJpZGdlU3RhY2tQcm9wcykge1xuICAgIHN1cGVyKHNjb3BlLCBpZCwgcHJvcHMpO1xuXG4gICAgLy8gQ3JlYXRlIHNjaGVkdWxlZCBydWxlIGZvciBsZWFzZSBleHBpcmF0aW9uIGNoZWNrIChkYWlseSBhdCAyIEFNIFVUQylcbiAgICAvLyBSZXF1aXJlbWVudHM6IDQuMVxuICAgIHRoaXMubGVhc2VFeHBpcmF0aW9uUnVsZSA9IG5ldyBldmVudHMuUnVsZSh0aGlzLCAnTGVhc2VFeHBpcmF0aW9uUnVsZScsIHtcbiAgICAgIHJ1bGVOYW1lOiAnc2FuZGJveC1sZWFzZS1leHBpcmF0aW9uLWNoZWNrJyxcbiAgICAgIGRlc2NyaXB0aW9uOiAnRGFpbHkgY2hlY2sgZm9yIGV4cGlyZWQgc2FuZGJveCBsZWFzZXMnLFxuICAgICAgc2NoZWR1bGU6IGV2ZW50cy5TY2hlZHVsZS5jcm9uKHtcbiAgICAgICAgbWludXRlOiAnMCcsXG4gICAgICAgIGhvdXI6ICcyJyxcbiAgICAgICAgZGF5OiAnKicsXG4gICAgICAgIG1vbnRoOiAnKicsXG4gICAgICAgIHllYXI6ICcqJyxcbiAgICAgIH0pLFxuICAgICAgZW5hYmxlZDogdHJ1ZSxcbiAgICB9KTtcblxuICAgIC8vIEFkZCBjbGVhbnVwIExhbWJkYSBhcyB0YXJnZXRcbiAgICB0aGlzLmxlYXNlRXhwaXJhdGlvblJ1bGUuYWRkVGFyZ2V0KFxuICAgICAgbmV3IHRhcmdldHMuTGFtYmRhRnVuY3Rpb24ocHJvcHMuY2xlYW51cExhbWJkYSwge1xuICAgICAgICByZXRyeUF0dGVtcHRzOiAyLFxuICAgICAgfSlcbiAgICApO1xuXG4gICAgLy8gQ3JlYXRlIHJ1bGUgZm9yIGJ1ZGdldCBhbGVydCBwcm9jZXNzaW5nXG4gICAgLy8gUmVxdWlyZW1lbnRzOiAyLjJcbiAgICAvLyBUaGlzIHJ1bGUgdHJpZ2dlcnMgb24gY3VzdG9tIGJ1ZGdldCBhbGVydCBldmVudHNcbiAgICB0aGlzLmJ1ZGdldEFsZXJ0UnVsZSA9IG5ldyBldmVudHMuUnVsZSh0aGlzLCAnQnVkZ2V0QWxlcnRSdWxlJywge1xuICAgICAgcnVsZU5hbWU6ICdzYW5kYm94LWJ1ZGdldC1hbGVydC1wcm9jZXNzaW5nJyxcbiAgICAgIGRlc2NyaXB0aW9uOiAnUHJvY2VzcyBidWRnZXQgYWxlcnRzIGZvciBzYW5kYm94IGFjY291bnRzJyxcbiAgICAgIGV2ZW50UGF0dGVybjoge1xuICAgICAgICBzb3VyY2U6IFsnYXdzLmJ1ZGdldHMnXSxcbiAgICAgICAgZGV0YWlsVHlwZTogWydCdWRnZXQgVGhyZXNob2xkIEJyZWFjaGVkJ10sXG4gICAgICB9LFxuICAgICAgZW5hYmxlZDogdHJ1ZSxcbiAgICB9KTtcblxuXG4gICAgLy8gQWRkIGJ1ZGdldCBhbGVydCBMYW1iZGEgYXMgdGFyZ2V0IGZvciBFdmVudEJyaWRnZSBydWxlXG4gICAgdGhpcy5idWRnZXRBbGVydFJ1bGUuYWRkVGFyZ2V0KFxuICAgICAgbmV3IHRhcmdldHMuTGFtYmRhRnVuY3Rpb24ocHJvcHMuYnVkZ2V0QWxlcnRMYW1iZGEsIHtcbiAgICAgICAgcmV0cnlBdHRlbXB0czogMixcbiAgICAgIH0pXG4gICAgKTtcblxuICAgIC8vIElmIGEgYnVkZ2V0IGFsZXJ0IFNOUyB0b3BpYyBpcyBwcm92aWRlZCwgc3Vic2NyaWJlIHRoZSBMYW1iZGEgdG8gaXRcbiAgICAvLyBUaGlzIGhhbmRsZXMgYnVkZ2V0IGFsZXJ0cyBzZW50IHZpYSBTTlMgZnJvbSBBV1MgQnVkZ2V0c1xuICAgIGlmIChwcm9wcy5idWRnZXRBbGVydFRvcGljKSB7XG4gICAgICBwcm9wcy5idWRnZXRBbGVydFRvcGljLmFkZFN1YnNjcmlwdGlvbihcbiAgICAgICAgbmV3IHN1YnNjcmlwdGlvbnMuTGFtYmRhU3Vic2NyaXB0aW9uKHByb3BzLmJ1ZGdldEFsZXJ0TGFtYmRhKVxuICAgICAgKTtcbiAgICB9XG5cbiAgICAvLyBDcmVhdGUgc2NoZWR1bGVkIHJ1bGUgZm9yIGxhYiBzdGF0dXMgc3luYyAoZXZlcnkgMSBtaW51dGUgLSBtaW5pbXVtIGZvciBFdmVudEJyaWRnZSlcbiAgICAvLyBUaGlzIGtlZXBzIER5bmFtb0RCIGluIHN5bmMgd2l0aCBhY3R1YWwgRUMyIGluc3RhbmNlIHN0YXRlXG4gICAgaWYgKHByb3BzLmxhYlN0YXR1c1N5bmNMYW1iZGEpIHtcbiAgICAgIHRoaXMubGFiU3RhdHVzU3luY1J1bGUgPSBuZXcgZXZlbnRzLlJ1bGUodGhpcywgJ0xhYlN0YXR1c1N5bmNSdWxlJywge1xuICAgICAgICBydWxlTmFtZTogJ3NhbmRib3gtbGFiLXN0YXR1cy1zeW5jJyxcbiAgICAgICAgZGVzY3JpcHRpb246ICdTeW5jIGxhYiBFQzIgaW5zdGFuY2Ugc3RhdHVzIHRvIER5bmFtb0RCIGV2ZXJ5IG1pbnV0ZScsXG4gICAgICAgIHNjaGVkdWxlOiBldmVudHMuU2NoZWR1bGUucmF0ZShjZGsuRHVyYXRpb24ubWludXRlcygxKSksXG4gICAgICAgIGVuYWJsZWQ6IHRydWUsXG4gICAgICB9KTtcblxuICAgICAgdGhpcy5sYWJTdGF0dXNTeW5jUnVsZS5hZGRUYXJnZXQoXG4gICAgICAgIG5ldyB0YXJnZXRzLkxhbWJkYUZ1bmN0aW9uKHByb3BzLmxhYlN0YXR1c1N5bmNMYW1iZGEsIHtcbiAgICAgICAgICByZXRyeUF0dGVtcHRzOiAxLFxuICAgICAgICB9KVxuICAgICAgKTtcbiAgICB9XG5cbiAgICAvLyBPdXRwdXQgcnVsZSBBUk5zXG4gICAgbmV3IGNkay5DZm5PdXRwdXQodGhpcywgJ0xlYXNlRXhwaXJhdGlvblJ1bGVBcm4nLCB7XG4gICAgICB2YWx1ZTogdGhpcy5sZWFzZUV4cGlyYXRpb25SdWxlLnJ1bGVBcm4sXG4gICAgICBkZXNjcmlwdGlvbjogJ0FSTiBvZiB0aGUgbGVhc2UgZXhwaXJhdGlvbiBjaGVjayBydWxlJyxcbiAgICB9KTtcblxuICAgIG5ldyBjZGsuQ2ZuT3V0cHV0KHRoaXMsICdCdWRnZXRBbGVydFJ1bGVBcm4nLCB7XG4gICAgICB2YWx1ZTogdGhpcy5idWRnZXRBbGVydFJ1bGUucnVsZUFybixcbiAgICAgIGRlc2NyaXB0aW9uOiAnQVJOIG9mIHRoZSBidWRnZXQgYWxlcnQgcHJvY2Vzc2luZyBydWxlJyxcbiAgICB9KTtcblxuICAgIGlmICh0aGlzLmxhYlN0YXR1c1N5bmNSdWxlKSB7XG4gICAgICBuZXcgY2RrLkNmbk91dHB1dCh0aGlzLCAnTGFiU3RhdHVzU3luY1J1bGVBcm4nLCB7XG4gICAgICAgIHZhbHVlOiB0aGlzLmxhYlN0YXR1c1N5bmNSdWxlLnJ1bGVBcm4sXG4gICAgICAgIGRlc2NyaXB0aW9uOiAnQVJOIG9mIHRoZSBsYWIgc3RhdHVzIHN5bmMgcnVsZScsXG4gICAgICB9KTtcbiAgICB9XG4gIH1cbn1cbiJdfQ==