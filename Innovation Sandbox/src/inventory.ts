/**
 * Inventory service for querying and filtering sandbox configurations
 */

import {
  SandboxConfiguration,
  SandboxQuery,
  SandboxInventory,
  SandboxRecord,
} from './types';

/**
 * Converts a SandboxConfiguration to a SandboxRecord for inventory display
 * Ensures all required display fields are included
 */
export function toSandboxRecord(config: SandboxConfiguration): SandboxRecord {
  return {
    sandboxId: config.sandboxId,
    accountId: config.accountId,
    ownerId: config.ownerId,
    ownerEmail: config.ownerEmail,
    projectName: config.projectName,
    budgetLimit: config.budgetLimit,
    currentSpend: config.currentSpend,
    leaseExpirationDate: config.leaseExpirationDate,
    status: config.status,
    createdAt: config.createdAt,
  };
}

/**
 * Checks if a sandbox configuration matches the given query filters
 */
export function matchesQuery(
  config: SandboxConfiguration,
  query: SandboxQuery
): boolean {
  // Filter by status if specified
  if (query.status !== undefined && config.status !== query.status) {
    return false;
  }

  // Filter by ownerId if specified
  if (query.ownerId !== undefined && config.ownerId !== query.ownerId) {
    return false;
  }

  // Filter by createdAfter if specified
  if (query.createdAfter !== undefined && config.createdAt < query.createdAfter) {
    return false;
  }

  // Filter by createdBefore if specified
  if (query.createdBefore !== undefined && config.createdAt > query.createdBefore) {
    return false;
  }

  return true;
}

/**
 * Queries sandbox configurations and returns filtered inventory
 * 
 * @param sandboxes - Array of sandbox configurations to query
 * @param query - Query parameters for filtering
 * @returns SandboxInventory with matching sandboxes and count
 * 
 * Requirements: 6.1, 6.2, 6.4
 */
export function querySandboxes(
  sandboxes: SandboxConfiguration[],
  query: SandboxQuery = {}
): SandboxInventory {
  // Filter sandboxes based on query criteria
  const matchingSandboxes = sandboxes.filter((sandbox) =>
    matchesQuery(sandbox, query)
  );

  // Convert to SandboxRecord format with all required display fields
  const records = matchingSandboxes.map(toSandboxRecord);

  return {
    sandboxes: records,
    totalCount: records.length,
  };
}
