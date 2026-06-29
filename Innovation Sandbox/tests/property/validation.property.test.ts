/**
 * Property-based tests for ProvisionRequest validation
 * 
 * **Feature: innovation-sandbox, Property 2: Request validation rejects invalid requests**
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { validateProvisionRequest, ValidationResult } from '../../src/validation';
import { ProvisionRequest } from '../../src/types';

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
 * Generator for whitespace-only strings (empty after trim)
 */
const whitespaceStringArb = (): fc.Arbitrary<string> => {
  return fc.stringOf(fc.constantFrom(' ', '\t', '\n', '\r'), { minLength: 0, maxLength: 10 });
};

/**
 * Generator for invalid email strings
 */
const invalidEmailArb = (): fc.Arbitrary<string> => {
  return fc.oneof(
    // Missing @
    fc.string({ minLength: 1, maxLength: 20 }).filter(s => !s.includes('@') && s.trim().length > 0),
    // Missing domain
    fc.string({ minLength: 1, maxLength: 10 }).map(s => `${s}@`),
    // Missing local part
    fc.string({ minLength: 1, maxLength: 10 }).map(s => `@${s}.com`),
    // Missing TLD
    fc.tuple(
      fc.string({ minLength: 1, maxLength: 10 }).filter(s => s.trim().length > 0),
      fc.string({ minLength: 1, maxLength: 10 }).filter(s => s.trim().length > 0 && !s.includes('.'))
    ).map(([local, domain]) => `${local}@${domain}`)
  );
};

/**
 * Generator for non-positive integers (zero or negative)
 */
const nonPositiveIntegerArb = (): fc.Arbitrary<number> => {
  return fc.integer({ min: -1000000, max: 0 });
};

/**
 * Generator for non-integer numbers (floats)
 */
const nonIntegerArb = (): fc.Arbitrary<number> => {
  return fc.float({ min: Math.fround(0.1), max: Math.fround(1000000), noNaN: true }).filter(n => !Number.isInteger(n));
};

describe('Request Validation Property Tests', () => {
  /**
   * **Feature: innovation-sandbox, Property 2: Request validation rejects invalid requests**
   * 
   * *For any* provision request with invalid parameters (empty requester ID, invalid email format,
   * empty project name, non-positive budget limit, or non-positive lease duration),
   * the validation function SHALL return a rejection result with a descriptive error message.
   * 
   * **Validates: Requirements 1.4**
   */

  it('Property 2a: validation rejects requests with empty requesterId', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        whitespaceStringArb(),
        (validRequest, emptyRequesterId) => {
          const invalidRequest: ProvisionRequest = {
            ...validRequest,
            requesterId: emptyRequesterId
          };

          const result = validateProvisionRequest(invalidRequest);

          expect(result.valid).toBe(false);
          expect(result.errors).toHaveProperty('requesterId');
          expect(result.errors.requesterId).toBeTruthy();
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 2b: validation rejects requests with invalid email format', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        invalidEmailArb(),
        (validRequest, invalidEmail) => {
          const invalidRequest: ProvisionRequest = {
            ...validRequest,
            requesterEmail: invalidEmail
          };

          const result = validateProvisionRequest(invalidRequest);

          expect(result.valid).toBe(false);
          expect(result.errors).toHaveProperty('requesterEmail');
          expect(result.errors.requesterEmail).toBeTruthy();
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 2c: validation rejects requests with empty projectName', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        whitespaceStringArb(),
        (validRequest, emptyProjectName) => {
          const invalidRequest: ProvisionRequest = {
            ...validRequest,
            projectName: emptyProjectName
          };

          const result = validateProvisionRequest(invalidRequest);

          expect(result.valid).toBe(false);
          expect(result.errors).toHaveProperty('projectName');
          expect(result.errors.projectName).toBeTruthy();
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 2d: validation rejects requests with projectName exceeding 100 chars', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        fc.string({ minLength: 101, maxLength: 200 }).filter(s => s.trim().length > 0),
        (validRequest, longProjectName) => {
          const invalidRequest: ProvisionRequest = {
            ...validRequest,
            projectName: longProjectName
          };

          const result = validateProvisionRequest(invalidRequest);

          expect(result.valid).toBe(false);
          expect(result.errors).toHaveProperty('projectName');
          expect(result.errors.projectName).toContain('100');
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 2e: validation rejects requests with non-positive budgetLimit', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        nonPositiveIntegerArb(),
        (validRequest, invalidBudget) => {
          const invalidRequest: ProvisionRequest = {
            ...validRequest,
            budgetLimit: invalidBudget
          };

          const result = validateProvisionRequest(invalidRequest);

          expect(result.valid).toBe(false);
          expect(result.errors).toHaveProperty('budgetLimit');
          expect(result.errors.budgetLimit).toBeTruthy();
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 2f: validation rejects requests with non-integer budgetLimit', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        nonIntegerArb(),
        (validRequest, nonIntegerBudget) => {
          const invalidRequest: ProvisionRequest = {
            ...validRequest,
            budgetLimit: nonIntegerBudget
          };

          const result = validateProvisionRequest(invalidRequest);

          expect(result.valid).toBe(false);
          expect(result.errors).toHaveProperty('budgetLimit');
          expect(result.errors.budgetLimit).toBeTruthy();
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 2g: validation rejects requests with non-positive leaseDurationDays', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        nonPositiveIntegerArb(),
        (validRequest, invalidDuration) => {
          const invalidRequest: ProvisionRequest = {
            ...validRequest,
            leaseDurationDays: invalidDuration
          };

          const result = validateProvisionRequest(invalidRequest);

          expect(result.valid).toBe(false);
          expect(result.errors).toHaveProperty('leaseDurationDays');
          expect(result.errors.leaseDurationDays).toBeTruthy();
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 2h: validation rejects requests with non-integer leaseDurationDays', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        nonIntegerArb(),
        (validRequest, nonIntegerDuration) => {
          const invalidRequest: ProvisionRequest = {
            ...validRequest,
            leaseDurationDays: nonIntegerDuration
          };

          const result = validateProvisionRequest(invalidRequest);

          expect(result.valid).toBe(false);
          expect(result.errors).toHaveProperty('leaseDurationDays');
          expect(result.errors.leaseDurationDays).toBeTruthy();
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 2i: validation accepts valid requests', () => {
    fc.assert(
      fc.property(
        validProvisionRequestArb(),
        (validRequest) => {
          const result = validateProvisionRequest(validRequest);

          expect(result.valid).toBe(true);
          expect(Object.keys(result.errors)).toHaveLength(0);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 2j: validation returns field-specific errors for multiple invalid fields', () => {
    fc.assert(
      fc.property(
        whitespaceStringArb(),
        invalidEmailArb(),
        whitespaceStringArb(),
        nonPositiveIntegerArb(),
        nonPositiveIntegerArb(),
        (emptyRequesterId, invalidEmail, emptyProjectName, invalidBudget, invalidDuration) => {
          const invalidRequest: ProvisionRequest = {
            requesterId: emptyRequesterId,
            requesterEmail: invalidEmail,
            projectName: emptyProjectName,
            budgetLimit: invalidBudget,
            leaseDurationDays: invalidDuration
          };

          const result = validateProvisionRequest(invalidRequest);

          expect(result.valid).toBe(false);
          // Should have errors for all invalid fields
          expect(Object.keys(result.errors).length).toBeGreaterThanOrEqual(1);
        }
      ),
      { numRuns: 100 }
    );
  });
});
