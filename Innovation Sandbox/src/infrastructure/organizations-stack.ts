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

import * as cdk from 'aws-cdk-lib';
import * as organizations from 'aws-cdk-lib/aws-organizations';
import { Construct } from 'constructs';

export interface OrganizationsStackProps extends cdk.StackProps {
  /**
   * The root ID of the AWS Organization
   * Can be found in AWS Organizations console or via CLI
   */
  organizationRootId: string;
}

/**
 * CDK Stack that creates Organizational Units and Service Control Policies
 * for the Innovation Sandbox system.
 */
export class SandboxOrganizationsStack extends cdk.Stack {
  public readonly sandboxOU: organizations.CfnOrganizationalUnit;
  public readonly suspendedOU: organizations.CfnOrganizationalUnit;
  public readonly baselineSCP: organizations.CfnPolicy;
  public readonly suspendedSCP: organizations.CfnPolicy;

  constructor(scope: Construct, id: string, props: OrganizationsStackProps) {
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
