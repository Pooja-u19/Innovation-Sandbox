/**
 * Lease evaluation and extension logic for the Innovation Sandbox system
 * Requirements: 4.1, 4.5, 5.1, 5.2, 5.3
 */

import { SandboxConfiguration, SandboxStatus } from './types';

/**
 * Result of lease evaluation
 */
export enum LeaseEvaluationResult {
  OK = 'OK',
  CLEANUP_REQUIRED = 'CLEANUP_REQUIRED',
  REMINDER_REQUIRED = 'REMINDER_REQUIRED'
}

/**
 * Result of a lease extension operation
 */
export type LeaseExtensionResult =
  | { success: true; configuration: SandboxConfiguration }
  | { success: false; error: string };

/**
 * Default maximum number of extensions allowed
 */
export const DEFAULT_MAX_EXTENSIONS = 3;

/**
 * Number of days before expiration to trigger a reminder
 */
const REMINDER_DAYS_THRESHOLD = 7;

/**
 * Milliseconds in a day
 */
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Evaluates the lease status of a sandbox configuration.
 * 
 * Returns:
 * - CLEANUP_REQUIRED: when lease expired and status is ACTIVE
 * - REMINDER_REQUIRED: when lease within 7 days and status is ACTIVE
 * - OK: otherwise
 * 
 * Requirements: 4.1, 4.5
 * 
 * @param config - The SandboxConfiguration to evaluate
 * @param currentTime - The current time to compare against lease expiration
 * @returns LeaseEvaluationResult indicating the lease status
 */
export function evaluateLease(
  config: SandboxConfiguration,
  currentTime: Date
): LeaseEvaluationResult {
  // Only evaluate active sandboxes
  if (config.status !== SandboxStatus.ACTIVE) {
    return LeaseEvaluationResult.OK;
  }

  const expirationTime = config.leaseExpirationDate.getTime();
  const currentTimeMs = currentTime.getTime();

  // Check if lease has expired
  if (currentTimeMs >= expirationTime) {
    return LeaseEvaluationResult.CLEANUP_REQUIRED;
  }

  // Check if lease is within 7 days of expiration
  const daysUntilExpiration = (expirationTime - currentTimeMs) / MS_PER_DAY;
  if (daysUntilExpiration <= REMINDER_DAYS_THRESHOLD) {
    return LeaseEvaluationResult.REMINDER_REQUIRED;
  }

  return LeaseEvaluationResult.OK;
}

/**
 * Extends the lease of a sandbox configuration by the specified number of days.
 * 
 * Validates that:
 * - extensionCount < maximum allowed extensions (configurable, default 3)
 * - extensionDays is a positive integer
 * 
 * If valid, calculates new leaseExpirationDate = current expiration + extension days
 * and increments extensionCount.
 * 
 * Requirements: 5.1, 5.2, 5.3
 * 
 * @param config - The SandboxConfiguration to extend
 * @param extensionDays - Number of days to extend the lease
 * @param maxExtensions - Maximum number of extensions allowed (default: 3)
 * @returns LeaseExtensionResult with updated configuration or rejection error
 */
export function extendLease(
  config: SandboxConfiguration,
  extensionDays: number,
  maxExtensions: number = DEFAULT_MAX_EXTENSIONS
): LeaseExtensionResult {
  // Validate extension count against maximum allowed
  if (config.extensionCount >= maxExtensions) {
    return {
      success: false,
      error: `Extension limit reached. Maximum allowed extensions: ${maxExtensions}, current count: ${config.extensionCount}`
    };
  }

  // Validate extensionDays is a positive integer
  if (!Number.isInteger(extensionDays) || extensionDays <= 0) {
    return {
      success: false,
      error: `Extension days must be a positive integer. Received: ${extensionDays}`
    };
  }

  // Calculate new lease expiration date
  const currentExpirationMs = config.leaseExpirationDate.getTime();
  const extensionMs = extensionDays * MS_PER_DAY;
  const newExpirationDate = new Date(currentExpirationMs + extensionMs);

  // Create updated configuration
  const updatedConfig: SandboxConfiguration = {
    ...config,
    leaseExpirationDate: newExpirationDate,
    extensionCount: config.extensionCount + 1,
    updatedAt: new Date()
  };

  return {
    success: true,
    configuration: updatedConfig
  };
}
