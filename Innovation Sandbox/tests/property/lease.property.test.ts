/**
 * Property-based tests for lease evaluation and extension
 * 
 * **Feature: innovation-sandbox, Property 6: Expired lease triggers cleanup**
 * **Feature: innovation-sandbox, Property 7: Lease reminder within 7 days**
 * **Feature: innovation-sandbox, Property 8: Lease extension updates expiration correctly**
 * **Feature: innovation-sandbox, Property 9: Extension limit enforcement**
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { evaluateLease, LeaseEvaluationResult, extendLease, DEFAULT_MAX_EXTENSIONS } from '../../src/lease';
import { SandboxConfiguration, SandboxStatus } from '../../src/types';

/**
 * Milliseconds in a day
 */
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Generator for a base SandboxConfiguration with customizable lease and status fields
 */
const baseSandboxConfigArb = (
  leaseExpirationDate: fc.Arbitrary<Date>,
  status: fc.Arbitrary<SandboxStatus>
): fc.Arbitrary<SandboxConfiguration> => {
  return fc.record({
    sandboxId: fc.uuid(),
    accountId: fc.stringMatching(/^[0-9]{12}$/),
    ownerId: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
    ownerEmail: fc.emailAddress(),
    projectName: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
    budgetLimit: fc.integer({ min: 1, max: 1000000 }),
    currentSpend: fc.integer({ min: 0, max: 1000000 }),
    leaseExpirationDate: leaseExpirationDate,
    status: status,
    guardrailPolicyIds: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { minLength: 0, maxLength: 10 }),
    extensionCount: fc.integer({ min: 0, max: 10 }),
    createdAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }),
    updatedAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') })
  });
};

/**
 * Generator for configurations with expired lease and ACTIVE status
 * Generates a current time and an expiration date that is before the current time
 */
const expiredLeaseConfigArb = (): fc.Arbitrary<{ config: SandboxConfiguration; currentTime: Date }> => {
  return fc.date({ min: new Date('2021-01-01'), max: new Date('2029-12-31') }).chain(currentTime => {
    // Generate expiration date that is before current time (expired)
    const minExpiration = new Date('2020-01-01');
    const maxExpiration = new Date(currentTime.getTime() - 1); // At least 1ms before current time
    
    return fc.date({ min: minExpiration, max: maxExpiration }).chain(expirationDate => {
      return baseSandboxConfigArb(
        fc.constant(expirationDate),
        fc.constant(SandboxStatus.ACTIVE)
      ).map(config => ({
        config,
        currentTime
      }));
    });
  });
};

/**
 * Generator for configurations with lease expiring within 7 days and ACTIVE status
 * Generates a current time and an expiration date that is within 7 days but not expired
 */
const reminderZoneConfigArb = (): fc.Arbitrary<{ config: SandboxConfiguration; currentTime: Date }> => {
  return fc.date({ min: new Date('2021-01-01'), max: new Date('2029-12-31') }).chain(currentTime => {
    // Generate expiration date within 7 days (exclusive of current time, inclusive of 7 days)
    // Must be > currentTime and <= currentTime + 7 days
    const minExpiration = new Date(currentTime.getTime() + 1); // At least 1ms after current time
    const maxExpiration = new Date(currentTime.getTime() + (7 * MS_PER_DAY)); // Up to 7 days
    
    return fc.date({ min: minExpiration, max: maxExpiration }).chain(expirationDate => {
      return baseSandboxConfigArb(
        fc.constant(expirationDate),
        fc.constant(SandboxStatus.ACTIVE)
      ).map(config => ({
        config,
        currentTime
      }));
    });
  });
};

/**
 * Generator for configurations with lease more than 7 days away and ACTIVE status
 */
const okZoneConfigArb = (): fc.Arbitrary<{ config: SandboxConfiguration; currentTime: Date }> => {
  return fc.date({ min: new Date('2021-01-01'), max: new Date('2028-12-31') }).chain(currentTime => {
    // Generate expiration date more than 7 days away
    const minExpiration = new Date(currentTime.getTime() + (7 * MS_PER_DAY) + 1); // More than 7 days
    const maxExpiration = new Date('2030-12-31');
    
    return fc.date({ min: minExpiration, max: maxExpiration }).chain(expirationDate => {
      return baseSandboxConfigArb(
        fc.constant(expirationDate),
        fc.constant(SandboxStatus.ACTIVE)
      ).map(config => ({
        config,
        currentTime
      }));
    });
  });
};

/**
 * Generator for configurations with non-ACTIVE status
 */
const nonActiveStatusConfigArb = (): fc.Arbitrary<{ config: SandboxConfiguration; currentTime: Date }> => {
  const nonActiveStatuses = [
    SandboxStatus.PENDING,
    SandboxStatus.WARNING,
    SandboxStatus.SUSPENDED,
    SandboxStatus.TERMINATED
  ];
  
  return fc.date({ min: new Date('2021-01-01'), max: new Date('2029-12-31') }).chain(currentTime => {
    // Generate any expiration date (even expired)
    return fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }).chain(expirationDate => {
      return baseSandboxConfigArb(
        fc.constant(expirationDate),
        fc.constantFrom(...nonActiveStatuses)
      ).map(config => ({
        config,
        currentTime
      }));
    });
  });
};

describe('Lease Evaluation Property Tests', () => {
  /**
   * **Feature: innovation-sandbox, Property 6: Expired lease triggers cleanup**
   * 
   * *For any* sandbox configuration where leaseExpirationDate is before the current time 
   * and status is ACTIVE, the lease evaluation function SHALL return a cleanup-required result.
   * 
   * **Validates: Requirements 4.1**
   */
  it('Property 6: Expired lease triggers cleanup', () => {
    fc.assert(
      fc.property(expiredLeaseConfigArb(), ({ config, currentTime }) => {
        const result = evaluateLease(config, currentTime);
        
        // Verify the config has expired lease and ACTIVE status
        expect(config.leaseExpirationDate.getTime()).toBeLessThan(currentTime.getTime());
        expect(config.status).toBe(SandboxStatus.ACTIVE);
        
        // Verify the result is CLEANUP_REQUIRED
        expect(result).toBe(LeaseEvaluationResult.CLEANUP_REQUIRED);
      }),
      { numRuns: 100 }
    );
  });

  /**
   * **Feature: innovation-sandbox, Property 7: Lease reminder within 7 days**
   * 
   * *For any* sandbox configuration where leaseExpirationDate is within 7 days of current time 
   * and status is ACTIVE, the lease evaluation function SHALL return a reminder-required result.
   * 
   * **Validates: Requirements 4.5**
   */
  it('Property 7: Lease reminder within 7 days', () => {
    fc.assert(
      fc.property(reminderZoneConfigArb(), ({ config, currentTime }) => {
        const result = evaluateLease(config, currentTime);
        
        // Verify the config is in the reminder zone
        const daysUntilExpiration = (config.leaseExpirationDate.getTime() - currentTime.getTime()) / MS_PER_DAY;
        expect(daysUntilExpiration).toBeGreaterThan(0);
        expect(daysUntilExpiration).toBeLessThanOrEqual(7);
        expect(config.status).toBe(SandboxStatus.ACTIVE);
        
        // Verify the result is REMINDER_REQUIRED
        expect(result).toBe(LeaseEvaluationResult.REMINDER_REQUIRED);
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Additional property: OK zone returns OK
   * 
   * *For any* sandbox configuration where leaseExpirationDate is more than 7 days away
   * and status is ACTIVE, the lease evaluation function SHALL return OK.
   */
  it('Property 6/7 complement: Lease more than 7 days away returns OK', () => {
    fc.assert(
      fc.property(okZoneConfigArb(), ({ config, currentTime }) => {
        const result = evaluateLease(config, currentTime);
        
        // Verify the config is in the OK zone
        const daysUntilExpiration = (config.leaseExpirationDate.getTime() - currentTime.getTime()) / MS_PER_DAY;
        expect(daysUntilExpiration).toBeGreaterThan(7);
        expect(config.status).toBe(SandboxStatus.ACTIVE);
        
        // Verify the result is OK
        expect(result).toBe(LeaseEvaluationResult.OK);
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Additional property: Non-ACTIVE status always returns OK
   * 
   * *For any* sandbox configuration where status is not ACTIVE,
   * the lease evaluation function SHALL return OK regardless of lease expiration.
   */
  it('Non-ACTIVE status always returns OK', () => {
    fc.assert(
      fc.property(nonActiveStatusConfigArb(), ({ config, currentTime }) => {
        const result = evaluateLease(config, currentTime);
        
        // Verify the config has non-ACTIVE status
        expect(config.status).not.toBe(SandboxStatus.ACTIVE);
        
        // Verify the result is OK
        expect(result).toBe(LeaseEvaluationResult.OK);
      }),
      { numRuns: 100 }
    );
  });
});

/**
 * Generator for configurations with valid extension counts (below max)
 */
const validExtensionConfigArb = (maxExtensions: number = DEFAULT_MAX_EXTENSIONS): fc.Arbitrary<SandboxConfiguration> => {
  return fc.record({
    sandboxId: fc.uuid(),
    accountId: fc.stringMatching(/^[0-9]{12}$/),
    ownerId: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
    ownerEmail: fc.emailAddress(),
    projectName: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
    budgetLimit: fc.integer({ min: 1, max: 1000000 }),
    currentSpend: fc.integer({ min: 0, max: 1000000 }),
    leaseExpirationDate: fc.date({ min: new Date('2021-01-01'), max: new Date('2030-12-31') }),
    status: fc.constantFrom(...Object.values(SandboxStatus)),
    guardrailPolicyIds: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { minLength: 0, maxLength: 10 }),
    extensionCount: fc.integer({ min: 0, max: maxExtensions - 1 }),
    createdAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }),
    updatedAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') })
  });
};

/**
 * Generator for configurations at or above extension limit
 */
const atExtensionLimitConfigArb = (maxExtensions: number = DEFAULT_MAX_EXTENSIONS): fc.Arbitrary<SandboxConfiguration> => {
  return fc.record({
    sandboxId: fc.uuid(),
    accountId: fc.stringMatching(/^[0-9]{12}$/),
    ownerId: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
    ownerEmail: fc.emailAddress(),
    projectName: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
    budgetLimit: fc.integer({ min: 1, max: 1000000 }),
    currentSpend: fc.integer({ min: 0, max: 1000000 }),
    leaseExpirationDate: fc.date({ min: new Date('2021-01-01'), max: new Date('2030-12-31') }),
    status: fc.constantFrom(...Object.values(SandboxStatus)),
    guardrailPolicyIds: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { minLength: 0, maxLength: 10 }),
    extensionCount: fc.integer({ min: maxExtensions, max: maxExtensions + 10 }),
    createdAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }),
    updatedAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') })
  });
};

describe('Lease Extension Property Tests', () => {
  /**
   * **Feature: innovation-sandbox, Property 8: Lease extension updates expiration correctly**
   * 
   * *For any* sandbox configuration with a valid lease expiration date and any positive extension 
   * duration in days, after applying the extension, the new leaseExpirationDate SHALL equal the 
   * original leaseExpirationDate plus the extension duration, and extensionCount SHALL be incremented by 1.
   * 
   * **Validates: Requirements 5.2**
   */
  it('Property 8: Lease extension updates expiration correctly', () => {
    fc.assert(
      fc.property(
        validExtensionConfigArb(),
        fc.integer({ min: 1, max: 365 }),
        (config, extensionDays) => {
          const originalExpiration = config.leaseExpirationDate.getTime();
          const originalExtensionCount = config.extensionCount;
          
          const result = extendLease(config, extensionDays);
          
          // Should succeed for valid extension count
          expect(result.success).toBe(true);
          
          if (result.success) {
            // Verify new expiration = old expiration + extension days
            const expectedNewExpiration = originalExpiration + (extensionDays * MS_PER_DAY);
            expect(result.configuration.leaseExpirationDate.getTime()).toBe(expectedNewExpiration);
            
            // Verify extensionCount is incremented by 1
            expect(result.configuration.extensionCount).toBe(originalExtensionCount + 1);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * **Feature: innovation-sandbox, Property 9: Extension limit enforcement**
   * 
   * *For any* sandbox configuration where extensionCount >= maximum allowed extensions (configured limit),
   * an extension request SHALL be rejected.
   * 
   * **Validates: Requirements 5.3**
   */
  it('Property 9: Extension limit enforcement', () => {
    fc.assert(
      fc.property(
        atExtensionLimitConfigArb(),
        fc.integer({ min: 1, max: 365 }),
        (config, extensionDays) => {
          // Verify config is at or above extension limit
          expect(config.extensionCount).toBeGreaterThanOrEqual(DEFAULT_MAX_EXTENSIONS);
          
          const result = extendLease(config, extensionDays);
          
          // Should be rejected
          expect(result.success).toBe(false);
          
          if (!result.success) {
            // Should have a descriptive error message
            expect(result.error).toBeDefined();
            expect(result.error.length).toBeGreaterThan(0);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Additional property: Extension with custom max limit
   * 
   * Tests that the configurable maxExtensions parameter works correctly
   */
  it('Property 9 variant: Custom max extensions limit is enforced', () => {
    const customMaxExtensions = 5;
    
    fc.assert(
      fc.property(
        atExtensionLimitConfigArb(customMaxExtensions),
        fc.integer({ min: 1, max: 365 }),
        (config, extensionDays) => {
          // Verify config is at or above custom extension limit
          expect(config.extensionCount).toBeGreaterThanOrEqual(customMaxExtensions);
          
          const result = extendLease(config, extensionDays, customMaxExtensions);
          
          // Should be rejected
          expect(result.success).toBe(false);
        }
      ),
      { numRuns: 100 }
    );
  });
});
