/**
 * Sandbox Provisioning Service
 * Requirements: 1.1, 1.2, 1.3, 1.5
 */

import { randomUUID } from 'crypto';
import {
  ProvisionRequest,
  ProvisionResult,
  SandboxConfiguration,
  SandboxStatus
} from './types';
import { validateProvisionRequest, ValidationResult } from './validation';

/**
 * Default guardrail policy IDs applied to all sandbox accounts
 * These SCPs restrict high-risk services and actions
 */
const DEFAULT_GUARDRAIL_POLICY_IDS = [
  'scp-sandbox-baseline',
  'scp-deny-high-risk-services',
  'scp-enforce-region-restrictions'
];

/**
 * Result of a provisioning operation - either success or validation failure
 */
export type ProvisioningResult =
  | { success: true; result: ProvisionResult }
  | { success: false; validation: ValidationResult };

/**
 * Generates a 12-digit AWS account ID placeholder
 * In production, this would be returned by AWS Organizations CreateAccount API
 */
function generateAccountId(): string {
  // Generate a random 12-digit number as string
  const min = 100000000000;
  const max = 999999999999;
  return String(Math.floor(Math.random() * (max - min + 1)) + min);
}

/**
 * Calculates the lease expiration date from current time plus duration in days
 * 
 * @param leaseDurationDays - Number of days for the lease
 * @param currentTime - Optional current time for testing (defaults to now)
 * @returns Date representing the lease expiration
 */
export function calculateLeaseExpiration(
  leaseDurationDays: number,
  currentTime: Date = new Date()
): Date {
  const expiration = new Date(currentTime);
  expiration.setDate(expiration.getDate() + leaseDurationDays);
  return expiration;
}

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
export function provisionSandbox(
  request: ProvisionRequest,
  currentTime: Date = new Date()
): ProvisioningResult {
  // Step 1: Validate request against policies
  const validation = validateProvisionRequest(request);
  if (!validation.valid) {
    return { success: false, validation };
  }

  // Step 2: Generate UUID for sandboxId
  const sandboxId = randomUUID();

  // Generate account ID (in production, this comes from AWS Organizations)
  const accountId = generateAccountId();

  // Step 3: Calculate leaseExpirationDate
  const leaseExpirationDate = calculateLeaseExpiration(
    request.leaseDurationDays,
    currentTime
  );

  // Step 4 & 5: Create configuration with PENDING status and default guardrails
  const configuration: SandboxConfiguration = {
    sandboxId,
    accountId,
    ownerId: request.requesterId,
    ownerEmail: request.requesterEmail,
    projectName: request.projectName,
    budgetLimit: request.budgetLimit,
    currentSpend: 0,
    leaseExpirationDate,
    status: SandboxStatus.PENDING,
    guardrailPolicyIds: [...DEFAULT_GUARDRAIL_POLICY_IDS],
    extensionCount: 0,
    createdAt: currentTime,
    updatedAt: currentTime
  };

  // Step 6: Return ProvisionResult
  const result: ProvisionResult = {
    sandboxId,
    accountId,
    status: SandboxStatus.PENDING,
    accessUrl: `https://signin.aws.amazon.com/switchrole?account=${accountId}&roleName=SandboxUser`,
    configuration
  };

  return { success: true, result };
}

/**
 * Gets the default guardrail policy IDs
 * Useful for testing and configuration
 */
export function getDefaultGuardrailPolicyIds(): string[] {
  return [...DEFAULT_GUARDRAIL_POLICY_IDS];
}
