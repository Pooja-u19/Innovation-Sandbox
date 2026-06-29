/**
 * Property-based tests for SandboxConfiguration serialization
 * 
 * **Feature: innovation-sandbox, Property 12: Serialization round-trip**
 * **Feature: innovation-sandbox, Property 13: Deserialization validation**
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { serialize, deserialize } from '../../src/serialization';
import { SandboxConfiguration, SandboxStatus } from '../../src/types';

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
 * Helper to compare two SandboxConfiguration objects for equality
 * Handles Date comparison by converting to ISO strings
 */
function configsAreEqual(a: SandboxConfiguration, b: SandboxConfiguration): boolean {
  return (
    a.sandboxId === b.sandboxId &&
    a.accountId === b.accountId &&
    a.ownerId === b.ownerId &&
    a.ownerEmail === b.ownerEmail &&
    a.projectName === b.projectName &&
    a.budgetLimit === b.budgetLimit &&
    a.currentSpend === b.currentSpend &&
    a.leaseExpirationDate.toISOString() === b.leaseExpirationDate.toISOString() &&
    a.status === b.status &&
    JSON.stringify(a.guardrailPolicyIds) === JSON.stringify(b.guardrailPolicyIds) &&
    a.extensionCount === b.extensionCount &&
    a.createdAt.toISOString() === b.createdAt.toISOString() &&
    a.updatedAt.toISOString() === b.updatedAt.toISOString()
  );
}


describe('Serialization Property Tests', () => {
  /**
   * **Feature: innovation-sandbox, Property 12: Serialization round-trip**
   * 
   * *For any* valid SandboxConfiguration object, serializing to JSON and then 
   * deserializing back SHALL produce a SandboxConfiguration equivalent to the original.
   * 
   * **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 8.1, 8.2, 8.3**
   */
  it('Property 12: deserialize(serialize(config)) equals original config', () => {
    fc.assert(
      fc.property(sandboxConfigurationArb(), (config) => {
        const serialized = serialize(config);
        const result = deserialize(serialized);
        
        expect(result.success).toBe(true);
        if (result.success) {
          expect(configsAreEqual(config, result.value)).toBe(true);
        }
      }),
      { numRuns: 100 }
    );
  });
});


describe('Deserialization Validation Property Tests', () => {
  /**
   * **Feature: innovation-sandbox, Property 13: Deserialization validation**
   * 
   * *For any* JSON string missing required fields or with incorrectly typed fields,
   * deserialization SHALL fail with an error identifying the invalid or missing field.
   * 
   * **Validates: Requirements 7.4, 7.5**
   */
  
  const requiredFields = [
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
   * Generator for a valid JSON object (before removing fields)
   */
  const validJsonObjectArb = (): fc.Arbitrary<Record<string, unknown>> => {
    return fc.record({
      sandboxId: fc.uuid(),
      accountId: fc.stringMatching(/^[0-9]{12}$/),
      ownerId: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
      ownerEmail: fc.emailAddress(),
      projectName: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
      budgetLimit: fc.integer({ min: 1, max: 1000000 }),
      currentSpend: fc.float({ min: 0, max: 1000000, noNaN: true }),
      leaseExpirationDate: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }).map(d => d.toISOString()),
      status: fc.constantFrom(...Object.values(SandboxStatus)),
      guardrailPolicyIds: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { minLength: 0, maxLength: 10 }),
      extensionCount: fc.integer({ min: 0, max: 10 }),
      createdAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }).map(d => d.toISOString()),
      updatedAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }).map(d => d.toISOString())
    });
  };

  it('Property 13a: deserialization fails with descriptive error when required field is missing', () => {
    fc.assert(
      fc.property(
        validJsonObjectArb(),
        fc.constantFrom(...requiredFields),
        (validObj, fieldToRemove) => {
          // Create a copy and remove one required field
          const invalidObj = { ...validObj };
          delete invalidObj[fieldToRemove];
          
          const json = JSON.stringify(invalidObj);
          const result = deserialize(json);
          
          expect(result.success).toBe(false);
          if (!result.success) {
            expect(result.error).toContain(fieldToRemove);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 13b: deserialization fails with descriptive error when field has invalid type', () => {
    // Test invalid types for various fields using concrete invalid values
    // Each entry has a field name and a concrete invalid value that should cause validation to fail
    const invalidTypeTestCases: Array<{
      field: string;
      invalidValue: unknown;
    }> = [
      { field: 'sandboxId', invalidValue: 12345 },
      { field: 'accountId', invalidValue: 123456789012 },
      { field: 'ownerId', invalidValue: '' },
      { field: 'ownerEmail', invalidValue: '' },
      { field: 'projectName', invalidValue: '' },
      { field: 'budgetLimit', invalidValue: -1 },
      { field: 'budgetLimit', invalidValue: 0 },
      { field: 'budgetLimit', invalidValue: 'not-a-number' },
      { field: 'currentSpend', invalidValue: -1 },
      { field: 'currentSpend', invalidValue: 'not-a-number' },
      { field: 'leaseExpirationDate', invalidValue: 'not-a-date' },
      { field: 'status', invalidValue: 'INVALID_STATUS' },
      { field: 'guardrailPolicyIds', invalidValue: 'not-an-array' },
      { field: 'guardrailPolicyIds', invalidValue: [1, 2, 3] }, // array of integers, not strings
      { field: 'extensionCount', invalidValue: -1 },
      { field: 'extensionCount', invalidValue: 1.5 },
      { field: 'createdAt', invalidValue: 'not-a-date' },
      { field: 'updatedAt', invalidValue: 'not-a-date' }
    ];

    fc.assert(
      fc.property(
        validJsonObjectArb(),
        fc.constantFrom(...invalidTypeTestCases),
        (validObj, { field, invalidValue }) => {
          // Create a copy with invalid field value
          const invalidObj = { ...validObj, [field]: invalidValue };
          
          const json = JSON.stringify(invalidObj);
          const result = deserialize(json);
          
          expect(result.success).toBe(false);
          if (!result.success) {
            expect(result.error.toLowerCase()).toContain(field.toLowerCase());
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('Property 13c: deserialization fails for invalid JSON syntax', () => {
    fc.assert(
      fc.property(
        fc.string().filter(s => {
          try {
            JSON.parse(s);
            return false; // Valid JSON, skip
          } catch {
            return true; // Invalid JSON, keep
          }
        }),
        (invalidJson) => {
          const result = deserialize(invalidJson);
          expect(result.success).toBe(false);
          if (!result.success) {
            expect(result.error).toContain('Invalid JSON');
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});
