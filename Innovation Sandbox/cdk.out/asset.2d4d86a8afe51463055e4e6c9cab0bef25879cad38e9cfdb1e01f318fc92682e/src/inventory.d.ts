/**
 * Inventory service for querying and filtering sandbox configurations
 */
import { SandboxConfiguration, SandboxQuery, SandboxInventory, SandboxRecord } from './types';
/**
 * Converts a SandboxConfiguration to a SandboxRecord for inventory display
 * Ensures all required display fields are included
 */
export declare function toSandboxRecord(config: SandboxConfiguration): SandboxRecord;
/**
 * Checks if a sandbox configuration matches the given query filters
 */
export declare function matchesQuery(config: SandboxConfiguration, query: SandboxQuery): boolean;
/**
 * Queries sandbox configurations and returns filtered inventory
 *
 * @param sandboxes - Array of sandbox configurations to query
 * @param query - Query parameters for filtering
 * @returns SandboxInventory with matching sandboxes and count
 *
 * Requirements: 6.1, 6.2, 6.4
 */
export declare function querySandboxes(sandboxes: SandboxConfiguration[], query?: SandboxQuery): SandboxInventory;
