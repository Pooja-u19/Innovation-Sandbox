import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { SandboxConfiguration, SandboxStatus } from './types';
import { SandboxRepository } from './repository';
/**
 * DynamoDB implementation of SandboxRepository.
 * Uses AWS SDK v3 for DynamoDB operations.
 *
 * Requirements: 2.4, 6.1
 */
export declare class DynamoDBSandboxRepository implements SandboxRepository {
    private client;
    private tableName;
    constructor(client?: DynamoDBClient, tableName?: string);
    saveSandbox(config: SandboxConfiguration): Promise<void>;
    getSandbox(sandboxId: string): Promise<SandboxConfiguration | undefined>;
    updateSandbox(sandboxId: string, updates: Partial<SandboxConfiguration>): Promise<void>;
    querySandboxesByOwner(ownerId: string, status?: SandboxStatus): Promise<SandboxConfiguration[]>;
    querySandboxesByStatus(status: SandboxStatus, beforeExpiration?: Date): Promise<SandboxConfiguration[]>;
    private toAttributeMap;
    private fromAttributeMap;
    private toAttributeValue;
}
