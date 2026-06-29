import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import { Construct } from 'constructs';

/**
 * CDK Stack for DynamoDB table definition for the Innovation Sandbox system.
 * Defines the SandboxState table with required GSIs for querying.
 * 
 * Requirements: 6.1, 6.3
 */
export class SandboxDynamoDBStack extends cdk.Stack {
  public readonly sandboxTable: dynamodb.Table;
  public readonly requestsTable: dynamodb.Table;
  public readonly settingsTable: dynamodb.Table;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // Define SandboxState table with sandboxId as partition key
    this.sandboxTable = new dynamodb.Table(this, 'SandboxState', {
      tableName: 'SandboxState',
      partitionKey: {
        name: 'sandboxId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      pointInTimeRecovery: true,
    });

    // GSI for ownerId with status as sort key
    // Enables querying sandboxes by owner and filtering by status
    this.sandboxTable.addGlobalSecondaryIndex({
      indexName: 'OwnerIndex',
      partitionKey: {
        name: 'ownerId',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'status',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GSI for status with leaseExpirationDate as sort key
    // Enables querying sandboxes by status and sorting by expiration
    this.sandboxTable.addGlobalSecondaryIndex({
      indexName: 'StatusIndex',
      partitionKey: {
        name: 'status',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'leaseExpirationDate',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });


    // GSI for accountId
    // Enables querying sandbox by AWS account ID
    this.sandboxTable.addGlobalSecondaryIndex({
      indexName: 'AccountIndex',
      partitionKey: {
        name: 'accountId',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // Sandbox Requests table for approval workflow
    this.requestsTable = new dynamodb.Table(this, 'SandboxRequests', {
      tableName: 'SandboxRequests',
      partitionKey: {
        name: 'requestId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // Settings table for domain allowlist and other config
    this.settingsTable = new dynamodb.Table(this, 'SandboxSettings', {
      tableName: 'SandboxSettings',
      partitionKey: {
        name: 'settingKey',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // GSI for requester
    this.requestsTable.addGlobalSecondaryIndex({
      indexName: 'RequesterIndex',
      partitionKey: {
        name: 'requesterId',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'createdAt',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GSI for status (to query pending requests)
    this.requestsTable.addGlobalSecondaryIndex({
      indexName: 'StatusIndex',
      partitionKey: {
        name: 'status',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'createdAt',
        type: dynamodb.AttributeType.STRING,
      },
      projectionType: dynamodb.ProjectionType.ALL,
    });
  }
}

/**
 * Table attribute names for use in repository operations
 */
export const TABLE_NAME = 'SandboxState';
export const OWNER_INDEX = 'OwnerIndex';
export const STATUS_INDEX = 'StatusIndex';
export const ACCOUNT_INDEX = 'AccountIndex';
