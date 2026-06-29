/**
 * Property-based tests for Inventory service
 * 
 * **Feature: innovation-sandbox, Property 10: Inventory query returns complete records**
 * **Feature: innovation-sandbox, Property 11: Inventory filtering returns matching records**
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { querySandboxes, toSandboxRecord, matchesQuery } from '../../src/inventory';
import { SandboxConfiguration, SandboxStatus, SandboxQuery } from '../../src/types';

/**
 * Generator for valid SandboxConfiguration objects
 */
const sandboxConfigurationArb = (): fc.Arbitrary<SandboxConfiguration> => {
  return fc.record({
    sandboxId: fc.uuid(),
    accountId: fc.stringMatching(/^[0-9]{12}$/),
    ownerId: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
    ownerEmail: fc.emailAddress(),
    projectName: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
    budgetLimit: fc.integer({ min: 1, max: 1000000 }),
    currentSpend: fc.float({ min: 0, max: 1000000, noNaN: true }),
    leaseExpirationDate: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }),
    status: fc.constantFrom(...Object.values(SandboxStatus)),
    guardrailPolicyIds: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { minLength: 0, maxLength: 10 }),
    extensionCount: fc.integer({ min: 0, max: 10 }),
    createdAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }),
    updatedAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') })
  });
};

/**
 * Generator for SandboxQuery with optional filters
 */
const sandboxQueryArb = (): fc.Arbitrary<SandboxQuery> => {
  return fc.record({
    status: fc.option(fc.constantFrom(...Object.values(SandboxStatus)), { nil: undefined }),
    ownerId: fc.option(fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0), { nil: undefined }),
    createdAfter: fc.option(fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }), { nil: undefined }),
    createdBefore: fc.option(fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }), { nil: undefined })
  });
};

describe('Inventory Property Tests', () => {
  /**
   * **Feature: innovation-sandbox, Property 10: Inventory query returns complete records**
   * 
   * *For any* set of sandbox configurations stored in the system, an inventory query 
   * SHALL return all sandboxes, and each returned sandbox SHALL include: accountId, 
   * ownerId, createdAt, leaseExpirationDate, and currentSpend.
   * 
   * **Validates: Requirements 6.1, 6.2**
   */
  it('Property 10: Inventory query returns complete records with all required fields', () => {
    fc.assert(
      fc.property(
        fc.array(sandboxConfigurationArb(), { minLength: 0, maxLength: 20 }),
        (sandboxes) => {
          // Query with no filters should return all sandboxes
          const result = querySandboxes(sandboxes, {});
          
          // Verify count matches
          expect(result.totalCount).toBe(sandboxes.length);
          expect(result.sandboxes.length).toBe(sandboxes.length);
          
          // Verify each returned record has all required display fields
          for (const record of result.sandboxes) {
            // Required fields per Requirements 6.2
            expect(record.accountId).toBeDefined();
            expect(typeof record.accountId).toBe('string');
            
            expect(record.ownerId).toBeDefined();
            expect(typeof record.ownerId).toBe('string');
            
            expect(record.createdAt).toBeDefined();
            expect(record.createdAt instanceof Date).toBe(true);
            
            expect(record.leaseExpirationDate).toBeDefined();
            expect(record.leaseExpirationDate instanceof Date).toBe(true);
            
            expect(record.currentSpend).toBeDefined();
            expect(typeof record.currentSpend).toBe('number');
            
            // Additional fields that should be present
            expect(record.sandboxId).toBeDefined();
            expect(record.ownerEmail).toBeDefined();
            expect(record.projectName).toBeDefined();
            expect(record.budgetLimit).toBeDefined();
            expect(record.status).toBeDefined();
          }
          
          // Verify all original sandboxes are represented in results
          const resultIds = new Set(result.sandboxes.map(s => s.sandboxId));
          for (const sandbox of sandboxes) {
            expect(resultIds.has(sandbox.sandboxId)).toBe(true);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * **Feature: innovation-sandbox, Property 11: Inventory filtering returns matching records**
   * 
   * *For any* set of sandbox configurations and any filter criteria (status, ownerId, 
   * date range), the filtered query result SHALL contain only sandboxes that match 
   * all specified criteria, and SHALL contain all sandboxes that match the criteria.
   * 
   * **Validates: Requirements 6.4**
   */
  it('Property 11: Inventory filtering returns only and all matching records', () => {
    fc.assert(
      fc.property(
        fc.array(sandboxConfigurationArb(), { minLength: 0, maxLength: 20 }),
        sandboxQueryArb(),
        (sandboxes, query) => {
          const result = querySandboxes(sandboxes, query);
          
          // Calculate expected matches manually
          const expectedMatches = sandboxes.filter(sandbox => {
            // Check status filter
            if (query.status !== undefined && sandbox.status !== query.status) {
              return false;
            }
            // Check ownerId filter
            if (query.ownerId !== undefined && sandbox.ownerId !== query.ownerId) {
              return false;
            }
            // Check createdAfter filter
            if (query.createdAfter !== undefined && sandbox.createdAt < query.createdAfter) {
              return false;
            }
            // Check createdBefore filter
            if (query.createdBefore !== undefined && sandbox.createdAt > query.createdBefore) {
              return false;
            }
            return true;
          });
          
          // Verify count matches expected
          expect(result.totalCount).toBe(expectedMatches.length);
          expect(result.sandboxes.length).toBe(expectedMatches.length);
          
          // Verify all returned records match the filter criteria
          for (const record of result.sandboxes) {
            if (query.status !== undefined) {
              expect(record.status).toBe(query.status);
            }
            if (query.ownerId !== undefined) {
              expect(record.ownerId).toBe(query.ownerId);
            }
            if (query.createdAfter !== undefined) {
              expect(record.createdAt >= query.createdAfter).toBe(true);
            }
            if (query.createdBefore !== undefined) {
              expect(record.createdAt <= query.createdBefore).toBe(true);
            }
          }
          
          // Verify all expected matches are in the result
          const resultIds = new Set(result.sandboxes.map(s => s.sandboxId));
          for (const expected of expectedMatches) {
            expect(resultIds.has(expected.sandboxId)).toBe(true);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
