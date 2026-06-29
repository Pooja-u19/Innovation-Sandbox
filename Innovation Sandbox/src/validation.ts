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
 * Email regex pattern for basic email format validation
 * Matches: local@domain.tld format
 */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Maximum allowed length for project name
 */
const MAX_PROJECT_NAME_LENGTH = 100;

/**
 * Validates that a value is a non-empty string
 */
function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Validates that a value is a positive integer
 */
function isPositiveInteger(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/**
 * Validates that a string matches email format
 */
function isValidEmail(value: string): boolean {
  return EMAIL_REGEX.test(value);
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
export function validateProvisionRequest(request: ProvisionRequest): ValidationResult {
  const errors: Record<string, string> = {};

  // Validate requesterId is non-empty string
  if (!isNonEmptyString(request.requesterId)) {
    errors.requesterId = 'requesterId must be a non-empty string';
  }

  // Validate requesterEmail matches email format
  if (!isNonEmptyString(request.requesterEmail)) {
    errors.requesterEmail = 'requesterEmail must be a non-empty string';
  } else if (!isValidEmail(request.requesterEmail)) {
    errors.requesterEmail = 'requesterEmail must be a valid email address';
  }

  // Validate projectName is non-empty and <= 100 chars
  if (!isNonEmptyString(request.projectName)) {
    errors.projectName = 'projectName must be a non-empty string';
  } else if (request.projectName.length > MAX_PROJECT_NAME_LENGTH) {
    errors.projectName = `projectName must be ${MAX_PROJECT_NAME_LENGTH} characters or less`;
  }

  // Validate budgetLimit is positive integer
  if (!isPositiveInteger(request.budgetLimit)) {
    errors.budgetLimit = 'budgetLimit must be a positive integer';
  }

  // Validate leaseDurationDays is positive integer
  if (!isPositiveInteger(request.leaseDurationDays)) {
    errors.leaseDurationDays = 'leaseDurationDays must be a positive integer';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors
  };
}
