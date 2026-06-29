/**
 * Serialization and deserialization for SandboxConfiguration
 * Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 8.1, 8.2, 8.3
 */

import { SandboxConfiguration, SandboxStatus } from './types';

/**
 * Result of a serialization or deserialization operation
 */
export type SerializationResult<T> = 
  | { success: true; value: T }
  | { success: false; error: string };

/**
 * JSON representation of SandboxConfiguration for serialization
 */
interface SandboxConfigurationJSON {
  sandboxId: string;
  accountId: string;
  ownerId: string;
  ownerEmail: string;
  projectName: string;
  budgetLimit: number;
  currentSpend: number;
  leaseExpirationDate: string;
  status: string;
  guardrailPolicyIds: string[];
  extensionCount: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Required fields for SandboxConfiguration
 */
const REQUIRED_FIELDS: (keyof SandboxConfigurationJSON)[] = [
  'sandboxId',
  'accountId',
  'ownerId',
  'ownerEmail',
  'projectName',
  'budgetLimit',
  'currentSpend',
  'leaseExpirationDate',
  'status',
  'guardrailPolicyIds',
  'extensionCount',
  'createdAt',
  'updatedAt'
];

/**
 * Valid SandboxStatus values
 */
const VALID_STATUSES = Object.values(SandboxStatus);


/**
 * Serializes a SandboxConfiguration to a JSON string.
 * Handles Date serialization to ISO 8601 format.
 * 
 * Requirements: 7.1, 7.3, 8.1
 * 
 * @param config - The SandboxConfiguration to serialize
 * @returns JSON string representation of the configuration
 */
export function serialize(config: SandboxConfiguration): string {
  const json: SandboxConfigurationJSON = {
    sandboxId: config.sandboxId,
    accountId: config.accountId,
    ownerId: config.ownerId,
    ownerEmail: config.ownerEmail,
    projectName: config.projectName,
    budgetLimit: config.budgetLimit,
    currentSpend: config.currentSpend,
    leaseExpirationDate: config.leaseExpirationDate.toISOString(),
    status: config.status,
    guardrailPolicyIds: config.guardrailPolicyIds,
    extensionCount: config.extensionCount,
    createdAt: config.createdAt.toISOString(),
    updatedAt: config.updatedAt.toISOString()
  };
  
  return JSON.stringify(json);
}

/**
 * Validates that a value is a non-empty string
 */
function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/**
 * Validates that a value is a valid ISO 8601 date string
 */
function isValidDateString(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const date = new Date(value);
  return !isNaN(date.getTime());
}

/**
 * Validates that a value is a number
 */
function isNumber(value: unknown): value is number {
  return typeof value === 'number' && !isNaN(value);
}

/**
 * Validates that a value is a non-negative integer
 */
function isNonNegativeInteger(value: unknown): boolean {
  return isNumber(value) && Number.isInteger(value) && value >= 0;
}

/**
 * Validates that a value is a positive integer
 */
function isPositiveInteger(value: unknown): boolean {
  return isNumber(value) && Number.isInteger(value) && value > 0;
}

/**
 * Validates that a value is a non-negative number
 */
function isNonNegativeNumber(value: unknown): boolean {
  return isNumber(value) && value >= 0;
}

/**
 * Validates that a value is an array of strings
 */
function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string');
}

/**
 * Validates that a value is a valid SandboxStatus
 */
function isValidStatus(value: unknown): value is SandboxStatus {
  return typeof value === 'string' && VALID_STATUSES.includes(value as SandboxStatus);
}


/**
 * Deserializes a JSON string to a SandboxConfiguration.
 * Validates all required fields are present and correctly typed.
 * Returns descriptive error on validation failure.
 * 
 * Requirements: 7.2, 7.4, 7.5, 8.2
 * 
 * @param json - The JSON string to deserialize
 * @returns SerializationResult containing either the parsed configuration or an error
 */
export function deserialize(json: string): SerializationResult<SandboxConfiguration> {
  // Parse JSON
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (e) {
    return { success: false, error: 'Invalid JSON: failed to parse input' };
  }

  // Validate it's an object
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { success: false, error: 'Invalid JSON: expected an object' };
  }

  const obj = parsed as Record<string, unknown>;

  // Check for missing required fields
  for (const field of REQUIRED_FIELDS) {
    if (!(field in obj)) {
      return { success: false, error: `Missing required field: ${field}` };
    }
  }

  // Validate sandboxId
  if (!isNonEmptyString(obj.sandboxId)) {
    return { success: false, error: 'Invalid field type: sandboxId must be a non-empty string' };
  }

  // Validate accountId
  if (!isNonEmptyString(obj.accountId)) {
    return { success: false, error: 'Invalid field type: accountId must be a non-empty string' };
  }

  // Validate ownerId
  if (!isNonEmptyString(obj.ownerId)) {
    return { success: false, error: 'Invalid field type: ownerId must be a non-empty string' };
  }

  // Validate ownerEmail
  if (!isNonEmptyString(obj.ownerEmail)) {
    return { success: false, error: 'Invalid field type: ownerEmail must be a non-empty string' };
  }

  // Validate projectName
  if (!isNonEmptyString(obj.projectName)) {
    return { success: false, error: 'Invalid field type: projectName must be a non-empty string' };
  }

  // Validate budgetLimit
  if (!isPositiveInteger(obj.budgetLimit)) {
    return { success: false, error: 'Invalid field type: budgetLimit must be a positive integer' };
  }

  // Validate currentSpend
  if (!isNonNegativeNumber(obj.currentSpend)) {
    return { success: false, error: 'Invalid field type: currentSpend must be a non-negative number' };
  }

  // Validate leaseExpirationDate
  if (!isValidDateString(obj.leaseExpirationDate)) {
    return { success: false, error: 'Invalid field type: leaseExpirationDate must be a valid ISO 8601 date string' };
  }

  // Validate status
  if (!isValidStatus(obj.status)) {
    return { success: false, error: `Invalid field type: status must be one of ${VALID_STATUSES.join(', ')}` };
  }

  // Validate guardrailPolicyIds
  if (!isStringArray(obj.guardrailPolicyIds)) {
    return { success: false, error: 'Invalid field type: guardrailPolicyIds must be an array of strings' };
  }

  // Validate extensionCount
  if (!isNonNegativeInteger(obj.extensionCount)) {
    return { success: false, error: 'Invalid field type: extensionCount must be a non-negative integer' };
  }

  // Validate createdAt
  if (!isValidDateString(obj.createdAt)) {
    return { success: false, error: 'Invalid field type: createdAt must be a valid ISO 8601 date string' };
  }

  // Validate updatedAt
  if (!isValidDateString(obj.updatedAt)) {
    return { success: false, error: 'Invalid field type: updatedAt must be a valid ISO 8601 date string' };
  }

  // Build the configuration object
  const config: SandboxConfiguration = {
    sandboxId: obj.sandboxId as string,
    accountId: obj.accountId as string,
    ownerId: obj.ownerId as string,
    ownerEmail: obj.ownerEmail as string,
    projectName: obj.projectName as string,
    budgetLimit: obj.budgetLimit as number,
    currentSpend: obj.currentSpend as number,
    leaseExpirationDate: new Date(obj.leaseExpirationDate as string),
    status: obj.status as SandboxStatus,
    guardrailPolicyIds: obj.guardrailPolicyIds as string[],
    extensionCount: obj.extensionCount as number,
    createdAt: new Date(obj.createdAt as string),
    updatedAt: new Date(obj.updatedAt as string)
  };

  return { success: true, value: config };
}
