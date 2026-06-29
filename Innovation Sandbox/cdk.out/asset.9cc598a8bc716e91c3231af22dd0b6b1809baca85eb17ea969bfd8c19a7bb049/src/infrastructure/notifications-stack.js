"use strict";
/**
 * CDK Stack for SNS topics and notifications
 *
 * Requirements: 1.5, 2.2, 4.4, 4.5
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
exports.SandboxNotificationsStack = void 0;
const cdk = __importStar(require("aws-cdk-lib"));
const sns = __importStar(require("aws-cdk-lib/aws-sns"));
const kms = __importStar(require("aws-cdk-lib/aws-kms"));
const iam = __importStar(require("aws-cdk-lib/aws-iam"));
/**
 * CDK Stack that creates SNS topics for user and admin notifications.
 *
 * Topics:
 * - User Notifications: Provisioning complete, budget warnings, lease reminders, cleanup summaries
 * - Admin Alerts: System errors, budget exceeded, cleanup failures
 * - Budget Alerts: Receives alerts from AWS Budgets service
 */
class SandboxNotificationsStack extends cdk.Stack {
    userNotificationTopic;
    adminAlertTopic;
    budgetAlertTopic;
    constructor(scope, id, props) {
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
exports.SandboxNotificationsStack = SandboxNotificationsStack;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibm90aWZpY2F0aW9ucy1zdGFjay5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uL3NyYy9pbmZyYXN0cnVjdHVyZS9ub3RpZmljYXRpb25zLXN0YWNrLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7QUFBQTs7OztHQUlHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFFSCxpREFBbUM7QUFDbkMseURBQTJDO0FBQzNDLHlEQUEyQztBQUMzQyx5REFBMkM7QUFVM0M7Ozs7Ozs7R0FPRztBQUNILE1BQWEseUJBQTBCLFNBQVEsR0FBRyxDQUFDLEtBQUs7SUFDdEMscUJBQXFCLENBQVk7SUFDakMsZUFBZSxDQUFZO0lBQzNCLGdCQUFnQixDQUFZO0lBRTVDLFlBQVksS0FBZ0IsRUFBRSxFQUFVLEVBQUUsS0FBK0I7UUFDdkUsS0FBSyxDQUFDLEtBQUssRUFBRSxFQUFFLEVBQUUsS0FBSyxDQUFDLENBQUM7UUFFeEIsb0RBQW9EO1FBQ3BELE1BQU0sTUFBTSxHQUFHLEtBQUssRUFBRSxhQUFhLElBQUksSUFBSSxHQUFHLENBQUMsR0FBRyxDQUFDLElBQUksRUFBRSxrQkFBa0IsRUFBRTtZQUMzRSxXQUFXLEVBQUUsMkNBQTJDO1lBQ3hELGlCQUFpQixFQUFFLElBQUk7WUFDdkIsYUFBYSxFQUFFLEdBQUcsQ0FBQyxhQUFhLENBQUMsTUFBTTtTQUN4QyxDQUFDLENBQUM7UUFFSCwwQkFBMEI7UUFDMUIsOEJBQThCO1FBQzlCLHVGQUF1RjtRQUN2RixJQUFJLENBQUMscUJBQXFCLEdBQUcsSUFBSSxHQUFHLENBQUMsS0FBSyxDQUFDLElBQUksRUFBRSx1QkFBdUIsRUFBRTtZQUN4RSxTQUFTLEVBQUUsNEJBQTRCO1lBQ3ZDLFdBQVcsRUFBRSx1Q0FBdUM7WUFDcEQsU0FBUyxFQUFFLE1BQU07U0FDbEIsQ0FBQyxDQUFDO1FBR0gsb0JBQW9CO1FBQ3BCLHVEQUF1RDtRQUN2RCw4RUFBOEU7UUFDOUUsSUFBSSxDQUFDLGVBQWUsR0FBRyxJQUFJLEdBQUcsQ0FBQyxLQUFLLENBQUMsSUFBSSxFQUFFLGlCQUFpQixFQUFFO1lBQzVELFNBQVMsRUFBRSxzQkFBc0I7WUFDakMsV0FBVyxFQUFFLGlDQUFpQztZQUM5QyxTQUFTLEVBQUUsTUFBTTtTQUNsQixDQUFDLENBQUM7UUFFSCxxQkFBcUI7UUFDckIsb0JBQW9CO1FBQ3BCLDJDQUEyQztRQUMzQyxJQUFJLENBQUMsZ0JBQWdCLEdBQUcsSUFBSSxHQUFHLENBQUMsS0FBSyxDQUFDLElBQUksRUFBRSxrQkFBa0IsRUFBRTtZQUM5RCxTQUFTLEVBQUUsdUJBQXVCO1lBQ2xDLFdBQVcsRUFBRSxrQ0FBa0M7WUFDL0MsU0FBUyxFQUFFLE1BQU07U0FDbEIsQ0FBQyxDQUFDO1FBRUgsNkRBQTZEO1FBQzdELElBQUksQ0FBQyxnQkFBZ0IsQ0FBQyxtQkFBbUIsQ0FBQyxJQUFJLEdBQUcsQ0FBQyxlQUFlLENBQUM7WUFDaEUsTUFBTSxFQUFFLEdBQUcsQ0FBQyxNQUFNLENBQUMsS0FBSztZQUN4QixVQUFVLEVBQUUsQ0FBQyxJQUFJLEdBQUcsQ0FBQyxnQkFBZ0IsQ0FBQyx1QkFBdUIsQ0FBQyxDQUFDO1lBQy9ELE9BQU8sRUFBRSxDQUFDLGFBQWEsQ0FBQztZQUN4QixTQUFTLEVBQUUsQ0FBQyxJQUFJLENBQUMsZ0JBQWdCLENBQUMsUUFBUSxDQUFDO1NBQzVDLENBQUMsQ0FBQyxDQUFDO1FBRUosb0JBQW9CO1FBQ3BCLElBQUksR0FBRyxDQUFDLFNBQVMsQ0FBQyxJQUFJLEVBQUUsMEJBQTBCLEVBQUU7WUFDbEQsS0FBSyxFQUFFLElBQUksQ0FBQyxxQkFBcUIsQ0FBQyxRQUFRO1lBQzFDLFdBQVcsRUFBRSx3Q0FBd0M7WUFDckQsVUFBVSxFQUFFLGlDQUFpQztTQUM5QyxDQUFDLENBQUM7UUFFSCxJQUFJLEdBQUcsQ0FBQyxTQUFTLENBQUMsSUFBSSxFQUFFLG9CQUFvQixFQUFFO1lBQzVDLEtBQUssRUFBRSxJQUFJLENBQUMsZUFBZSxDQUFDLFFBQVE7WUFDcEMsV0FBVyxFQUFFLGtDQUFrQztZQUMvQyxVQUFVLEVBQUUsMkJBQTJCO1NBQ3hDLENBQUMsQ0FBQztRQUVILElBQUksR0FBRyxDQUFDLFNBQVMsQ0FBQyxJQUFJLEVBQUUscUJBQXFCLEVBQUU7WUFDN0MsS0FBSyxFQUFFLElBQUksQ0FBQyxnQkFBZ0IsQ0FBQyxRQUFRO1lBQ3JDLFdBQVcsRUFBRSxtQ0FBbUM7WUFDaEQsVUFBVSxFQUFFLDRCQUE0QjtTQUN6QyxDQUFDLENBQUM7SUFDTCxDQUFDO0NBQ0Y7QUF0RUQsOERBc0VDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBDREsgU3RhY2sgZm9yIFNOUyB0b3BpY3MgYW5kIG5vdGlmaWNhdGlvbnNcbiAqIFxuICogUmVxdWlyZW1lbnRzOiAxLjUsIDIuMiwgNC40LCA0LjVcbiAqL1xuXG5pbXBvcnQgKiBhcyBjZGsgZnJvbSAnYXdzLWNkay1saWInO1xuaW1wb3J0ICogYXMgc25zIGZyb20gJ2F3cy1jZGstbGliL2F3cy1zbnMnO1xuaW1wb3J0ICogYXMga21zIGZyb20gJ2F3cy1jZGstbGliL2F3cy1rbXMnO1xuaW1wb3J0ICogYXMgaWFtIGZyb20gJ2F3cy1jZGstbGliL2F3cy1pYW0nO1xuaW1wb3J0IHsgQ29uc3RydWN0IH0gZnJvbSAnY29uc3RydWN0cyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgTm90aWZpY2F0aW9uc1N0YWNrUHJvcHMgZXh0ZW5kcyBjZGsuU3RhY2tQcm9wcyB7XG4gIC8qKlxuICAgKiBPcHRpb25hbCBLTVMga2V5IGZvciBlbmNyeXB0aW5nIFNOUyB0b3BpY3NcbiAgICovXG4gIGVuY3J5cHRpb25LZXk/OiBrbXMuSUtleTtcbn1cblxuLyoqXG4gKiBDREsgU3RhY2sgdGhhdCBjcmVhdGVzIFNOUyB0b3BpY3MgZm9yIHVzZXIgYW5kIGFkbWluIG5vdGlmaWNhdGlvbnMuXG4gKiBcbiAqIFRvcGljczpcbiAqIC0gVXNlciBOb3RpZmljYXRpb25zOiBQcm92aXNpb25pbmcgY29tcGxldGUsIGJ1ZGdldCB3YXJuaW5ncywgbGVhc2UgcmVtaW5kZXJzLCBjbGVhbnVwIHN1bW1hcmllc1xuICogLSBBZG1pbiBBbGVydHM6IFN5c3RlbSBlcnJvcnMsIGJ1ZGdldCBleGNlZWRlZCwgY2xlYW51cCBmYWlsdXJlc1xuICogLSBCdWRnZXQgQWxlcnRzOiBSZWNlaXZlcyBhbGVydHMgZnJvbSBBV1MgQnVkZ2V0cyBzZXJ2aWNlXG4gKi9cbmV4cG9ydCBjbGFzcyBTYW5kYm94Tm90aWZpY2F0aW9uc1N0YWNrIGV4dGVuZHMgY2RrLlN0YWNrIHtcbiAgcHVibGljIHJlYWRvbmx5IHVzZXJOb3RpZmljYXRpb25Ub3BpYzogc25zLlRvcGljO1xuICBwdWJsaWMgcmVhZG9ubHkgYWRtaW5BbGVydFRvcGljOiBzbnMuVG9waWM7XG4gIHB1YmxpYyByZWFkb25seSBidWRnZXRBbGVydFRvcGljOiBzbnMuVG9waWM7XG5cbiAgY29uc3RydWN0b3Ioc2NvcGU6IENvbnN0cnVjdCwgaWQ6IHN0cmluZywgcHJvcHM/OiBOb3RpZmljYXRpb25zU3RhY2tQcm9wcykge1xuICAgIHN1cGVyKHNjb3BlLCBpZCwgcHJvcHMpO1xuXG4gICAgLy8gQ3JlYXRlIEtNUyBrZXkgZm9yIFNOUyBlbmNyeXB0aW9uIGlmIG5vdCBwcm92aWRlZFxuICAgIGNvbnN0IHNuc0tleSA9IHByb3BzPy5lbmNyeXB0aW9uS2V5ID8/IG5ldyBrbXMuS2V5KHRoaXMsICdTbnNFbmNyeXB0aW9uS2V5Jywge1xuICAgICAgZGVzY3JpcHRpb246ICdLTVMga2V5IGZvciBJbm5vdmF0aW9uIFNhbmRib3ggU05TIHRvcGljcycsXG4gICAgICBlbmFibGVLZXlSb3RhdGlvbjogdHJ1ZSxcbiAgICAgIHJlbW92YWxQb2xpY3k6IGNkay5SZW1vdmFsUG9saWN5LlJFVEFJTixcbiAgICB9KTtcblxuICAgIC8vIFVzZXIgTm90aWZpY2F0aW9uIFRvcGljXG4gICAgLy8gUmVxdWlyZW1lbnRzOiAxLjUsIDQuNCwgNC41XG4gICAgLy8gVXNlZCBmb3I6IHByb3Zpc2lvbmluZyBjb21wbGV0ZSwgYnVkZ2V0IHdhcm5pbmdzLCBsZWFzZSByZW1pbmRlcnMsIGNsZWFudXAgc3VtbWFyaWVzXG4gICAgdGhpcy51c2VyTm90aWZpY2F0aW9uVG9waWMgPSBuZXcgc25zLlRvcGljKHRoaXMsICdVc2VyTm90aWZpY2F0aW9uVG9waWMnLCB7XG4gICAgICB0b3BpY05hbWU6ICdzYW5kYm94LXVzZXItbm90aWZpY2F0aW9ucycsXG4gICAgICBkaXNwbGF5TmFtZTogJ0lubm92YXRpb24gU2FuZGJveCBVc2VyIE5vdGlmaWNhdGlvbnMnLFxuICAgICAgbWFzdGVyS2V5OiBzbnNLZXksXG4gICAgfSk7XG5cblxuICAgIC8vIEFkbWluIEFsZXJ0IFRvcGljXG4gICAgLy8gUmVxdWlyZW1lbnRzOiAyLjIgKGJ1ZGdldCBleGNlZWRlZCBhbGVydHMgdG8gYWRtaW5zKVxuICAgIC8vIFVzZWQgZm9yOiBzeXN0ZW0gZXJyb3JzLCBidWRnZXQgZXhjZWVkZWQsIGNsZWFudXAgZmFpbHVyZXMsIHNlY3VyaXR5IGFsZXJ0c1xuICAgIHRoaXMuYWRtaW5BbGVydFRvcGljID0gbmV3IHNucy5Ub3BpYyh0aGlzLCAnQWRtaW5BbGVydFRvcGljJywge1xuICAgICAgdG9waWNOYW1lOiAnc2FuZGJveC1hZG1pbi1hbGVydHMnLFxuICAgICAgZGlzcGxheU5hbWU6ICdJbm5vdmF0aW9uIFNhbmRib3ggQWRtaW4gQWxlcnRzJyxcbiAgICAgIG1hc3RlcktleTogc25zS2V5LFxuICAgIH0pO1xuXG4gICAgLy8gQnVkZ2V0IEFsZXJ0IFRvcGljXG4gICAgLy8gUmVxdWlyZW1lbnRzOiAyLjJcbiAgICAvLyBSZWNlaXZlcyBhbGVydHMgZnJvbSBBV1MgQnVkZ2V0cyBzZXJ2aWNlXG4gICAgdGhpcy5idWRnZXRBbGVydFRvcGljID0gbmV3IHNucy5Ub3BpYyh0aGlzLCAnQnVkZ2V0QWxlcnRUb3BpYycsIHtcbiAgICAgIHRvcGljTmFtZTogJ3NhbmRib3gtYnVkZ2V0LWFsZXJ0cycsXG4gICAgICBkaXNwbGF5TmFtZTogJ0lubm92YXRpb24gU2FuZGJveCBCdWRnZXQgQWxlcnRzJyxcbiAgICAgIG1hc3RlcktleTogc25zS2V5LFxuICAgIH0pO1xuXG4gICAgLy8gQWxsb3cgQVdTIEJ1ZGdldHMgc2VydmljZSB0byBwdWJsaXNoIHRvIGJ1ZGdldCBhbGVydCB0b3BpY1xuICAgIHRoaXMuYnVkZ2V0QWxlcnRUb3BpYy5hZGRUb1Jlc291cmNlUG9saWN5KG5ldyBpYW0uUG9saWN5U3RhdGVtZW50KHtcbiAgICAgIGVmZmVjdDogaWFtLkVmZmVjdC5BTExPVyxcbiAgICAgIHByaW5jaXBhbHM6IFtuZXcgaWFtLlNlcnZpY2VQcmluY2lwYWwoJ2J1ZGdldHMuYW1hem9uYXdzLmNvbScpXSxcbiAgICAgIGFjdGlvbnM6IFsnc25zOlB1Ymxpc2gnXSxcbiAgICAgIHJlc291cmNlczogW3RoaXMuYnVkZ2V0QWxlcnRUb3BpYy50b3BpY0Fybl0sXG4gICAgfSkpO1xuXG4gICAgLy8gT3V0cHV0IHRvcGljIEFSTnNcbiAgICBuZXcgY2RrLkNmbk91dHB1dCh0aGlzLCAnVXNlck5vdGlmaWNhdGlvblRvcGljQXJuJywge1xuICAgICAgdmFsdWU6IHRoaXMudXNlck5vdGlmaWNhdGlvblRvcGljLnRvcGljQXJuLFxuICAgICAgZGVzY3JpcHRpb246ICdBUk4gb2YgdGhlIHVzZXIgbm90aWZpY2F0aW9uIFNOUyB0b3BpYycsXG4gICAgICBleHBvcnROYW1lOiAnU2FuZGJveFVzZXJOb3RpZmljYXRpb25Ub3BpY0FybicsXG4gICAgfSk7XG5cbiAgICBuZXcgY2RrLkNmbk91dHB1dCh0aGlzLCAnQWRtaW5BbGVydFRvcGljQXJuJywge1xuICAgICAgdmFsdWU6IHRoaXMuYWRtaW5BbGVydFRvcGljLnRvcGljQXJuLFxuICAgICAgZGVzY3JpcHRpb246ICdBUk4gb2YgdGhlIGFkbWluIGFsZXJ0IFNOUyB0b3BpYycsXG4gICAgICBleHBvcnROYW1lOiAnU2FuZGJveEFkbWluQWxlcnRUb3BpY0FybicsXG4gICAgfSk7XG5cbiAgICBuZXcgY2RrLkNmbk91dHB1dCh0aGlzLCAnQnVkZ2V0QWxlcnRUb3BpY0FybicsIHtcbiAgICAgIHZhbHVlOiB0aGlzLmJ1ZGdldEFsZXJ0VG9waWMudG9waWNBcm4sXG4gICAgICBkZXNjcmlwdGlvbjogJ0FSTiBvZiB0aGUgYnVkZ2V0IGFsZXJ0IFNOUyB0b3BpYycsXG4gICAgICBleHBvcnROYW1lOiAnU2FuZGJveEJ1ZGdldEFsZXJ0VG9waWNBcm4nLFxuICAgIH0pO1xuICB9XG59XG4iXX0=