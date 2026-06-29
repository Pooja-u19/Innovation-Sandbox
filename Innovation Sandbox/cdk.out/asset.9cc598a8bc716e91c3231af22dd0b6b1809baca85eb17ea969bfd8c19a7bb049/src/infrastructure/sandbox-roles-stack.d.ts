/**
 * CDK Stack for Sandbox IAM Roles
 *
 * Creates restricted IAM roles that simulate sandbox access within the management account.
 * Each sandbox gets a dedicated role with limited permissions.
 */
import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';
export interface SandboxRolesStackProps extends cdk.StackProps {
    sandboxTable: dynamodb.ITable;
    cognitoUserPoolArn?: string;
}
export declare class SandboxRolesStack extends cdk.Stack {
    readonly sandboxRoleCreator: lambda.Function;
    constructor(scope: Construct, id: string, props: SandboxRolesStackProps);
}
