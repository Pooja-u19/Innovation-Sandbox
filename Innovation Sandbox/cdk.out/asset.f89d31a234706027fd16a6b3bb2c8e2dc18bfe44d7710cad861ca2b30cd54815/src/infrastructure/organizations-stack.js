"use strict";
/**
 * CDK Stack for AWS Organizations and Service Control Policies
 *
 * Requirements: 1.2, 3.1, 4.3
 *
 * Note: AWS Organizations resources have some limitations in CDK:
 * - Organization must already exist (cannot be created via CDK)
 * - OUs and SCPs can be managed via CloudFormation custom resources
 * - This stack assumes the organization is already set up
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
exports.SandboxOrganizationsStack = void 0;
const cdk = __importStar(require("aws-cdk-lib"));
const organizations = __importStar(require("aws-cdk-lib/aws-organizations"));
/**
 * CDK Stack that creates Organizational Units and Service Control Policies
 * for the Innovation Sandbox system.
 */
class SandboxOrganizationsStack extends cdk.Stack {
    sandboxOU;
    suspendedOU;
    baselineSCP;
    suspendedSCP;
    constructor(scope, id, props) {
        super(scope, id, props);
        // Create Sandbox Organizational Unit
        // Requirements: 1.2 - Sandbox accounts are placed in this OU
        this.sandboxOU = new organizations.CfnOrganizationalUnit(this, 'SandboxOU', {
            name: 'Sandbox',
            parentId: props.organizationRootId,
        });
        // Create Suspended Organizational Unit
        // Requirements: 4.3 - Accounts are moved here after cleanup
        this.suspendedOU = new organizations.CfnOrganizationalUnit(this, 'SuspendedOU', {
            name: 'Suspended',
            parentId: props.organizationRootId,
        });
        // Create baseline SCP for sandbox accounts
        // Requirements: 1.2, 3.1 - Restricts high-risk services and actions
        // Note: targetIds attaches the policy to the Sandbox OU
        this.baselineSCP = new organizations.CfnPolicy(this, 'SandboxBaselineSCP', {
            name: 'SandboxBaselinePolicy',
            description: 'Baseline guardrails for sandbox accounts - restricts high-risk services',
            type: 'SERVICE_CONTROL_POLICY',
            targetIds: [this.sandboxOU.attrId],
            content: {
                Version: '2012-10-17',
                Statement: [
                    {
                        Sid: 'DenyHighRiskServices',
                        Effect: 'Deny',
                        Action: [
                            // Deny access to organization management
                            'organizations:*',
                            // Deny access to account management
                            'account:*',
                            // Deny IAM identity center (SSO)
                            'sso:*',
                            'sso-directory:*',
                            // Deny direct connect (expensive)
                            'directconnect:*',
                            // Deny marketplace subscriptions
                            'aws-marketplace:Subscribe',
                            'aws-marketplace:Unsubscribe',
                            // Deny support plan changes
                            'support:*',
                            // Deny billing and cost management
                            'aws-portal:*',
                            'budgets:ModifyBudget',
                            'budgets:DeleteBudget',
                            'ce:*',
                            'cur:*',
                            // Deny CloudTrail deletion
                            'cloudtrail:DeleteTrail',
                            'cloudtrail:StopLogging',
                            // Deny Config rule deletion
                            'config:DeleteConfigRule',
                            'config:DeleteConfigurationRecorder',
                            // Deny GuardDuty disabling
                            'guardduty:DeleteDetector',
                            'guardduty:DisassociateFromMasterAccount',
                        ],
                        Resource: '*',
                    },
                    {
                        Sid: 'DenyLeavingOrganization',
                        Effect: 'Deny',
                        Action: ['organizations:LeaveOrganization'],
                        Resource: '*',
                    },
                    {
                        Sid: 'DenyRegionDisable',
                        Effect: 'Deny',
                        Action: ['account:DisableRegion'],
                        Resource: '*',
                    },
                    {
                        Sid: 'AllowAllOtherActions',
                        Effect: 'Allow',
                        Action: '*',
                        Resource: '*',
                    },
                ],
            },
        });
        // Create suspended SCP - denies all actions except read-only
        // Requirements: 4.3 - Applied to accounts in Suspended OU
        // Note: targetIds attaches the policy to the Suspended OU
        this.suspendedSCP = new organizations.CfnPolicy(this, 'SuspendedSCP', {
            name: 'SuspendedAccountPolicy',
            description: 'Restricts suspended accounts to read-only access',
            type: 'SERVICE_CONTROL_POLICY',
            targetIds: [this.suspendedOU.attrId],
            content: {
                Version: '2012-10-17',
                Statement: [
                    {
                        Sid: 'DenyAllMutatingActions',
                        Effect: 'Deny',
                        NotAction: [
                            // Allow read-only actions
                            'iam:Get*',
                            'iam:List*',
                            's3:Get*',
                            's3:List*',
                            'ec2:Describe*',
                            'rds:Describe*',
                            'lambda:Get*',
                            'lambda:List*',
                            'dynamodb:Describe*',
                            'dynamodb:List*',
                            'dynamodb:Get*',
                            'dynamodb:Query',
                            'dynamodb:Scan',
                            'cloudwatch:Get*',
                            'cloudwatch:List*',
                            'cloudwatch:Describe*',
                            'logs:Get*',
                            'logs:Describe*',
                            'logs:FilterLogEvents',
                            'sts:GetCallerIdentity',
                        ],
                        Resource: '*',
                    },
                ],
            },
        });
        // Note: Policy attachments are handled via targetIds property on CfnPolicy
        // This ensures policies are attached during creation
        // Output OU IDs
        new cdk.CfnOutput(this, 'SandboxOUId', {
            value: this.sandboxOU.attrId,
            description: 'ID of the Sandbox Organizational Unit',
            exportName: 'SandboxOUId',
        });
        new cdk.CfnOutput(this, 'SuspendedOUId', {
            value: this.suspendedOU.attrId,
            description: 'ID of the Suspended Organizational Unit',
            exportName: 'SuspendedOUId',
        });
        new cdk.CfnOutput(this, 'BaselineSCPId', {
            value: this.baselineSCP.attrId,
            description: 'ID of the baseline Service Control Policy',
            exportName: 'SandboxBaselineSCPId',
        });
        new cdk.CfnOutput(this, 'SuspendedSCPId', {
            value: this.suspendedSCP.attrId,
            description: 'ID of the suspended Service Control Policy',
            exportName: 'SandboxSuspendedSCPId',
        });
    }
}
exports.SandboxOrganizationsStack = SandboxOrganizationsStack;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoib3JnYW5pemF0aW9ucy1zdGFjay5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uL3NyYy9pbmZyYXN0cnVjdHVyZS9vcmdhbml6YXRpb25zLXN0YWNrLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7QUFBQTs7Ozs7Ozs7O0dBU0c7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUVILGlEQUFtQztBQUNuQyw2RUFBK0Q7QUFXL0Q7OztHQUdHO0FBQ0gsTUFBYSx5QkFBMEIsU0FBUSxHQUFHLENBQUMsS0FBSztJQUN0QyxTQUFTLENBQXNDO0lBQy9DLFdBQVcsQ0FBc0M7SUFDakQsV0FBVyxDQUEwQjtJQUNyQyxZQUFZLENBQTBCO0lBRXRELFlBQVksS0FBZ0IsRUFBRSxFQUFVLEVBQUUsS0FBOEI7UUFDdEUsS0FBSyxDQUFDLEtBQUssRUFBRSxFQUFFLEVBQUUsS0FBSyxDQUFDLENBQUM7UUFFeEIscUNBQXFDO1FBQ3JDLDZEQUE2RDtRQUM3RCxJQUFJLENBQUMsU0FBUyxHQUFHLElBQUksYUFBYSxDQUFDLHFCQUFxQixDQUFDLElBQUksRUFBRSxXQUFXLEVBQUU7WUFDMUUsSUFBSSxFQUFFLFNBQVM7WUFDZixRQUFRLEVBQUUsS0FBSyxDQUFDLGtCQUFrQjtTQUNuQyxDQUFDLENBQUM7UUFFSCx1Q0FBdUM7UUFDdkMsNERBQTREO1FBQzVELElBQUksQ0FBQyxXQUFXLEdBQUcsSUFBSSxhQUFhLENBQUMscUJBQXFCLENBQUMsSUFBSSxFQUFFLGFBQWEsRUFBRTtZQUM5RSxJQUFJLEVBQUUsV0FBVztZQUNqQixRQUFRLEVBQUUsS0FBSyxDQUFDLGtCQUFrQjtTQUNuQyxDQUFDLENBQUM7UUFHSCwyQ0FBMkM7UUFDM0Msb0VBQW9FO1FBQ3BFLHdEQUF3RDtRQUN4RCxJQUFJLENBQUMsV0FBVyxHQUFHLElBQUksYUFBYSxDQUFDLFNBQVMsQ0FBQyxJQUFJLEVBQUUsb0JBQW9CLEVBQUU7WUFDekUsSUFBSSxFQUFFLHVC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QUFXLEVBQUUsdUNBQXVDO1lBQ3BELFVBQVUsRUFBRSxhQUFhO1NBQzFCLENBQUMsQ0FBQztRQUVILElBQUksR0FBRyxDQUFDLFNBQVMsQ0FBQyxJQUFJLEVBQUUsZUFBZSxFQUFFO1lBQ3ZDLEtBQUssRUFBRSxJQUFJLENBQUMsV0FBVyxDQUFDLE1BQU07WUFDOUIsV0FBVyxFQUFFLHlDQUF5QztZQUN0RCxVQUFVLEVBQUUsZUFBZTtTQUM1QixDQUFDLENBQUM7UUFFSCxJQUFJLEdBQUcsQ0FBQyxTQUFTLENBQUMsSUFBSSxFQUFFLGVBQWUsRUFBRTtZQUN2QyxLQUFLLEVBQUUsSUFBSSxDQUFDLFdBQVcsQ0FBQyxNQUFNO1lBQzlCLFdBQVcsRUFBRSwyQ0FBMkM7WUFDeEQsVUFBVSxFQUFFLHNCQUFzQjtTQUNuQyxDQUFDLENBQUM7UUFFSCxJQUFJLEdBQUcsQ0FBQyxTQUFTLENBQUMsSUFBSSxFQUFFLGdCQUFnQixFQUFFO1lBQ3hDLEtBQUssRUFBRSxJQUFJLENBQUMsWUFBWSxDQUFDLE1BQU07WUFDL0IsV0FBVyxFQUFFLDRDQUE0QztZQUN6RCxVQUFVLEVBQUUsdUJBQXVCO1NBQ3BDLENBQUMsQ0FBQztJQUNMLENBQUM7Q0FDRjtBQXJLRCw4REFxS0MiLCJzb3VyY2VzQ29udGVudCI6WyIvKipcbiAqIENESyBTdGFjayBmb3IgQVdTIE9yZ2FuaXphdGlvbnMgYW5kIFNlcnZpY2UgQ29udHJvbCBQb2xpY2llc1xuICogXG4gKiBSZXF1aXJlbWVudHM6IDEuMiwgMy4xLCA0LjNcbiAqIFxuICogTm90ZTogQVdTIE9yZ2FuaXphdGlvbnMgcmVzb3VyY2VzIGhhdmUgc29tZSBsaW1pdGF0aW9ucyBpbiBDREs6XG4gKiAtIE9yZ2FuaXphdGlvbiBtdXN0IGFscmVhZHkgZXhpc3QgKGNhbm5vdCBiZSBjcmVhdGVkIHZpYSBDREspXG4gKiAtIE9VcyBhbmQgU0NQcyBjYW4gYmUgbWFuYWdlZCB2aWEgQ2xvdWRGb3JtYXRpb24gY3VzdG9tIHJlc291cmNlc1xuICogLSBUaGlzIHN0YWNrIGFzc3VtZXMgdGhlIG9yZ2FuaXphdGlvbiBpcyBhbHJlYWR5IHNldCB1cFxuICovXG5cbmltcG9ydCAqIGFzIGNkayBmcm9tICdhd3MtY2RrLWxpYic7XG5pbXBvcnQgKiBhcyBvcmdhbml6YXRpb25zIGZyb20gJ2F3cy1jZGstbGliL2F3cy1vcmdhbml6YXRpb25zJztcbmltcG9ydCB7IENvbnN0cnVjdCB9IGZyb20gJ2NvbnN0cnVjdHMnO1xuXG5leHBvcnQgaW50ZXJmYWNlIE9yZ2FuaXphdGlvbnNTdGFja1Byb3BzIGV4dGVuZHMgY2RrLlN0YWNrUHJvcHMge1xuICAvKipcbiAgICogVGhlIHJvb3QgSUQgb2YgdGhlIEFXUyBPcmdhbml6YXRpb25cbiAgICogQ2FuIGJlIGZvdW5kIGluIEFXUyBPcmdhbml6YXRpb25zIGNvbnNvbGUgb3IgdmlhIENMSVxuICAgKi9cbiAgb3JnYW5pemF0aW9uUm9vdElkOiBzdHJpbmc7XG59XG5cbi8qKlxuICogQ0RLIFN0YWNrIHRoYXQgY3JlYXRlcyBPcmdhbml6YXRpb25hbCBVbml0cyBhbmQgU2VydmljZSBDb250cm9sIFBvbGljaWVzXG4gKiBmb3IgdGhlIElubm92YXRpb24gU2FuZGJveCBzeXN0ZW0uXG4gKi9cbmV4cG9ydCBjbGFzcyBTYW5kYm94T3JnYW5pemF0aW9uc1N0YWNrIGV4dGVuZHMgY2RrLlN0YWNrIHtcbiAgcHVibGljIHJlYWRvbmx5IHNhbmRib3hPVTogb3JnYW5pemF0aW9ucy5DZm5Pcmdhbml6YXRpb25hbFVuaXQ7XG4gIHB1YmxpYyByZWFkb25seSBzdXNwZW5kZWRPVTogb3JnYW5pemF0aW9ucy5DZm5Pcmdhbml6YXRpb25hbFVuaXQ7XG4gIHB1YmxpYyByZWFkb25seSBiYXNlbGluZVNDUDogb3JnYW5pemF0aW9ucy5DZm5Qb2xpY3k7XG4gIHB1YmxpYyByZWFkb25seSBzdXNwZW5kZWRTQ1A6IG9yZ2FuaXphdGlvbnMuQ2ZuUG9saWN5O1xuXG4gIGNvbnN0cnVjdG9yKHNjb3BlOiBDb25zdHJ1Y3QsIGlkOiBzdHJpbmcsIHByb3BzOiBPcmdhbml6YXRpb25zU3RhY2tQcm9wcykge1xuICAgIHN1cGVyKHNjb3BlLCBpZCwgcHJvcHMpO1xuXG4gICAgLy8gQ3JlYXRlIFNhbmRib3ggT3JnYW5pemF0aW9uYWwgVW5pdFxuICAgIC8vIFJlcXVpcmVtZW50czogMS4yIC0gU2FuZGJveCBhY2NvdW50cyBhcmUgcGxhY2VkIGluIHRoaXMgT1VcbiAgICB0aGlzLnNhbmRib3hPVSA9IG5ldyBvcmdhbml6YXRpb25zLkNmbk9yZ2FuaXphdGlvbmFsVW5pdCh0aGlzLCAnU2FuZGJveE9VJywge1xuICAgICAgbmFtZTogJ1NhbmRib3gnLFxuICAgICAgcGFyZW50SWQ6IHByb3BzLm9yZ2FuaXphdGlvblJvb3RJZCxcbiAgICB9KTtcblxuICAgIC8vIENyZWF0ZSBTdXNwZW5kZWQgT3JnYW5pemF0aW9uYWwgVW5pdFxuICAgIC8vIFJlcXVpcmVtZW50czogNC4zIC0gQWNjb3VudHMgYXJlIG1vdmVkIGhlcmUgYWZ0ZXIgY2xlYW51cFxuICAgIHRoaXMuc3VzcGVuZGVkT1UgPSBuZXcgb3JnYW5pemF0aW9ucy5DZm5Pcmdhbml6YXRpb25hbFVuaXQodGhpcywgJ1N1c3BlbmRlZE9VJywge1xuICAgICAgbmFtZTogJ1N1c3BlbmRlZCcsXG4gICAgICBwYXJlbnRJZDogcHJvcHMub3JnYW5pemF0aW9uUm9vdElkLFxuICAgIH0pO1xuXG5cbiAgICAvLyBDcmVhdGUgYmFzZWxpbmUgU0NQIGZvciBzYW5kYm94IGFjY291bnRzXG4gICAgLy8gUmVxdWlyZW1lbnRzOiAxLjIsIDMuMSAtIFJlc3RyaWN0cyBoaWdoLXJpc2sgc2VydmljZXMgYW5kIGFjdGlvbnNcbiAgICAvLyBOb3RlOiB0YXJnZXRJZHMgYXR0YWNoZXMgdGhlIHBvbGljeSB0byB0aGUgU2FuZGJveCBPVVxuICAgIHRoaXMuYmFzZWxpbmVTQ1AgPSBuZXcgb3JnYW5pemF0aW9ucy5DZm5Qb2xpY3kodGhpcywgJ1NhbmRib3hCYXNlbGluZVNDUCcsIHtcbiAgICAgIG5hbWU6ICdTYW5kYm94QmFzZWxpbmVQb2xpY3knLFxuICAgICAgZGVzY3JpcHRpb246ICdCYXNlbGluZSBndWFyZHJhaWxzIGZvciBzYW5kYm94IGFjY291bnRzIC0gcmVzdHJpY3RzIGhpZ2gtcmlzayBzZXJ2aWNlcycsXG4gICAgICB0eXBlOiAnU0VSVklDRV9DT05UUk9MX1BPTElDWScsXG4gICAgICB0YXJnZXRJZHM6IFt0aGlzLnNhbmRib3hPVS5hdHRySWRdLFxuICAgICAgY29udGVudDoge1xuICAgICAgICBWZXJzaW9uOiAnMjAxMi0xMC0xNycsXG4gICAgICAgIFN0YXRlbWVudDogW1xuICAgICAgICAgIHtcbiAgICAgICAgICAgIFNpZDogJ0RlbnlIaWdoUmlza1NlcnZpY2VzJyxcbiAgICAgICAgICAgIEVmZmVjdDogJ0RlbnknLFxuICAgICAgICAgICAgQWN0aW9uOiBbXG4gICAgICAgICAgICAgIC8vIERlbnkgYWNjZXNzIHRvIG9yZ2FuaXphdGlvbiBtYW5hZ2VtZW50XG4gICAgICAgICAgICAgICdvcmdhbml6YXRpb25zOionLFxuICAgICAgICAgICAgICAvLyBEZW55IGFjY2VzcyB0byBhY2NvdW50IG1hbmFnZW1lbnRcbiAgICAgICAgICAgICAgJ2FjY291bnQ6KicsXG4gICAgICAgICAgICAgIC8vIERlbnkgSUFNIGlkZW50aXR5IGNlbnRlciAoU1NPKVxuICAgICAgICAgICAgICAnc3NvOionLFxuICAgICAgICAgICAgICAnc3NvLWRpcmVjdG9yeToqJyxcbiAgICAgICAgICAgICAgLy8gRGVueSBkaXJlY3QgY29ubmVjdCAoZXhwZW5zaXZlKVxuICAgICAgICAgICAgICAnZGlyZWN0Y29ubmVjdDoqJyxcbiAgICAgICAgICAgICAgLy8gRGVueSBtYXJrZXRwbGFjZSBzdWJzY3JpcHRpb25zXG4gICAgICAgICAgICAgICdhd3MtbWFya2V0cGxhY2U6U3Vic2NyaWJlJyxcbiAgICAgICAgICAgICAgJ2F3cy1tYXJrZXRwbGFjZTpVbnN1YnNjcmliZScsXG4gICAgICAgICAgICAgIC8vIERlbnkgc3VwcG9ydCBwbGFuIGNoYW5nZXNcbiAgICAgICAgICAgICAgJ3N1cHBvcnQ6KicsXG4gICAgICAgICAgICAgIC8vIERlbnkgYmlsbGluZyBhbmQgY29zdCBtYW5hZ2VtZW50XG4gICAgICAgICAgICAgICdhd3MtcG9ydGFsOionLFxuICAgICAgICAgICAgICAnYnVkZ2V0czpNb2RpZnlCdWRnZXQnLFxuICAgICAgICAgICAgICAnYnVkZ2V0czpEZWxldGVCdWRnZXQnLFxuICAgICAgICAgICAgICAnY2U6KicsXG4gICAgICAgICAgICAgICdjdXI6KicsXG4gICAgICAgICAgICAgIC8vIERlbnkgQ2xvdWRUcmFpbCBkZWxldGlvblxuICAgICAgICAgICAgICAnY2xvdWR0cmFpbDpEZWxldGVUcmFpbCcsXG4gICAgICAgICAgICAgICdjbG91ZHRyYWlsOlN0b3BMb2dnaW5nJyxcbiAgICAgICAgICAgICAgLy8gRGVueSBDb25maWcgcnVsZSBkZWxldGlvblxuICAgICAgICAgICAgICAnY29uZmlnOkRlbGV0ZUNvbmZpZ1J1bGUnLFxuICAgICAgICAgICAgICAnY29uZmlnOkRlbGV0ZUNvbmZpZ3VyYXRpb25SZWNvcmRlcicsXG4gICAgICAgICAgICAgIC8vIERlbnkgR3VhcmREdXR5IGRpc2FibGluZ1xuICAgICAgICAgICAgICAnZ3VhcmRkdXR5OkRlbGV0ZURldGVjdG9yJyxcbiAgICAgICAgICAgICAgJ2d1YXJkZHV0eTpEaXNhc3NvY2lhdGVGcm9tTWFzdGVyQWNjb3VudCcsXG4gICAgICAgICAgICBdLFxuICAgICAgICAgICAgUmVzb3VyY2U6ICcqJyxcbiAgICAgICAgICB9LFxuICAgICAgICAgIHtcbiAgICAgICAgICAgIFNpZDogJ0RlbnlMZWF2aW5nT3JnYW5pemF0aW9uJyxcbiAgICAgICAgICAgIEVmZmVjdDogJ0RlbnknLFxuICAgICAgICAgICAgQWN0aW9uOiBbJ29yZ2FuaXphdGlvbnM6TGVhdmVPcmdhbml6YXRpb24nXSxcbiAgICAgICAgICAgIFJlc291cmNlOiAnKicsXG4gICAgICAgICAgfSxcbiAgICAgICAgICB7XG4gICAgICAgICAgICBTaWQ6ICdEZW55UmVnaW9uRGlzYWJsZScsXG4gICAgICAgICAgICBFZmZlY3Q6ICdEZW55JyxcbiAgICAgICAgICAgIEFjdGlvbjogWydhY2NvdW50OkRpc2FibGVSZWdpb24nXSxcbiAgICAgICAgICAgIFJlc291cmNlOiAnKicsXG4gICAgICAgICAgfSxcbiAgICAgICAgICB7XG4gICAgICAgICAgICBTaWQ6ICdBbGxvd0FsbE90aGVyQWN0aW9ucycsXG4gICAgICAgICAgICBFZmZlY3Q6ICdBbGxvdycsXG4gICAgICAgICAgICBBY3Rpb246ICcqJyxcbiAgICAgICAgICAgIFJlc291cmNlOiAnKicsXG4gICAgICAgICAgfSxcbiAgICAgICAgXSxcbiAgICAgIH0sXG4gICAgfSk7XG5cblxuICAgIC8vIENyZWF0ZSBzdXNwZW5kZWQgU0NQIC0gZGVuaWVzIGFsbCBhY3Rpb25zIGV4Y2VwdCByZWFkLW9ubHlcbiAgICAvLyBSZXF1aXJlbWVudHM6IDQuMyAtIEFwcGxpZWQgdG8gYWNjb3VudHMgaW4gU3VzcGVuZGVkIE9VXG4gICAgLy8gTm90ZTogdGFyZ2V0SWRzIGF0dGFjaGVzIHRoZSBwb2xpY3kgdG8gdGhlIFN1c3BlbmRlZCBPVVxuICAgIHRoaXMuc3VzcGVuZGVkU0NQID0gbmV3IG9yZ2FuaXphdGlvbnMuQ2ZuUG9saWN5KHRoaXMsICdTdXNwZW5kZWRTQ1AnLCB7XG4gICAgICBuYW1lOiAnU3VzcGVuZGVkQWNjb3VudFBvbGljeScsXG4gICAgICBkZXNjcmlwdGlvbjogJ1Jlc3RyaWN0cyBzdXNwZW5kZWQgYWNjb3VudHMgdG8gcmVhZC1vbmx5IGFjY2VzcycsXG4gICAgICB0eXBlOiAnU0VSVklDRV9DT05UUk9MX1BPTElDWScsXG4gICAgICB0YXJnZXRJZHM6IFt0aGlzLnN1c3BlbmRlZE9VLmF0dHJJZF0sXG4gICAgICBjb250ZW50OiB7XG4gICAgICAgIFZlcnNpb246ICcyMDEyLTEwLTE3JyxcbiAgICAgICAgU3RhdGVtZW50OiBbXG4gICAgICAgICAge1xuICAgICAgICAgICAgU2lkOiAnRGVueUFsbE11dGF0aW5nQWN0aW9ucycsXG4gICAgICAgICAgICBFZmZlY3Q6ICdEZW55JyxcbiAgICAgICAgICAgIE5vdEFjdGlvbjogW1xuICAgICAgICAgICAgICAvLyBBbGxvdyByZWFkLW9ubHkgYWN0aW9uc1xuICAgICAgICAgICAgICAnaWFtOkdldConLFxuICAgICAgICAgICAgICAnaWFtOkxpc3QqJyxcbiAgICAgICAgICAgICAgJ3MzOkdldConLFxuICAgICAgICAgICAgICAnczM6TGlzdConLFxuICAgICAgICAgICAgICAnZWMyOkRlc2NyaWJlKicsXG4gICAgICAgICAgICAgICdyZHM6RGVzY3JpYmUqJyxcbiAgICAgICAgICAgICAgJ2xhbWJkYTpHZXQqJyxcbiAgICAgICAgICAgICAgJ2xhbWJkYTpMaXN0KicsXG4gICAgICAgICAgICAgICdkeW5hbW9kYjpEZXNjcmliZSonLFxuICAgICAgICAgICAgICAnZHluYW1vZGI6TGlzdConLFxuICAgICAgICAgICAgICAnZHluYW1vZGI6R2V0KicsXG4gICAgICAgICAgICAgICdkeW5hbW9kYjpRdWVyeScsXG4gICAgICAgICAgICAgICdkeW5hbW9kYjpTY2FuJyxcbiAgICAgICAgICAgICAgJ2Nsb3Vkd2F0Y2g6R2V0KicsXG4gICAgICAgICAgICAgICdjbG91ZHdhdGNoOkxpc3QqJyxcbiAgICAgICAgICAgICAgJ2Nsb3Vkd2F0Y2g6RGVzY3JpYmUqJyxcbiAgICAgICAgICAgICAgJ2xvZ3M6R2V0KicsXG4gICAgICAgICAgICAgICdsb2dzOkRlc2NyaWJlKicsXG4gICAgICAgICAgICAgICdsb2dzOkZpbHRlckxvZ0V2ZW50cycsXG4gICAgICAgICAgICAgICdzdHM6R2V0Q2FsbGVySWRlbnRpdHknLFxuICAgICAgICAgICAgXSxcbiAgICAgICAgICAgIFJlc291cmNlOiAnKicsXG4gICAgICAgICAgfSxcbiAgICAgICAgXSxcbiAgICAgIH0sXG4gICAgfSk7XG5cbiAgICAvLyBOb3RlOiBQb2xpY3kgYXR0YWNobWVudHMgYXJlIGhhbmRsZWQgdmlhIHRhcmdldElkcyBwcm9wZXJ0eSBvbiBDZm5Qb2xpY3lcbiAgICAvLyBUaGlzIGVuc3VyZXMgcG9saWNpZXMgYXJlIGF0dGFjaGVkIGR1cmluZyBjcmVhdGlvblxuXG4gICAgLy8gT3V0cHV0IE9VIElEc1xuICAgIG5ldyBjZGsuQ2ZuT3V0cHV0KHRoaXMsICdTYW5kYm94T1VJZCcsIHtcbiAgICAgIHZhbHVlOiB0aGlzLnNhbmRib3hPVS5hdHRySWQsXG4gICAgICBkZXNjcmlwdGlvbjogJ0lEIG9mIHRoZSBTYW5kYm94IE9yZ2FuaXphdGlvbmFsIFVuaXQnLFxuICAgICAgZXhwb3J0TmFtZTogJ1NhbmRib3hPVUlkJyxcbiAgICB9KTtcblxuICAgIG5ldyBjZGsuQ2ZuT3V0cHV0KHRoaXMsICdTdXNwZW5kZWRPVUlkJywge1xuICAgICAgdmFsdWU6IHRoaXMuc3VzcGVuZGVkT1UuYXR0cklkLFxuICAgICAgZGVzY3JpcHRpb246ICdJRCBvZiB0aGUgU3VzcGVuZGVkIE9yZ2FuaXphdGlvbmFsIFVuaXQnLFxuICAgICAgZXhwb3J0TmFtZTogJ1N1c3BlbmRlZE9VSWQnLFxuICAgIH0pO1xuXG4gICAgbmV3IGNkay5DZm5PdXRwdXQodGhpcywgJ0Jhc2VsaW5lU0NQSWQnLCB7XG4gICAgICB2YWx1ZTogdGhpcy5iYXNlbGluZVNDUC5hdHRySWQsXG4gICAgICBkZXNjcmlwdGlvbjogJ0lEIG9mIHRoZSBiYXNlbGluZSBTZXJ2aWNlIENvbnRyb2wgUG9saWN5JyxcbiAgICAgIGV4cG9ydE5hbWU6ICdTYW5kYm94QmFzZWxpbmVTQ1BJZCcsXG4gICAgfSk7XG5cbiAgICBuZXcgY2RrLkNmbk91dHB1dCh0aGlzLCAnU3VzcGVuZGVkU0NQSWQnLCB7XG4gICAgICB2YWx1ZTogdGhpcy5zdXNwZW5kZWRTQ1AuYXR0cklkLFxuICAgICAgZGVzY3JpcHRpb246ICdJRCBvZiB0aGUgc3VzcGVuZGVkIFNlcnZpY2UgQ29udHJvbCBQb2xpY3knLFxuICAgICAgZXhwb3J0TmFtZTogJ1NhbmRib3hTdXNwZW5kZWRTQ1BJZCcsXG4gICAgfSk7XG4gIH1cbn1cbiJdfQ==