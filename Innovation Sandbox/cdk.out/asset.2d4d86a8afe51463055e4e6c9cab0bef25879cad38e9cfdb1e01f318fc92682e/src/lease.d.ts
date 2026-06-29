/**
 * Lease evaluation and extension logic for the Innovation Sandbox system
 * Requirements: 4.1, 4.5, 5.1, 5.2, 5.3
 */
import { SandboxConfiguration } from './types';
/**
 * Result of lease evaluation
 */
export declare enum LeaseEvaluationResult {
    OK = "OK",
    CLEANUP_REQUIRED = "CLEANUP_REQUIRED",
    REMINDER_REQUIRED = "REMINDER_REQUIRED"
}
/**
 * Result of a lease extension operation
 */
export type LeaseExtensionResult = {
    success: true;
    configuration: SandboxConfiguration;
} | {
    success: false;
    error: string;
};
/**
 * Default maximum number of extensions allowed
 */
export declare const DEFAULT_MAX_EXTENSIONS = 3;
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
export declare function evaluateLease(config: SandboxConfiguration, currentTime: Date): LeaseEvaluationResult;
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
export declare function extendLease(config: SandboxConfiguration, extensionDays: number, maxExtensions?: number): LeaseExtensionResult;
