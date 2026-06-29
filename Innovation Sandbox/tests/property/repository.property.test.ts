/**
 * Property-based tests for SandboxRepository operations
 * 
 * **Feature: innovation-sandbox, Property 5: Spend update persistence**
 */

import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { InMemorySandboxRepository } from '../../src/repository';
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
 * Generator for valid spend amounts
 */
const spendAmountArb = (): fc.Arbitrary<number> => {
  return fc.float({ min: 0, max: 1000000, noNaN: true });
};

describe('Repository Property Tests', () => {
  let repository: InMemorySandboxRepository;

  beforeEach(() => {
    repository = new InMemorySandboxRepository();
  });

  /**
   * **Feature: innovation-sandbox, Property 5: Spend update persistence**
   * 
   * *For any* sandbox configuration and new spend amount, after updating the spend,
   * querying the sandbox SHALL return the updated spend amount.
   * 
   * **Validates: Requirements 2.4**
   */
  it('Property 5: after updating spend, query returns updated spend amount', async () => {
    await fc.assert(
      fc.asyncProperty(
        sandboxConfigurationArb(),
        spendAmountArb(),
        async (config, newSpend) => {
          // Save the initial configuration
          await repository.saveSandbox(config);
          
          // Update the spend amount
          await repository.updateSandbox(config.sandboxId, { currentSpend: newSpend });
          
          // Query the sandbox
          const retrieved = await repository.getSandbox(config.sandboxId);
          
          // Verify the spend was updated
          expect(retrieved).toBeDefined();
          expect(retrieved!.currentSpend).toBe(newSpend);
          
          // Clean up for next iteration
          repository.clear();
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Additional property: Save then get returns equivalent configuration
   */
  it('Property: save then get returns equivalent configuration', async () => {
    await fc.assert(
      fc.asyncProperty(
        sandboxConfigurationArb(),
        async (config) => {
          // Save the configuration
          await repository.saveSandbox(config);
          
          // Retrieve it
          const retrieved = await repository.getSandbox(config.sandboxId);
          
          // Verify all fields match
          expect(retrieved).toBeDefined();
          expect(retrieved!.sandboxId).toBe(config.sandboxId);
          expect(retrieved!.accountId).toBe(config.accountId);
          expect(retrieved!.ownerId).toBe(config.ownerId);
          expect(retrieved!.ownerEmail).toBe(config.ownerEmail);
          expect(retrieved!.projectName).toBe(config.projectName);
          expect(retrieved!.budgetLimit).toBe(config.budgetLimit);
          expect(retrieved!.currentSpend).toBe(config.currentSpend);
          expect(retrieved!.leaseExpirationDate.getTime()).toBe(config.leaseExpirationDate.getTime());
          expect(retrieved!.status).toBe(config.status);
          expect(retrieved!.guardrailPolicyIds).toEqual(config.guardrailPolicyIds);
          expect(retrieved!.extensionCount).toBe(config.extensionCount);
          expect(retrieved!.createdAt.getTime()).toBe(config.createdAt.getTime());
          expect(retrieved!.updatedAt.getTime()).toBe(config.updatedAt.getTime());
          
          // Clean up for next iteration
          repository.clear();
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Additional property: Query by owner returns all matching sandboxes
   */
  it('Property: query by owner returns all sandboxes for that owner', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(sandboxConfigurationArb(), { minLength: 1, maxLength: 10 }),
        async (configs) => {
          // Save all configurations
          for (const config of configs) {
            await repository.saveSandbox(config);
          }
          
          // Pick a random owner from the configs
          const targetOwner = configs[0].ownerId;
          const expectedCount = configs.filter(c => c.ownerId === targetOwner).length;
          
          // Query by owner
          const results = await repository.querySandboxesByOwner(targetOwner);
          
          // Verify all results belong to the target owner
          expect(results.length).toBe(expectedCount);
          for (const result of results) {
            expect(result.ownerId).toBe(targetOwner);
          }
          
          // Clean up for next iteration
          repository.clear();
        }
      ),
      { numRuns: 100 }
    );
  });
});
