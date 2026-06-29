/**
 * Property-based tests for budget evaluation
 * 
 * **Feature: innovation-sandbox, Property 3: Budget 80% threshold triggers warning**
 * **Feature: innovation-sandbox, Property 4: Budget 100% threshold triggers restriction**
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { evaluateBudget, BudgetEvaluationResult } from '../../src/budget';
import { SandboxConfiguration, SandboxStatus } from '../../src/types';

/**
 * Generator for a base SandboxConfiguration with customizable budget fields
 */
const baseSandboxConfigArb = (
  budgetLimit: fc.Arbitrary<number>,
  currentSpend: fc.Arbitrary<number>
): fc.Arbitrary<SandboxConfiguration> => {
  return fc.record({
    sandboxId: fc.uuid(),
    accountId: fc.stringMatching(/^[0-9]{12}$/),
    ownerId: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
    ownerEmail: fc.emailAddress(),
    projectName: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
    budgetLimit: budgetLimit,
    currentSpend: currentSpend,
    leaseExpirationDate: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }),
    status: fc.constantFrom(...Object.values(SandboxStatus)),
    guardrailPolicyIds: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { minLength: 0, maxLength: 10 }),
    extensionCount: fc.integer({ min: 0, max: 10 }),
    createdAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }),
    updatedAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') })
  });
};

/**
 * Generator for configurations with spend between 80% and 99.99% of budget (WARNING zone)
 * We need budgetLimit >= 5 to ensure there's a valid warning zone (80% to <100%)
 */
const warningZoneConfigArb = (): fc.Arbitrary<SandboxConfiguration> => {
  // Use minimum budget of 5 to ensure warning zone exists (80% = 4, 99% = 4)
  return fc.integer({ min: 5, max: 1000000 }).chain(budgetLimit => {
    // Generate spend between 80% (inclusive) and 100% (exclusive) of budget
    const minSpend = Math.ceil(budgetLimit * 0.8);
    const maxSpend = budgetLimit - 1; // Just under 100%
    
    return baseSandboxConfigArb(
      fc.constant(budgetLimit),
      fc.integer({ min: minSpend, max: maxSpend })
    );
  });
};

/**
 * Generator for configurations with spend >= 100% of budget (RESTRICT zone)
 */
const restrictZoneConfigArb = (): fc.Arbitrary<SandboxConfiguration> => {
  return fc.integer({ min: 1, max: 1000000 }).chain(budgetLimit => {
    // Generate spend >= 100% of budget
    return baseSandboxConfigArb(
      fc.constant(budgetLimit),
      fc.integer({ min: budgetLimit, max: budgetLimit * 2 })
    );
  });
};

/**
 * Generator for configurations with spend < 80% of budget (OK zone)
 */
const okZoneConfigArb = (): fc.Arbitrary<SandboxConfiguration> => {
  return fc.integer({ min: 2, max: 1000000 }).chain(budgetLimit => {
    // Generate spend < 80% of budget
    const maxSpend = Math.floor(budgetLimit * 0.8) - 1;
    
    if (maxSpend < 0) {
      return baseSandboxConfigArb(
        fc.constant(budgetLimit),
        fc.constant(0)
      );
    }
    
    return baseSandboxConfigArb(
      fc.constant(budgetLimit),
      fc.integer({ min: 0, max: maxSpend })
    );
  });
};

describe('Budget Evaluation Property Tests', () => {
  /**
   * **Feature: innovation-sandbox, Property 3: Budget 80% threshold triggers warning**
   * 
   * *For any* sandbox configuration where currentSpend >= 0.8 * budgetLimit and 
   * currentSpend < budgetLimit, the budget evaluation function SHALL return a WARNING alert type.
   * 
   * **Validates: Requirements 2.2**
   */
  it('Property 3: Budget 80% threshold triggers warning', () => {
    fc.assert(
      fc.property(warningZoneConfigArb(), (config) => {
        const result = evaluateBudget(config);
        
        // Verify the config is in the warning zone
        const spendRatio = config.currentSpend / config.budgetLimit;
        expect(spendRatio).toBeGreaterThanOrEqual(0.8);
        expect(spendRatio).toBeLessThan(1.0);
        
        // Verify the result is WARNING
        expect(result).toBe(BudgetEvaluationResult.WARNING);
      }),
      { numRuns: 100 }
    );
  });

  /**
   * **Feature: innovation-sandbox, Property 4: Budget 100% threshold triggers restriction**
   * 
   * *For any* sandbox configuration where currentSpend >= budgetLimit, 
   * the budget evaluation function SHALL return a RESTRICT alert type.
   * 
   * **Validates: Requirements 2.3**
   */
  it('Property 4: Budget 100% threshold triggers restriction', () => {
    fc.assert(
      fc.property(restrictZoneConfigArb(), (config) => {
        const result = evaluateBudget(config);
        
        // Verify the config is in the restrict zone
        expect(config.currentSpend).toBeGreaterThanOrEqual(config.budgetLimit);
        
        // Verify the result is RESTRICT
        expect(result).toBe(BudgetEvaluationResult.RESTRICT);
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Additional property: OK zone returns OK
   * 
   * *For any* sandbox configuration where currentSpend < 0.8 * budgetLimit,
   * the budget evaluation function SHALL return OK.
   */
  it('Property 3/4 complement: Budget below 80% returns OK', () => {
    fc.assert(
      fc.property(okZoneConfigArb(), (config) => {
        const result = evaluateBudget(config);
        
        // Verify the config is in the OK zone
        const spendRatio = config.currentSpend / config.budgetLimit;
        expect(spendRatio).toBeLessThan(0.8);
        
        // Verify the result is OK
        expect(result).toBe(BudgetEvaluationResult.OK);
      }),
      { numRuns: 100 }
    );
  });
});
