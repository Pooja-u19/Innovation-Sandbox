/**
 * Sandbox Provisioning Service
 * Requirements: 1.1, 1.2, 1.3, 1.5
 */
import { ProvisionRequest, ProvisionResult } from './types';
import { ValidationResult } from './validation';
/**
 * Result of a provisioning operation - either success or validation failure
 */
export type ProvisioningResult = {
    success: true;
    result: ProvisionResult;
} | {
    success: false;
    validation: ValidationResult;
};
/**
 * Calculates the lease expiration date from current time plus duration in days
 *
 * @param leaseDurationDays - Number of days for the lease
 * @param currentTime - Optional current time for testing (defaults to now)
 * @returns Date representing the lease expiration
 */
export declare function calculateLeaseExpiration(leaseDurationDays: number, currentTime?: Date): Date;
/**
 * Provisions a new sandbox account.
 *
 * Workflow:
 * 1. Validate request against policies
 * 2. Generate UUID for sandboxId
 * 3. Calculate leaseExpirationDate from current time + leaseDurationDays
 * 4. Set initial status to PENDING
 * 5. Assign default guardrail policy IDs
 * 6. Return ProvisionResult with complete SandboxConfiguration
 *
 * Requirements: 1.1, 1.2, 1.3, 1.5
 *
 * @param request - The provision request containing user and sandbox parameters
 * @param currentTime - Optional current time for testing (defaults to now)
 * @returns ProvisioningResult - either success with result or failure with validation errors
 */
export declare function provisionSandbox(request: ProvisionRequest, currentTime?: Date): ProvisioningResult;
/**
 * Gets the default guardrail policy IDs
 * Useful for testing and configuration
 */
export declare function getDefaultGuardrailPolicyIds(): string[];
