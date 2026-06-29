/**
 * Request validation for the Innovation Sandbox system
 * Requirements: 1.4
 */
import { ProvisionRequest } from './types';
/**
 * Result of a validation operation
 */
export interface ValidationResult {
    valid: boolean;
    errors: Record<string, string>;
}
/**
 * Validates a ProvisionRequest against organizational policies.
 *
 * Validation rules:
 * - requesterId: must be a non-empty string
 * - requesterEmail: must match email format
 * - projectName: must be non-empty and <= 100 characters
 * - budgetLimit: must be a positive integer
 * - leaseDurationDays: must be a positive integer
 *
 * Requirements: 1.4
 *
 * @param request - The ProvisionRequest to validate
 * @returns ValidationResult with valid flag and field-specific errors
 */
export declare function validateProvisionRequest(request: ProvisionRequest): ValidationResult;
