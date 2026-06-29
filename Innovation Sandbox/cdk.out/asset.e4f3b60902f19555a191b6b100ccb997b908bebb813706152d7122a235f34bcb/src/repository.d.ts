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
export declare class InMemorySandboxRepository implements SandboxRepository {
    private storage;
    saveSandbox(config: SandboxConfiguration): Promise<void>;
    getSandbox(sandboxId: string): Promise<SandboxConfiguration | undefined>;
    updateSandbox(sandboxId: string, updates: Partial<SandboxConfiguration>): Promise<void>;
    querySandboxesByOwner(ownerId: string, status?: SandboxStatus): Promise<SandboxConfiguration[]>;
    querySandboxesByStatus(status: SandboxStatus, beforeExpiration?: Date): Promise<SandboxConfiguration[]>;
    /**
     * Clear all stored sandboxes (useful for test cleanup)
     */
    clear(): void;
    /**
     * Get all stored sandboxes (useful for testing)
     */
    getAll(): SandboxConfiguration[];
    private deepCopy;
}
