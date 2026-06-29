"use strict";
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
exports.InnovationSandboxMainStack = void 0;
exports.createApp = createApp;
const cdk = __importStar(require("aws-cdk-lib"));
const dynamodb_stack_1 = require("./dynamodb-stack");
const notifications_stack_1 = require("./notifications-stack");
const api_stack_1 = require("./api-stack");
const eventbridge_stack_1 = require("./eventbridge-stack");
const organizations_stack_1 = require("./organizations-stack");
const frontend_stack_1 = require("./frontend-stack");
const cognito_stack_1 = require("./cognito-stack");
const sandbox_roles_stack_1 = require("./sandbox-roles-stack");
/**
 * Main stack that creates all Innovation Sandbox infrastructure
 */
class InnovationSandboxMainStack extends cdk.Stack {
    dynamoDBStack;
    notificationsStack;
    apiStack;
    eventBridgeStack;
    organizationsStack;
    frontendStack;
    cognitoStack;
    sandboxRolesStack;
    constructor(scope, id, props) {
        super(scope, id, props);
        // Create DynamoDB stack for state management
        this.dynamoDBStack = new dynamodb_stack_1.SandboxDynamoDBStack(this, 'DynamoDB');
        // Create SNS notifications stack
        this.notificationsStack = new notifications_stack_1.SandboxNotificationsStack(this, 'Notifications');
        // Create Sandbox Roles stack for IAM role management (before API)
        this.sandboxRolesStack = new sandbox_roles_stack_1.SandboxRolesStack(this, 'SandboxRoles', {
            sandboxTable: this.dynamoDBStack.sandboxTable,
        });
        // Create Cognito stack early (needed for user management in API)
        // Use placeholder URLs initially, will be updated after frontend
        this.cognitoStack = new cognito_stack_1.SandboxCognitoStack(this, 'Cognito', {
            callbackUrls: ['http://localhost:5173'],
            logoutUrls: ['http://localhost:5173'],
        });
        // Create API Gateway and Lambda stack
        this.apiStack = new api_stack_1.SandboxApiStack(this, 'Api', {
            sandboxTable: this.dynamoDBStack.sandboxTable,
            requestsTable: this.dynamoDBStack.requestsTable,
            settingsTable: this.dynamoDBStack.settingsTable,
            userNotificationTopic: this.notificationsStack.userNotificationTopic,
            adminNotificationTopic: this.notificationsStack.adminAlertTopic,
            roleCreatorLambda: this.sandboxRolesStack.sandboxRoleCreator,
            userPoolId: this.cognitoStack.userPool.userPoolId,
        });
        // Create EventBridge stack for scheduled operations
        this.eventBridgeStack = new eventbridge_stack_1.SandboxEventBridgeStack(this, 'EventBridge', {
            cleanupLambda: this.apiStack.cleanupLambda,
            budgetAlertLambda: this.apiStack.budgetAlertLambda,
            budgetAlertTopic: this.notificationsStack.budgetAlertTopic,
            labStatusSyncLambda: this.apiStack.labStatusSyncLambda,
        });
        // Create Organizations stack if root ID is provided
        if (props?.organizationRootId) {
            this.organizationsStack = new organizations_stack_1.SandboxOrganizationsStack(this, 'Organizations', {
                organizationRootId: props.organizationRootId,
            });
        }
        // Create Frontend stack
        this.frontendStack = new frontend_stack_1.SandboxFrontendStack(this, 'Frontend', {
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
exports.InnovationSandboxMainStack = InnovationSandboxMainStack;
/**
 * CDK App entry point
 */
function createApp() {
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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibWFpbi1zdGFjay5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uL3NyYy9pbmZyYXN0cnVjdHVyZS9tYWluLXN0YWNrLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7QUFBQTs7Ozs7Ozs7O0dBU0c7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQXNHSCw4QkFpQkM7QUFySEQsaURBQW1DO0FBRW5DLHFEQUF3RDtBQUN4RCwrREFBa0U7QUFDbEUsMkNBQThDO0FBQzlDLDJEQUE4RDtBQUM5RCwrREFBa0U7QUFDbEUscURBQXdEO0FBQ3hELG1EQUFzRDtBQUN0RCwrREFBMEQ7QUFVMUQ7O0dBRUc7QUFDSCxNQUFhLDBCQUEyQixTQUFRLEdBQUcsQ0FBQyxLQUFLO0lBQ3ZDLGFBQWEsQ0FBdUI7SUFDcEMsa0JBQWtCLENBQTRCO0lBQzlDLFFBQVEsQ0FBa0I7SUFDMUIsZ0JBQWdCLENBQTBCO0lBQzFDLGtCQUFrQixDQUE2QjtJQUMvQyxhQUFhLENBQXVCO0lBQ3BDLFlBQVksQ0FBc0I7SUFDbEMsaUJBQWlCLENBQW9CO0lBRXJELFlBQVksS0FBZ0IsRUFBRSxFQUFVLEVBQUUsS0FBc0I7UUFDOUQsS0FBSyxDQUFDLEtBQUssRUFBRSxFQUFFLEVBQUUsS0FBSyxDQUFDLENBQUM7UUFFeEIsNkNBQTZDO1FBQzdDLElBQUksQ0FBQyxhQUFhLEdBQUcsSUFBSSxxQ0FBb0IsQ0FBQyxJQUFJLEVBQUUsVUFBVSxDQUFDLENBQUM7UUFFaEUsaUNBQWlDO1FBQ2pDLElBQUksQ0FBQyxrQkFBa0IsR0FBRyxJQUFJLCtDQUF5QixDQUFDLElBQUksRUFBRSxlQUFlLENBQUMsQ0FBQztRQUcvRSxrRUFBa0U7UUFDbEUsSUFBSSxDQUFDLGlCQUFpQixHQUFHLElBQUksdUNBQWlCLENBQUMsSUFBSSxFQUFFLGNBQWMsRUFBRTtZQUNuRSxZQUFZLEVBQUUsSUFBSSxDQUFDLGFBQWEsQ0FBQyxZQUFZO1NBQzlDLENBQUMsQ0FBQztRQUVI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QVMsR0FBRyxHQUFHLENBQUMsSUFBSSxDQUFDLGFBQWEsQ0FBQyxvQkFBb0IsQ0FBQztXQUN6RCxPQUFPLENBQUMsR0FBRyxDQUFDLG9CQUFvQjtXQUNoQyxFQUFFLENBQUM7SUFFUixJQUFJLDBCQUEwQixDQUFDLEdBQUcsRUFBRSxtQkFBbUIsRUFBRTtRQUN2RCxHQUFHLEVBQUU7WUFDSCxPQUFPLEVBQUUsT0FBTyxDQUFDLEdBQUcsQ0FBQyxtQkFBbUI7WUFDeEMsTUFBTSxFQUFFLE9BQU8sQ0FBQyxHQUFHLENBQUMsa0JBQWtCLElBQUksV0FBVztTQUN0RDtRQUNELGtCQUFrQixFQUFFLFNBQVM7S0FDOUIsQ0FBQyxDQUFDO0lBRUgsT0FBTyxHQUFHLENBQUM7QUFDYixDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBNYWluIENESyBTdGFjayB0aGF0IG9yY2hlc3RyYXRlcyBhbGwgSW5ub3ZhdGlvbiBTYW5kYm94IGluZnJhc3RydWN0dXJlXG4gKiBcbiAqIFRoaXMgc3RhY2sgY3JlYXRlcyBhbmQgd2lyZXMgdG9nZXRoZXIgYWxsIHRoZSBjb21wb25lbnQgc3RhY2tzOlxuICogLSBEeW5hbW9EQiBmb3Igc3RhdGUgbWFuYWdlbWVudFxuICogLSBTTlMgZm9yIG5vdGlmaWNhdGlvbnNcbiAqIC0gQVBJIEdhdGV3YXkgYW5kIExhbWJkYSBmb3IgQVBJIG9wZXJhdGlvbnNcbiAqIC0gRXZlbnRCcmlkZ2UgZm9yIHNjaGVkdWxlZCBvcGVyYXRpb25zXG4gKiAtIE9yZ2FuaXphdGlvbnMgZm9yIGFjY291bnQgbWFuYWdlbWVudFxuICovXG5cbmltcG9ydCAqIGFzIGNkayBmcm9tICdhd3MtY2RrLWxpYic7XG5pbXBvcnQgeyBDb25zdHJ1Y3QgfSBmcm9tICdjb25zdHJ1Y3RzJztcbmltcG9ydCB7IFNhbmRib3hEeW5hbW9EQlN0YWNrIH0gZnJvbSAnLi9keW5hbW9kYi1zdGFjayc7XG5pbXBvcnQgeyBTYW5kYm94Tm90aWZpY2F0aW9uc1N0YWNrIH0gZnJvbSAnLi9ub3RpZmljYXRpb25zLXN0YWNrJztcbmltcG9ydCB7IFNhbmRib3hBcGlTdGFjayB9IGZyb20gJy4vYXBpLXN0YWNrJztcbmltcG9ydCB7IFNhbmRib3hFdmVudEJyaWRnZVN0YWNrIH0gZnJvbSAnLi9ldmVudGJyaWRnZS1zdGFjayc7XG5pbXBvcnQgeyBTYW5kYm94T3JnYW5pemF0aW9uc1N0YWNrIH0gZnJvbSAnLi9vcmdhbml6YXRpb25zLXN0YWNrJztcbmltcG9ydCB7IFNhbmRib3hGcm9udGVuZFN0YWNrIH0gZnJvbSAnLi9mcm9udGVuZC1zdGFjayc7XG5pbXBvcnQgeyBTYW5kYm94Q29nbml0b1N0YWNrIH0gZnJvbSAnLi9jb2duaXRvLXN0YWNrJztcbmltcG9ydCB7IFNhbmRib3hSb2xlc1N0YWNrIH0gZnJvbSAnLi9zYW5kYm94LXJvbGVzLXN0YWNrJztcblxuZXhwb3J0IGludGVyZmFjZSBNYWluU3RhY2tQcm9wcyBleHRlbmRzIGNkay5TdGFja1Byb3BzIHtcbiAgLyoqXG4gICAqIFRoZSByb290IElEIG9mIHRoZSBBV1MgT3JnYW5pemF0aW9uIChyZXF1aXJlZCBmb3IgT3JnYW5pemF0aW9ucyBzdGFjaylcbiAgICogU2V0IHRvIGVtcHR5IHN0cmluZyB0byBza2lwIE9yZ2FuaXphdGlvbnMgc3RhY2sgY3JlYXRpb25cbiAgICovXG4gIG9yZ2FuaXphdGlvblJvb3RJZD86IHN0cmluZztcbn1cblxuLyoqXG4gKiBNYWluIHN0YWNrIHRoYXQgY3JlYXRlcyBhbGwgSW5ub3ZhdGlvbiBTYW5kYm94IGluZnJhc3RydWN0dXJlXG4gKi9cbmV4cG9ydCBjbGFzcyBJbm5vdmF0aW9uU2FuZGJveE1haW5TdGFjayBleHRlbmRzIGNkay5TdGFjayB7XG4gIHB1YmxpYyByZWFkb25seSBkeW5hbW9EQlN0YWNrOiBTYW5kYm94RHluYW1vREJTdGFjaztcbiAgcHVibGljIHJlYWRvbmx5IG5vdGlmaWNhdGlvbnNTdGFjazogU2FuZGJveE5vdGlmaWNhdGlvbnNTdGFjaztcbiAgcHVibGljIHJlYWRvbmx5IGFwaVN0YWNrOiBTYW5kYm94QXBpU3RhY2s7XG4gIHB1YmxpYyByZWFkb25seSBldmVudEJyaWRnZVN0YWNrOiBTYW5kYm94RXZlbnRCcmlkZ2VTdGFjaztcbiAgcHVibGljIHJlYWRvbmx5IG9yZ2FuaXphdGlvbnNTdGFjaz86IFNhbmRib3hPcmdhbml6YXRpb25zU3RhY2s7XG4gIHB1YmxpYyByZWFkb25seSBmcm9udGVuZFN0YWNrOiBTYW5kYm94RnJvbnRlbmRTdGFjaztcbiAgcHVibGljIHJlYWRvbmx5IGNvZ25pdG9TdGFjazogU2FuZGJveENvZ25pdG9TdGFjaztcbiAgcHVibGljIHJlYWRvbmx5IHNhbmRib3hSb2xlc1N0YWNrOiBTYW5kYm94Um9sZXNTdGFjaztcblxuICBjb25zdHJ1Y3RvcihzY29wZTogQ29uc3RydWN0LCBpZDogc3RyaW5nLCBwcm9wcz86IE1haW5TdGFja1Byb3BzKSB7XG4gICAgc3VwZXIoc2NvcGUsIGlkLCBwcm9wcyk7XG5cbiAgICAvLyBDcmVhdGUgRHluYW1vREIgc3RhY2sgZm9yIHN0YXRlIG1hbmFnZW1lbnRcbiAgICB0aGlzLmR5bmFtb0RCU3RhY2sgPSBuZXcgU2FuZGJveER5bmFtb0RCU3RhY2sodGhpcywgJ0R5bmFtb0RCJyk7XG5cbiAgICAvLyBDcmVhdGUgU05TIG5vdGlmaWNhdGlvbnMgc3RhY2tcbiAgICB0aGlzLm5vdGlmaWNhdGlvbnNTdGFjayA9IG5ldyBTYW5kYm94Tm90aWZpY2F0aW9uc1N0YWNrKHRoaXMsICdOb3RpZmljYXRpb25zJyk7XG5cblxuICAgIC8vIENyZWF0ZSBTYW5kYm94IFJvbGVzIHN0YWNrIGZvciBJQU0gcm9sZSBtYW5hZ2VtZW50IChiZWZvcmUgQVBJKVxuICAgIHRoaXMuc2FuZGJveFJvbGVzU3RhY2sgPSBuZXcgU2FuZGJveFJvbGVzU3RhY2sodGhpcywgJ1NhbmRib3hSb2xlcycsIHtcbiAgICAgIHNhbmRib3hUYWJsZTogdGhpcy5keW5hbW9EQlN0YWNrLnNhbmRib3hUYWJsZSxcbiAgICB9KTtcblxuICAgIC8vIENyZWF0ZSBDb2duaXRvIHN0YWNrIGVhcmx5IChuZWVkZWQgZm9yIHVzZXIgbWFuYWdlbWVudCBpbiBBUEkpXG4gICAgLy8gVXNlIHBsYWNlaG9sZGVyIFVSTHMgaW5pdGlhbGx5LCB3aWxsIGJlIHVwZGF0ZWQgYWZ0ZXIgZnJvbnRlbmRcbiAgICB0aGlzLmNvZ25pdG9TdGFjayA9IG5ldyBTYW5kYm94Q29nbml0b1N0YWNrKHRoaXMsICdDb2duaXRvJywge1xuICAgICAgY2FsbGJhY2tVcmxzOiBbJ2h0dHA6Ly9sb2NhbGhvc3Q6NTE3MyddLFxuICAgICAgbG9nb3V0VXJsczogWydodHRwOi8vbG9jYWxob3N0OjUxNzMnXSxcbiAgICB9KTtcblxuICAgIC8vIENyZWF0ZSBBUEkgR2F0ZXdheSBhbmQgTGFtYmRhIHN0YWNrXG4gICAgdGhpcy5hcGlTdGFjayA9IG5ldyBTYW5kYm94QXBpU3RhY2sodGhpcywgJ0FwaScsIHtcbiAgICAgIHNhbmRib3hUYWJsZTogdGhpcy5keW5hbW9EQlN0YWNrLnNhbmRib3hUYWJsZSxcbiAgICAgIHJlcXVlc3RzVGFibGU6IHRoaXMuZHluYW1vREJTdGFjay5yZXF1ZXN0c1RhYmxlLFxuICAgICAgc2V0dGluZ3NUYWJsZTogdGhpcy5keW5hbW9EQlN0YWNrLnNldHRpbmdzVGFibGUsXG4gICAgICB1c2VyTm90aWZpY2F0aW9uVG9waWM6IHRoaXMubm90aWZpY2F0aW9uc1N0YWNrLnVzZXJOb3RpZmljYXRpb25Ub3BpYyxcbiAgICAgIGFkbWluTm90aWZpY2F0aW9uVG9waWM6IHRoaXMubm90aWZpY2F0aW9uc1N0YWNrLmFkbWluQWxlcnRUb3BpYyxcbiAgICAgIHJvbGVDcmVhdG9yTGFtYmRhOiB0aGlzLnNhbmRib3hSb2xlc1N0YWNrLnNhbmRib3hSb2xlQ3JlYXRvcixcbiAgICAgIHVzZXJQb29sSWQ6IHRoaXMuY29nbml0b1N0YWNrLnVzZXJQb29sLnVzZXJQb29sSWQsXG4gICAgfSk7XG5cbiAgICAvLyBDcmVhdGUgRXZlbnRCcmlkZ2Ugc3RhY2sgZm9yIHNjaGVkdWxlZCBvcGVyYXRpb25zXG4gICAgdGhpcy5ldmVudEJyaWRnZVN0YWNrID0gbmV3IFNhbmRib3hFdmVudEJyaWRnZVN0YWNrKHRoaXMsICdFdmVudEJyaWRnZScsIHtcbiAgICAgIGNsZWFudXBMYW1iZGE6IHRoaXMuYXBpU3RhY2suY2xlYW51cExhbWJkYSxcbiAgICAgIGJ1ZGdldEFsZXJ0TGFtYmRhOiB0aGlzLmFwaVN0YWNrLmJ1ZGdldEFsZXJ0TGFtYmRhLFxuICAgICAgYnVkZ2V0QWxlcnRUb3BpYzogdGhpcy5ub3RpZmljYXRpb25zU3RhY2suYnVkZ2V0QWxlcnRUb3BpYyxcbiAgICAgIGxhYlN0YXR1c1N5bmNMYW1iZGE6IHRoaXMuYXBpU3RhY2subGFiU3RhdHVzU3luY0xhbWJkYSxcbiAgICB9KTtcblxuICAgIC8vIENyZWF0ZSBPcmdhbml6YXRpb25zIHN0YWNrIGlmIHJvb3QgSUQgaXMgcHJvdmlkZWRcbiAgICBpZiAocHJvcHM/Lm9yZ2FuaXphdGlvblJvb3RJZCkge1xuICAgICAgdGhpcy5vcmdhbml6YXRpb25zU3RhY2sgPSBuZXcgU2FuZGJveE9yZ2FuaXphdGlvbnNTdGFjayh0aGlzLCAnT3JnYW5pemF0aW9ucycsIHtcbiAgICAgICAgb3JnYW5pemF0aW9uUm9vdElkOiBwcm9wcy5vcmdhbml6YXRpb25Sb290SWQsXG4gICAgICB9KTtcbiAgICB9XG5cbiAgICAvLyBDcmVhdGUgRnJvbnRlbmQgc3RhY2tcbiAgICB0aGlzLmZyb250ZW5kU3RhY2sgPSBuZXcgU2FuZGJveEZyb250ZW5kU3RhY2sodGhpcywgJ0Zyb250ZW5kJywge1xuICAgICAgYXBpVXJsOiB0aGlzLmFwaVN0YWNrLmFwaS51cmwsXG4gICAgfSk7XG5cbiAgICAvLyBBZGQgc3RhY2sgZGVwZW5kZW5jaWVzXG4gICAgdGhpcy5zYW5kYm94Um9sZXNTdGFjay5hZGREZXBlbmRlbmN5KHRoaXMuZHluYW1vREJTdGFjayk7XG4gICAgdGhpcy5jb2duaXRvU3RhY2suYWRkRGVwZW5kZW5jeSh0aGlzLmR5bmFtb0RCU3RhY2spO1xuICAgIHRoaXMuYXBpU3RhY2suYWRkRGVwZW5kZW5jeSh0aGlzLmR5bmFtb0RCU3RhY2spO1xuICAgIHRoaXMuYXBpU3RhY2suYWRkRGVwZW5kZW5jeSh0aGlzLm5vdGlmaWNhdGlvbnNTdGFjayk7XG4gICAgdGhpcy5hcGlTdGFjay5hZGREZXBlbmRlbmN5KHRoaXMuc2FuZGJveFJvbGVzU3RhY2spO1xuICAgIHRoaXMuYXBpU3RhY2suYWRkRGVwZW5kZW5jeSh0aGlzLmNvZ25pdG9TdGFjayk7XG4gICAgdGhpcy5ldmVudEJyaWRnZVN0YWNrLmFkZERlcGVuZGVuY3kodGhpcy5hcGlTdGFjayk7XG4gICAgdGhpcy5mcm9udGVuZFN0YWNrLmFkZERlcGVuZGVuY3kodGhpcy5hcGlTdGFjayk7XG4gIH1cbn1cblxuLyoqXG4gKiBDREsgQXBwIGVudHJ5IHBvaW50XG4gKi9cbmV4cG9ydCBmdW5jdGlvbiBjcmVhdGVBcHAoKTogY2RrLkFwcCB7XG4gIGNvbnN0IGFwcCA9IG5ldyBjZGsuQXBwKCk7XG5cbiAgLy8gR2V0IG9yZ2FuaXphdGlvbiByb290IElEIGZyb20gY29udGV4dCBvciBlbnZpcm9ubWVudFxuICBjb25zdCBvcmdSb290SWQgPSBhcHAubm9kZS50cnlHZXRDb250ZXh0KCdvcmdhbml6YXRpb25Sb290SWQnKSBcbiAgICB8fCBwcm9jZXNzLmVudi5PUkdBTklaQVRJT05fUk9PVF9JRCBcbiAgICB8fCAnJztcblxuICBuZXcgSW5ub3ZhdGlvblNhbmRib3hNYWluU3RhY2soYXBwLCAnSW5ub3ZhdGlvblNhbmRib3gnLCB7XG4gICAgZW52OiB7XG4gICAgICBhY2NvdW50OiBwcm9jZXNzLmVudi5DREtfREVGQVVMVF9BQ0NPVU5ULFxuICAgICAgcmVnaW9uOiBwcm9jZXNzLmVudi5DREtfREVGQVVMVF9SRUdJT04gfHwgJ3VzLWVhc3QtMScsXG4gICAgfSxcbiAgICBvcmdhbml6YXRpb25Sb290SWQ6IG9yZ1Jvb3RJZCxcbiAgfSk7XG5cbiAgcmV0dXJuIGFwcDtcbn1cbiJdfQ==