import { SandboxConfiguration, SandboxStatus } from './types';

/**
 * Repository interface for sandbox persistence operations.
 * Provides abstraction over storage implementation.
 * 
 * Requirements: 2.4, 6.1
 */
export interface SandboxRepository {
  /**
   * Save a sandbox configuration to storage.
   * Creates a new record or overwrites existing one.
   */
  saveSandbox(config: SandboxConfiguration): Promise<void>;

  /**
   * Retrieve a sandbox configuration by its ID.
   * Returns undefined if not found.
   */
  getSandbox(sandboxId: string): Promise<SandboxConfiguration | undefined>;

  /**
   * Update specific fields of a sandbox configuration.
   * Only updates the provided fields, preserving others.
   */
  updateSandbox(sandboxId: string, updates: Partial<SandboxConfiguration>): Promise<void>;

  /**
   * Query sandboxes by owner ID, optionally filtered by status.
   */
  querySandboxesByOwner(ownerId: string, status?: SandboxStatus): Promise<SandboxConfiguration[]>;

  /**
   * Query sandboxes by status, optionally filtered by lease expiration.
   */
  querySandboxesByStatus(status: SandboxStatus, beforeExpiration?: Date): Promise<SandboxConfiguration[]>;
}

/**
 * In-memory implementation of SandboxRepository for testing purposes.
 * Stores sandbox configurations in a Map.
 */
export class InMemorySandboxRepository implements SandboxRepository {
  private storage: Map<string, SandboxConfiguration> = new Map();

  async saveSandbox(config: SandboxConfiguration): Promise<void> {
    // Store a deep copy to prevent external mutations
    this.storage.set(config.sandboxId, this.deepCopy(config));
  }


  async getSandbox(sandboxId: string): Promise<SandboxConfiguration | undefined> {
    const config = this.storage.get(sandboxId);
    return config ? this.deepCopy(config) : undefined;
  }

  async updateSandbox(sandboxId: string, updates: Partial<SandboxConfiguration>): Promise<void> {
    const existing = this.storage.get(sandboxId);
    if (!existing) {
      throw new Error(`Sandbox not found: ${sandboxId}`);
    }
    
    const updated: SandboxConfiguration = {
      ...existing,
      ...updates,
      updatedAt: new Date(),
    };
    this.storage.set(sandboxId, updated);
  }

  async querySandboxesByOwner(ownerId: string, status?: SandboxStatus): Promise<SandboxConfiguration[]> {
    const results: SandboxConfiguration[] = [];
    
    for (const config of this.storage.values()) {
      if (config.ownerId === ownerId) {
        if (status === undefined || config.status === status) {
          results.push(this.deepCopy(config));
        }
      }
    }
    
    return results;
  }

  async querySandboxesByStatus(status: SandboxStatus, beforeExpiration?: Date): Promise<SandboxConfiguration[]> {
    const results: SandboxConfiguration[] = [];
    
    for (const config of this.storage.values()) {
      if (config.status === status) {
        if (beforeExpiration === undefined || config.leaseExpirationDate <= beforeExpiration) {
          results.push(this.deepCopy(config));
        }
      }
    }
    
    // Sort by lease expiration date
    results.sort((a, b) => a.leaseExpirationDate.getTime() - b.leaseExpirationDate.getTime());
    
    return results;
  }

  /**
   * Clear all stored sandboxes (useful for test cleanup)
   */
  clear(): void {
    this.storage.clear();
  }

  /**
   * Get all stored sandboxes (useful for testing)
   */
  getAll(): SandboxConfiguration[] {
    return Array.from(this.storage.values()).map(c => this.deepCopy(c));
  }

  private deepCopy(config: SandboxConfiguration): SandboxConfiguration {
    return {
      ...config,
      leaseExpirationDate: new Date(config.leaseExpirationDate.getTime()),
      createdAt: new Date(config.createdAt.getTime()),
      updatedAt: new Date(config.updatedAt.getTime()),
      guardrailPolicyIds: [...config.guardrailPolicyIds],
    };
  }
}
