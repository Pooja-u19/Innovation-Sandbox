/**
 * Property-based tests for Sandbox Provisioning
 * 
 * **Feature: innovation-sandbox, Property 1: Valid provisioning produces complete sandbox record**
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { ProvisionRequest, SandboxStatus } from '../../src/types';
import { provisionSandbox, getDefaultGuardrailPolicyIds } from '../../src/provisioning';

/**
 * UUID v4 regex pattern for validation
 */
const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Generator for valid ProvisionRequest objects
 */
const validProvisionRequestArb = (): fc.Arbitrary<ProvisionRequest> => {
  return fc.record({
    requesterId: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
    requesterEmail: fc.emailAddress(),
    projectName: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
    budgetLimit: fc.integer({ min: 1, max: 1000000 }),
    leaseDurationDays: fc.integer({ min: 1, max: 365 })
  });
};

/**
 * Generator for a fixed current time for deterministic testing
 */
const currentTimeArb = (): fc.Arbitrary<Date> => {
  return fc.date({
    min: new Date('2020-01-01'),
    max: new Date('2030-12-31')
  });
};

describe('Provisioning Property Tests', () => {
  /**
   * **Feature: innovation-sandbox, Property 1: Valid provisioning produces complete sandbox record**
   * 
   * *For any* valid provision request (with valid requester ID, email, project name, positive budget limit,
   * and positive lease duration), the provisioning function SHALL produce a sandbox configuration containing:
   * a valid UUID sandboxId, the requester as owner, the specified budget limit, a lease expiration date
   * equal to current time plus lease duration, PENDING or ACTIVE status, and non-empty guardrail policy IDs.
   * 
   * **Validates: Requirements 1.1, 1.2, 1.3, 1.5**
   */

  it('Property 1a: provisioning produces a valid UUID sandboxId', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        currentTimeArb(),
        (request, currentTime) => {
          const result = provisionSandbox(request, currentTime);

          expect(result.success).toBe(true);
          if (result.success) {
            expect(result.result.sandboxId).toMatch(UUID_V4_REGEX);
            expect(result.result.configuration.sandboxId).toMatch(UUID_V4_REGEX);
            expect(result.result.sandboxId).toBe(result.result.configuration.sandboxId);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 1b: provisioning sets requester as owner', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        currentTimeArb(),
        (request, currentTime) => {
          const result = provisionSandbox(request, currentTime);

          expect(result.success).toBe(true);
          if (result.success) {
            expect(result.result.configuration.ownerId).toBe(request.requesterId);
            expect(result.result.configuration.ownerEmail).toBe(request.requesterEmail);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 1c: provisioning sets correct budget limit', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        currentTimeArb(),
        (request, currentTime) => {
          const result = provisionSandbox(request, currentTime);

          expect(result.success).toBe(true);
          if (result.success) {
            expect(result.result.configuration.budgetLimit).toBe(request.budgetLimit);
            expect(result.result.configuration.currentSpend).toBe(0);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 1d: provisioning calculates correct lease expiration date', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        currentTimeArb(),
        (request, currentTime) => {
          const result = provisionSandbox(request, currentTime);

          expect(result.success).toBe(true);
          if (result.success) {
            const expectedExpiration = new Date(currentTime);
            expectedExpiration.setDate(expectedExpiration.getDate() + request.leaseDurationDays);

            expect(result.result.configuration.leaseExpirationDate.getTime())
              .toBe(expectedExpiration.getTime());
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 1e: provisioning sets initial status to PENDING', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        currentTimeArb(),
        (request, currentTime) => {
          const result = provisionSandbox(request, currentTime);

          expect(result.success).toBe(true);
          if (result.success) {
            expect(result.result.status).toBe(SandboxStatus.PENDING);
            expect(result.result.configuration.status).toBe(SandboxStatus.PENDING);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 1f: provisioning assigns non-empty guardrail policy IDs', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        currentTimeArb(),
        (request, currentTime) => {
          const result = provisionSandbox(request, currentTime);

          expect(result.success).toBe(true);
          if (result.success) {
            expect(result.result.configuration.guardrailPolicyIds).toBeInstanceOf(Array);
            expect(result.result.configuration.guardrailPolicyIds.length).toBeGreaterThan(0);
            
            // Verify all policy IDs are non-empty strings
            result.result.configuration.guardrailPolicyIds.forEach(policyId => {
              expect(typeof policyId).toBe('string');
              expect(policyId.length).toBeGreaterThan(0);
            });

            // Verify default guardrails are applied
            const defaultPolicies = getDefaultGuardrailPolicyIds();
            expect(result.result.configuration.guardrailPolicyIds).toEqual(defaultPolicies);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 1g: provisioning sets correct project name', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        currentTimeArb(),
        (request, currentTime) => {
          const result = provisionSandbox(request, currentTime);

          expect(result.success).toBe(true);
          if (result.success) {
            expect(result.result.configuration.projectName).toBe(request.projectName);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 1h: provisioning generates valid 12-digit account ID', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        currentTimeArb(),
        (request, currentTime) => {
          const result = provisionSandbox(request, currentTime);

          expect(result.success).toBe(true);
          if (result.success) {
            expect(result.result.accountId).toMatch(/^[0-9]{12}$/);
            expect(result.result.configuration.accountId).toMatch(/^[0-9]{12}$/);
            expect(result.result.accountId).toBe(result.result.configuration.accountId);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 1i: provisioning initializes extension count to zero', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        currentTimeArb(),
        (request, currentTime) => {
          const result = provisionSandbox(request, currentTime);

          expect(result.success).toBe(true);
          if (result.success) {
            expect(result.result.configuration.extensionCount).toBe(0);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 1j: provisioning sets createdAt and updatedAt to current time', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        currentTimeArb(),
        (request, currentTime) => {
          const result = provisionSandbox(request, currentTime);

          expect(result.success).toBe(true);
          if (result.success) {
            expect(result.result.configuration.createdAt.getTime()).toBe(currentTime.getTime());
            expect(result.result.configuration.updatedAt.getTime()).toBe(currentTime.getTime());
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 1k: provisioning generates access URL with account ID', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        currentTimeArb(),
        (request, currentTime) => {
          const result = provisionSandbox(request, currentTime);

          expect(result.success).toBe(true);
          if (result.success) {
            expect(result.result.accessUrl).toContain(result.result.accountId);
            expect(result.result.accessUrl).toContain('signin.aws.amazon.com');
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 1l: provisioning returns complete ProvisionResult', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        currentTimeArb(),
        (request, currentTime) => {
          const result = provisionSandbox(request, currentTime);

          expect(result.success).toBe(true);
          if (result.success) {
            // Verify all required fields in ProvisionResult
            expect(result.result).toHaveProperty('sandboxId');
            expect(result.result).toHaveProperty('accountId');
            expect(result.result).toHaveProperty('status');
            expect(result.result).toHaveProperty('accessUrl');
            expect(result.result).toHaveProperty('configuration');

            // Verify all required fields in SandboxConfiguration
            const config = result.result.configuration;
            expect(config).toHaveProperty('sandboxId');
            expect(config).toHaveProperty('accountId');
            expect(config).toHaveProperty('ownerId');
            expect(config).toHaveProperty('ownerEmail');
            expect(config).toHaveProperty('projectName');
            expect(config).toHaveProperty('budgetLimit');
            expect(config).toHaveProperty('currentSpend');
            expect(config).toHaveProperty('leaseExpirationDate');
            expect(config).toHaveProperty('status');
            expect(config).toHaveProperty('guardrailPolicyIds');
            expect(config).toHaveProperty('extensionCount');
            expect(config).toHaveProperty('createdAt');
            expect(config).toHaveProperty('updatedAt');
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
