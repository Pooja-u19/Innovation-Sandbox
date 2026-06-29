import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import { Construct } from 'constructs';
/**
 * CDK Stack for DynamoDB table definition for the Innovation Sandbox system.
 * Defines the SandboxState table with required GSIs for querying.
 *
 * Requirements: 6.1, 6.3
 */
export declare class SandboxDynamoDBStack extends cdk.Stack {
    readonly sandboxTable: dynamodb.Table;
    readonly requestsTable: dynamodb.Table;
    readonly settingsTable: dynamodb.Table;
    constructor(scope: Construct, id: string, props?: cdk.StackProps);
}
/**
 * Table attribute names for use in repository operations
 */
export declare const TABLE_NAME = "SandboxState";
export declare const OWNER_INDEX = "OwnerIndex";
export declare const STATUS_INDEX = "StatusIndex";
export declare const ACCOUNT_INDEX = "AccountIndex";
