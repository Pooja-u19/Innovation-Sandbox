import {
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
  UpdateItemCommand,
  QueryCommand,
  AttributeValue,
} from '@aws-sdk/client-dynamodb';
import { SandboxConfiguration, SandboxStatus } from './types';
import { SandboxRepository } from './repository';

/**
 * DynamoDB table and index names - runtime constants
 * These must match the values in infrastructure/dynamodb-stack.ts
 */
const DEFAULT_TABLE_NAME = 'SandboxState';
const DEFAULT_OWNER_INDEX = 'OwnerIndex';
const DEFAULT_STATUS_INDEX = 'StatusIndex';

/**
 * DynamoDB implementation of SandboxRepository.
 * Uses AWS SDK v3 for DynamoDB operations.
 * 
 * Requirements: 2.4, 6.1
 */
export class DynamoDBSandboxRepository implements SandboxRepository {
  private client: DynamoDBClient;
  private tableName: string;

  constructor(client?: DynamoDBClient, tableName?: string) {
    this.client = client ?? new DynamoDBClient({});
    this.tableName = tableName ?? process.env.SANDBOX_TABLE_NAME ?? DEFAULT_TABLE_NAME;
  }

  async saveSandbox(config: SandboxConfiguration): Promise<void> {
    const item = this.toAttributeMap(config);
    
    await this.client.send(new PutItemCommand({
      TableName: this.tableName,
      Item: item,
    }));
  }

  async getSandbox(sandboxId: string): Promise<SandboxConfiguration | undefined> {
    const result = await this.client.send(new GetItemCommand({
      TableName: this.tableName,
      Key: {
        sandboxId: { S: sandboxId },
      },
    }));

    if (!result.Item) {
      return undefined;
    }

    return this.fromAttributeMap(result.Item);
  }


  async updateSandbox(sandboxId: string, updates: Partial<SandboxConfiguration>): Promise<void> {
    const updateExpressions: string[] = [];
    const expressionAttributeNames: Record<string, string> = {};
    const expressionAttributeValues: Record<string, AttributeValue> = {};

    // Always update updatedAt
    updates.updatedAt = new Date();

    for (const [key, value] of Object.entries(updates)) {
      if (key === 'sandboxId') continue; // Skip partition key
      
      const attrName = `#${key}`;
      const attrValue = `:${key}`;
      
      updateExpressions.push(`${attrName} = ${attrValue}`);
      expressionAttributeNames[attrName] = key;
      expressionAttributeValues[attrValue] = this.toAttributeValue(key, value);
    }

    if (updateExpressions.length === 0) {
      return;
    }

    await this.client.send(new UpdateItemCommand({
      TableName: this.tableName,
      Key: {
        sandboxId: { S: sandboxId },
      },
      UpdateExpression: `SET ${updateExpressions.join(', ')}`,
      ExpressionAttributeNames: expressionAttributeNames,
      ExpressionAttributeValues: expressionAttributeValues,
    }));
  }

  async querySandboxesByOwner(ownerId: string, status?: SandboxStatus): Promise<SandboxConfiguration[]> {
    const keyConditionExpression = status
      ? 'ownerId = :ownerId AND #status = :status'
      : 'ownerId = :ownerId';

    const expressionAttributeValues: Record<string, AttributeValue> = {
      ':ownerId': { S: ownerId },
    };

    const expressionAttributeNames: Record<string, string> = {};

    if (status) {
      expressionAttributeValues[':status'] = { S: status };
      expressionAttributeNames['#status'] = 'status';
    }

    const result = await this.client.send(new QueryCommand({
      TableName: this.tableName,
      IndexName: DEFAULT_OWNER_INDEX,
      KeyConditionExpression: keyConditionExpression,
      ExpressionAttributeValues: expressionAttributeValues,
      ...(Object.keys(expressionAttributeNames).length > 0 && { ExpressionAttributeNames: expressionAttributeNames }),
    }));

    return (result.Items ?? []).map(item => this.fromAttributeMap(item));
  }


  async querySandboxesByStatus(status: SandboxStatus, beforeExpiration?: Date): Promise<SandboxConfiguration[]> {
    const keyConditionExpression = beforeExpiration
      ? '#status = :status AND leaseExpirationDate <= :expiration'
      : '#status = :status';

    const expressionAttributeValues: Record<string, AttributeValue> = {
      ':status': { S: status },
    };

    if (beforeExpiration) {
      expressionAttributeValues[':expiration'] = { S: beforeExpiration.toISOString() };
    }

    const result = await this.client.send(new QueryCommand({
      TableName: this.tableName,
      IndexName: DEFAULT_STATUS_INDEX,
      KeyConditionExpression: keyConditionExpression,
      ExpressionAttributeNames: {
        '#status': 'status',
      },
      ExpressionAttributeValues: expressionAttributeValues,
    }));

    return (result.Items ?? []).map(item => this.fromAttributeMap(item));
  }

  private toAttributeMap(config: SandboxConfiguration): Record<string, AttributeValue> {
    return {
      sandboxId: { S: config.sandboxId },
      accountId: { S: config.accountId },
      ownerId: { S: config.ownerId },
      ownerEmail: { S: config.ownerEmail },
      projectName: { S: config.projectName },
      budgetLimit: { N: config.budgetLimit.toString() },
      currentSpend: { N: config.currentSpend.toString() },
      leaseExpirationDate: { S: config.leaseExpirationDate.toISOString() },
      status: { S: config.status },
      guardrailPolicyIds: { L: config.guardrailPolicyIds.map(id => ({ S: id })) },
      extensionCount: { N: config.extensionCount.toString() },
      createdAt: { S: config.createdAt.toISOString() },
      updatedAt: { S: config.updatedAt.toISOString() },
    };
  }

  private fromAttributeMap(item: Record<string, AttributeValue>): SandboxConfiguration {
    return {
      sandboxId: item.sandboxId.S!,
      accountId: item.accountId.S!,
      ownerId: item.ownerId.S!,
      ownerEmail: item.ownerEmail.S!,
      projectName: item.projectName.S!,
      budgetLimit: parseInt(item.budgetLimit.N!, 10),
      currentSpend: parseFloat(item.currentSpend.N!),
      leaseExpirationDate: new Date(item.leaseExpirationDate.S!),
      status: item.status.S! as SandboxStatus,
      guardrailPolicyIds: (item.guardrailPolicyIds.L ?? []).map(v => v.S!),
      extensionCount: parseInt(item.extensionCount.N!, 10),
      createdAt: new Date(item.createdAt.S!),
      updatedAt: new Date(item.updatedAt.S!),
    };
  }

  private toAttributeValue(key: string, value: unknown): AttributeValue {
    if (value instanceof Date) {
      return { S: value.toISOString() };
    }
    if (typeof value === 'number') {
      return { N: value.toString() };
    }
    if (typeof value === 'string') {
      return { S: value };
    }
    if (Array.isArray(value)) {
      return { L: value.map(v => ({ S: String(v) })) };
    }
    return { S: String(value) };
  }
}
