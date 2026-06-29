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
export declare class SandboxOrganizationsStack extends cdk.Stack {
    readonly sandboxOU: organizations.CfnOrganizationalUnit;
    readonly suspendedOU: organizations.CfnOrganizationalUnit;
    readonly baselineSCP: organizations.CfnPolicy;
    readonly suspendedSCP: organizations.CfnPolicy;
    constructor(scope: Construct, id: string, props: OrganizationsStackProps);
}
