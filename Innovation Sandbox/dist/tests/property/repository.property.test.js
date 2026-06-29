"use strict";
/**
 * Property-based tests for SandboxRepository operations
 *
 * **Feature: innovation-sandbox, Property 5: Spend update persistence**
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const fc = __importStar(require("fast-check"));
const repository_1 = require("../../src/repository");
const types_1 = require("../../src/types");
/**
 * Generator for valid SandboxConfiguration objects
 */
const sandboxConfigurationArb = () => {
    return fc.record({
        sandboxId: fc.uuid(),
        accountId: fc.stringMatching(/^[0-9]{12}$/),
        ownerId: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
        ownerEmail: fc.emailAddress(),
        projectName: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
        budgetLimit: fc.integer({ min: 1, max: 1000000 }),
        currentSpend: fc.float({ min: 0, max: 1000000, noNaN: true }),
        leaseExpirationDate: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }),
        status: fc.constantFrom(...Object.values(types_1.SandboxStatus)),
        guardrailPolicyIds: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { minLength: 0, maxLength: 10 }),
        extensionCount: fc.integer({ min: 0, max: 10 }),
        createdAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }),
        updatedAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') })
    });
};
/**
 * Generator for valid spend amounts
 */
const spendAmountArb = () => {
    return fc.float({ min: 0, max: 1000000, noNaN: true });
};
(0, vitest_1.describe)('Repository Property Tests', () => {
    let repository;
    (0, vitest_1.beforeEach)(() => {
        repository = new repository_1.InMemorySandboxRepository();
    });
    /**
     * **Feature: innovation-sandbox, Property 5: Spend update persistence**
     *
     * *For any* sandbox configuration and new spend amount, after updating the spend,
     * querying the sandbox SHALL return the updated spend amount.
     *
     * **Validates: Requirements 2.4**
     */
    (0, vitest_1.it)('Property 5: after updating spend, query returns updated spend amount', async () => {
        await fc.assert(fc.asyncProperty(sandboxConfigurationArb(), spendAmountArb(), async (config, newSpend) => {
            // Save the initial configuration
            await repository.saveSandbox(config);
            // Update the spend amount
            await repository.updateSandbox(config.sandboxId, { currentSpend: newSpend });
            // Query the sandbox
            const retrieved = await repository.getSandbox(config.sandboxId);
            // Verify the spend was updated
            (0, vitest_1.expect)(retrieved).toBeDefined();
            (0, vitest_1.expect)(retrieved.currentSpend).toBe(newSpend);
            // Clean up for next iteration
            repository.clear();
        }), { numRuns: 100 });
    });
    /**
     * Additional property: Save then get returns equivalent configuration
     */
    (0, vitest_1.it)('Property: save then get returns equivalent configuration', async () => {
        await fc.assert(fc.asyncProperty(sandboxConfigurationArb(), async (config) => {
            // Save the configuration
            await repository.saveSandbox(config);
            // Retrieve it
            const retrieved = await repository.getSandbox(config.sandboxId);
            // Verify all fields match
            (0, vitest_1.expect)(retrieved).toBeDefined();
            (0, vitest_1.expect)(retrieved.sandboxId).toBe(config.sandboxId);
            (0, vitest_1.expect)(retrieved.accountId).toBe(config.accountId);
            (0, vitest_1.expect)(retrieved.ownerId).toBe(config.ownerId);
            (0, vitest_1.expect)(retrieved.ownerEmail).toBe(config.ownerEmail);
            (0, vitest_1.expect)(retrieved.projectName).toBe(config.projectName);
            (0, vitest_1.expect)(retrieved.budgetLimit).toBe(config.budgetLimit);
            (0, vitest_1.expect)(retrieved.currentSpend).toBe(config.currentSpend);
            (0, vitest_1.expect)(retrieved.leaseExpirationDate.getTime()).toBe(config.leaseExpirationDate.getTime());
            (0, vitest_1.expect)(retrieved.status).toBe(config.status);
            (0, vitest_1.expect)(retrieved.guardrailPolicyIds).toEqual(config.guardrailPolicyIds);
            (0, vitest_1.expect)(retrieved.extensionCount).toBe(config.extensionCount);
            (0, vitest_1.expect)(retrieved.createdAt.getTime()).toBe(config.createdAt.getTime());
            (0, vitest_1.expect)(retrieved.updatedAt.getTime()).toBe(config.updatedAt.getTime());
            // Clean up for next iteration
            repository.clear();
        }), { numRuns: 100 });
    });
    /**
     * Additional property: Query by owner returns all matching sandboxes
     */
    (0, vitest_1.it)('Property: query by owner returns all sandboxes for that owner', async () => {
        await fc.assert(fc.asyncProperty(fc.array(sandboxConfigurationArb(), { minLength: 1, maxLength: 10 }), async (configs) => {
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
            (0, vitest_1.expect)(results.length).toBe(expectedCount);
            for (const result of results) {
                (0, vitest_1.expect)(result.ownerId).toBe(targetOwner);
            }
            // Clean up for next iteration
            repository.clear();
        }), { numRuns: 100 });
    });
});
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicmVwb3NpdG9yeS5wcm9wZXJ0eS50ZXN0LmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vdGVzdHMvcHJvcGVydHkvcmVwb3NpdG9yeS5wcm9wZXJ0eS50ZXN0LnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7QUFBQTs7OztHQUlHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUVILG1DQUEwRDtBQUMxRCwrQ0FBaUM7QUFDakMscURBQWlFO0FBQ2pFLDJDQUFzRTtBQUV0RTs7R0FFRztBQUNILE1BQU0sdUJBQXVCLEdBQUcsR0FBdUMsRUFBRTtJQUN2RSxPQUFPLEVBQUUsQ0FBQyxNQUFNLENBQUM7UUFDZixTQUFTLEVBQUUsRUFBRSxDQUFDLElBQUksRUFBRTtRQUNwQixTQUFTLEVBQUUsRUFBRSxDQUFDLGNBQWMsQ0FBQyxhQUFhLENBQUM7UUFDM0MsT0FBTyxFQUFFLEVBQUUsQ0FBQyxNQUFNLENBQUMsRUFBRSxTQUFTLEVBQUUsQ0FBQyxFQUFFLFNBQVMsRUFBRSxFQUFFLEVBQUUsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQyxNQUFNLEdBQUcsQ0FBQyxDQUFDO1FBQ3BGLFVBQVUsRUFBRSxFQUFFLENBQUMsWUFBWSxFQUFFO1FBQzdCLFdBQVcsRUFBRSxFQUFFLENBQUMsTUFBTSxDQUFDLEVBQUUsU0FBUyxFQUFFLENBQUMsRUFBRSxTQUFTLEVBQUUsR0FBRyxFQUFFLENBQUMsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUMsTUFBTSxHQUFHLENBQUMsQ0FBQztRQUN6RixXQUFXLEVBQUUsRUFBRSxDQUFDLE9BQU8sQ0FBQyxFQUFFLEdBQUcsRUFBRSxDQUFDLEVBQUUsR0FBRyxFQUFFLE9BQU8sRUFBRSxDQUFDO1FBQ2pELFlBQVksRUFBRSxFQUFFLENBQUMsS0FBSyxDQUFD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LEVBQUUsU0FBUyxFQUFFLEVBQUUsRUFBRSxDQUFDLEVBQ3BFLEtBQUssRUFBRSxPQUFPLEVBQUUsRUFBRTtZQUNoQiwwQkFBMEI7WUFDMUIsS0FBSyxNQUFNLE1BQU0sSUFBSSxPQUFPLEVBQUUsQ0FBQztnQkFDN0IsTUFBTSxVQUFVLENBQUMsV0FBVyxDQUFDLE1BQU0sQ0FBQyxDQUFDO1lBQ3ZDLENBQUM7WUFFRCx1Q0FBdUM7WUFDdkMsTUFBTSxXQUFXLEdBQUcsT0FBTyxDQUFDLENBQUMsQ0FBQyxDQUFDLE9BQU8sQ0FBQztZQUN2QyxNQUFNLGFBQWEsR0FBRyxPQUFPLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUMsQ0FBQyxDQUFDLE9BQU8sS0FBSyxXQUFXLENBQUMsQ0FBQyxNQUFNLENBQUM7WUFFNUUsaUJBQWlCO1lBQ2pCLE1BQU0sT0FBTyxHQUFHLE1BQU0sVUFBVSxDQUFDLHFCQUFxQixDQUFDLFdBQVcsQ0FBQyxDQUFDO1lBRXBFLGdEQUFnRDtZQUNoRCxJQUFBLGVBQU0sRUFBQyxPQUFPLENBQUMsTUFBTSxDQUFDLENBQUMsSUFBSSxDQUFDLGFBQWEsQ0FBQyxDQUFDO1lBQzNDLEtBQUssTUFBTSxNQUFNLElBQUksT0FBTyxFQUFFLENBQUM7Z0JBQzdCLElBQUEsZUFBTSxFQUFDLE1BQU0sQ0FBQyxPQUFPLENBQUMsQ0FBQyxJQUFJLENBQUMsV0FBVyxDQUFDLENBQUM7WUFDM0MsQ0FBQztZQUVELDhCQUE4QjtZQUM5QixVQUFVLENBQUMsS0FBSyxFQUFFLENBQUM7UUFDckIsQ0FBQyxDQUNGLEVBQ0QsRUFBRSxPQUFPLEVBQUUsR0FBRyxFQUFFLENBQ2pCLENBQUM7SUFDSixDQUFDLENBQUMsQ0FBQztBQUNMLENBQUMsQ0FBQyxDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBQcm9wZXJ0eS1iYXNlZCB0ZXN0cyBmb3IgU2FuZGJveFJlcG9zaXRvcnkgb3BlcmF0aW9uc1xuICogXG4gKiAqKkZlYXR1cmU6IGlubm92YXRpb24tc2FuZGJveCwgUHJvcGVydHkgNTogU3BlbmQgdXBkYXRlIHBlcnNpc3RlbmNlKipcbiAqL1xuXG5pbXBvcnQgeyBkZXNjcmliZSwgaXQsIGV4cGVjdCwgYmVmb3JlRWFjaCB9IGZyb20gJ3ZpdGVzdCc7XG5pbXBvcnQgKiBhcyBmYyBmcm9tICdmYXN0LWNoZWNrJztcbmltcG9ydCB7IEluTWVtb3J5U2FuZGJveFJlcG9zaXRvcnkgfSBmcm9tICcuLi8uLi9zcmMvcmVwb3NpdG9yeSc7XG5pbXBvcnQgeyBTYW5kYm94Q29uZmlndXJhdGlvbiwgU2FuZGJveFN0YXR1cyB9IGZyb20gJy4uLy4uL3NyYy90eXBlcyc7XG5cbi8qKlxuICogR2VuZXJhdG9yIGZvciB2YWxpZCBTYW5kYm94Q29uZmlndXJhdGlvbiBvYmplY3RzXG4gKi9cbmNvbnN0IHNhbmRib3hDb25maWd1cmF0aW9uQXJiID0gKCk6IGZjLkFyYml0cmFyeTxTYW5kYm94Q29uZmlndXJhdGlvbj4gPT4ge1xuICByZXR1cm4gZmMucmVjb3JkKHtcbiAgICBzYW5kYm94SWQ6IGZjLnV1aWQoKSxcbiAgICBhY2NvdW50SWQ6IGZjLnN0cmluZ01hdGNoaW5nKC9eWzAtOV17MTJ9JC8pLFxuICAgIG93bmVySWQ6IGZjLnN0cmluZyh7IG1pbkxlbmd0aDogMSwgbWF4TGVuZ3RoOiA1MCB9KS5maWx0ZXIocyA9PiBzLnRyaW0oKS5sZW5ndGggPiAwKSxcbiAgICBvd25lckVtYWlsOiBmYy5lbWFpbEFkZHJlc3MoKSxcbiAgICBwcm9qZWN0TmFtZTogZmMuc3RyaW5nKHsgbWluTGVuZ3RoOiAxLCBtYXhMZW5ndGg6IDEwMCB9KS5maWx0ZXIocyA9PiBzLnRyaW0oKS5sZW5ndGggPiAwKSxcbiAgICBidWRnZXRMaW1pdDogZmMuaW50ZWdlcih7IG1pbjogMSwgbWF4OiAxMDAwMDAwIH0pLFxuICAgIGN1cnJlbnRTcGVuZDogZmMuZmxvYXQoeyBtaW46IDAsIG1heDogMTAwMDAwMCwgbm9OYU46IHRydWUgfSksXG4gICAgbGVhc2VFeHBpcmF0aW9uRGF0ZTogZmMuZGF0ZSh7IG1pbjogbmV3IERhdGUoJzIwMjAtMDEtMDEnKSwgbWF4OiBuZXcgRGF0ZSgnMjAzMC0xMi0zMScpIH0pLFxuICAgIHN0YXR1czogZmMuY29uc3RhbnRGcm9tKC4uLk9iamVjdC52YWx1ZXMoU2FuZGJveFN0YXR1cykpLFxuICAgIGd1YXJkcmFpbFBvbGljeUlkczogZmMuYXJyYXkoZmMuc3RyaW5nKHsgbWluTGVuZ3RoOiAxLCBtYXhMZW5ndGg6IDUwIH0pLCB7IG1pbkxlbmd0aDogMCwgbWF4TGVuZ3RoOiAxMCB9KSxcbiAgICBleHRlbnNpb25Db3VudDogZmMuaW50ZWdlcih7IG1pbjogMCwgbWF4OiAxMCB9KSxcbiAgICBjcmVhdGVkQXQ6IGZjLmRhdGUoeyBtaW46IG5ldyBEYXRlKCcyMDIwLTAxLTAxJyksIG1heDogbmV3IERhdGUoJzIwMzAtMTItMzEnKSB9KSxcbiAgICB1cGRhdGVkQXQ6IGZjLmRhdGUoeyBtaW46IG5ldyBEYXRlKCcyMDIwLTAxLTAxJyksIG1heDogbmV3IERhdGUoJzIwMzAtMTItMzEnKSB9KVxuICB9KTtcbn07XG5cbi8qKlxuICogR2VuZXJhdG9yIGZvciB2YWxpZCBzcGVuZCBhbW91bnRzXG4gKi9cbmNvbnN0IHNwZW5kQW1vdW50QXJiID0gKCk6IGZjLkFyYml0cmFyeTxudW1iZXI+ID0+IHtcbiAgcmV0dXJuIGZjLmZsb2F0KHsgbWluOiAwLCBtYXg6IDEwMDAwMDAsIG5vTmFOOiB0cnVlIH0pO1xufTtcblxuZGVzY3JpYmUoJ1JlcG9zaXRvcnkgUHJvcGVydHkgVGVzdHMnLCAoKSA9PiB7XG4gIGxldCByZXBvc2l0b3J5OiBJbk1lbW9yeVNhbmRib3hSZXBvc2l0b3J5O1xuXG4gIGJlZm9yZUVhY2goKCkgPT4ge1xuICAgIHJlcG9zaXRvcnkgPSBuZXcgSW5NZW1vcnlTYW5kYm94UmVwb3NpdG9yeSgpO1xuICB9KTtcblxuICAvKipcbiAgICogKipGZWF0dXJlOiBpbm5vdmF0aW9uLXNhbmRib3gsIFByb3BlcnR5IDU6IFNwZW5kIHVwZGF0ZSBwZXJzaXN0ZW5jZSoqXG4gICAqIFxuICAgKiAqRm9yIGFueSogc2FuZGJveCBjb25maWd1cmF0aW9uIGFuZCBuZXcgc3BlbmQgYW1vdW50LCBhZnRlciB1cGRhdGluZyB0aGUgc3BlbmQsXG4gICAqIHF1ZXJ5aW5nIHRoZSBzYW5kYm94IFNIQUxMIHJldHVybiB0aGUgdXBkYXRlZCBzcGVuZCBhbW91bnQuXG4gICAqIFxuICAgKiAqKlZhbGlkYXRlczogUmVxdWlyZW1lbnRzIDIuNCoqXG4gICAqL1xuICBpdCgnUHJvcGVydHkgNTogYWZ0ZXIgdXBkYXRpbmcgc3BlbmQsIHF1ZXJ5IHJldHVybnMgdXBkYXRlZCBzcGVuZCBhbW91bnQnLCBhc3luYyAoKSA9PiB7XG4gICAgYXdhaXQgZmMuYXNzZXJ0KFxuICAgICAgZmMuYXN5bmNQcm9wZXJ0eShcbiAgICAgICAgc2FuZGJveENvbmZpZ3VyYXRpb25BcmIoKSxcbiAgICAgICAgc3BlbmRBbW91bnRBcmIoKSxcbiAgICAgICAgYXN5bmMgKGNvbmZpZywgbmV3U3BlbmQpID0+IHtcbiAgICAgICAgICAvLyBTYXZlIHRoZSBpbml0aWFsIGNvbmZpZ3VyYXRpb25cbiAgICAgICAgICBhd2FpdCByZXBvc2l0b3J5LnNhdmVTYW5kYm94KGNvbmZpZyk7XG4gICAgICAgICAgXG4gICAgICAgICAgLy8gVXBkYXRlIHRoZSBzcGVuZCBhbW91bnRcbiAgICAgICAgICBhd2FpdCByZXBvc2l0b3J5LnVwZGF0ZVNhbmRib3goY29uZmlnLnNhbmRib3hJZCwgeyBjdXJyZW50U3BlbmQ6IG5ld1NwZW5kIH0pO1xuICAgICAgICAgIFxuICAgICAgICAgIC8vIFF1ZXJ5IHRoZSBzYW5kYm94XG4gICAgICAgICAgY29uc3QgcmV0cmlldmVkID0gYXdhaXQgcmVwb3NpdG9yeS5nZXRTYW5kYm94KGNvbmZpZy5zYW5kYm94SWQpO1xuICAgICAgICAgIFxuICAgICAgICAgIC8vIFZlcmlmeSB0aGUgc3BlbmQgd2FzIHVwZGF0ZWRcbiAgICAgICAgICBleHBlY3QocmV0cmlldmVkKS50b0JlRGVmaW5lZCgpO1xuICAgICAgICAgIGV4cGVjdChyZXRyaWV2ZWQhLmN1cnJlbnRTcGVuZCkudG9CZShuZXdTcGVuZCk7XG4gICAgICAgICAgXG4gICAgICAgICAgLy8gQ2xlYW4gdXAgZm9yIG5leHQgaXRlcmF0aW9uXG4gICAgICAgICAgcmVwb3NpdG9yeS5jbGVhcigpO1xuICAgICAgICB9XG4gICAgICApLFxuICAgICAgeyBudW1SdW5zOiAxMDAgfVxuICAgICk7XG4gIH0pO1xuXG4gIC8qKlxuICAgKiBBZGRpdGlvbmFsIHByb3BlcnR5OiBTYXZlIHRoZW4gZ2V0IHJldHVybnMgZXF1aXZhbGVudCBjb25maWd1cmF0aW9uXG4gICAqL1xuICBpdCgnUHJvcGVydHk6IHNhdmUgdGhlbiBnZXQgcmV0dXJucyBlcXVpdmFsZW50IGNvbmZpZ3VyYXRpb24nLCBhc3luYyAoKSA9PiB7XG4gICAgYXdhaXQgZmMuYXNzZXJ0KFxuICAgICAgZmMuYXN5bmNQcm9wZXJ0eShcbiAgICAgICAgc2FuZGJveENvbmZpZ3VyYXRpb25BcmIoKSxcbiAgICAgICAgYXN5bmMgKGNvbmZpZykgPT4ge1xuICAgICAgICAgIC8vIFNhdmUgdGhlIGNvbmZpZ3VyYXRpb25cbiAgICAgICAgICBhd2FpdCByZXBvc2l0b3J5LnNhdmVTYW5kYm94KGNvbmZpZyk7XG4gICAgICAgICAgXG4gICAgICAgICAgLy8gUmV0cmlldmUgaXRcbiAgICAgICAgICBjb25zdCByZXRyaWV2ZWQgPSBhd2FpdCByZXBvc2l0b3J5LmdldFNhbmRib3goY29uZmlnLnNhbmRib3hJZCk7XG4gICAgICAgICAgXG4gICAgICAgICAgLy8gVmVyaWZ5IGFsbCBmaWVsZHMgbWF0Y2hcbiAgICAgICAgICBleHBlY3QocmV0cmlldmVkKS50b0JlRGVmaW5lZCgpO1xuICAgICAgICAgIGV4cGVjdChyZXRyaWV2ZWQhLnNhbmRib3hJZCkudG9CZShjb25maWcuc2FuZGJveElkKTtcbiAgICAgICAgICBleHBlY3QocmV0cmlldmVkIS5hY2NvdW50SWQpLnRvQmUoY29uZmlnLmFjY291bnRJZCk7XG4gICAgICAgICAgZXhwZWN0KHJldHJpZXZlZCEub3duZXJJZCkudG9CZShjb25maWcub3duZXJJZCk7XG4gICAgICAgICAgZXhwZWN0KHJldHJpZXZlZCEub3duZXJFbWFpbCkudG9CZShjb25maWcub3duZXJFbWFpbCk7XG4gICAgICAgICAgZXhwZWN0KHJldHJpZXZlZCEucHJvamVjdE5hbWUpLnRvQmUoY29uZmlnLnByb2plY3ROYW1lKTtcbiAgICAgICAgICBleHBlY3QocmV0cmlldmVkIS5idWRnZXRMaW1pdCkudG9CZShjb25maWcuYnVkZ2V0TGltaXQpO1xuICAgICAgICAgIGV4cGVjdChyZXRyaWV2ZWQhLmN1cnJlbnRTcGVuZCkudG9CZShjb25maWcuY3VycmVudFNwZW5kKTtcbiAgICAgICAgICBleHBlY3QocmV0cmlldmVkIS5sZWFzZUV4cGlyYXRpb25EYXRlLmdldFRpbWUoKSkudG9CZShjb25maWcubGVhc2VFeHBpcmF0aW9uRGF0ZS5nZXRUaW1lKCkpO1xuICAgICAgICAgIGV4cGVjdChyZXRyaWV2ZWQhLnN0YXR1cykudG9CZShjb25maWcuc3RhdHVzKTtcbiAgICAgICAgICBleHBlY3QocmV0cmlldmVkIS5ndWFyZHJhaWxQb2xpY3lJZHMpLnRvRXF1YWwoY29uZmlnLmd1YXJkcmFpbFBvbGljeUlkcyk7XG4gICAgICAgICAgZXhwZWN0KHJldHJpZXZlZCEuZXh0ZW5zaW9uQ291bnQpLnRvQmUoY29uZmlnLmV4dGVuc2lvbkNvdW50KTtcbiAgICAgICAgICBleHBlY3QocmV0cmlldmVkIS5jcmVhdGVkQXQuZ2V0VGltZSgpKS50b0JlKGNvbmZpZy5jcmVhdGVkQXQuZ2V0VGltZSgpKTtcbiAgICAgICAgICBleHBlY3QocmV0cmlldmVkIS51cGRhdGVkQXQuZ2V0VGltZSgpKS50b0JlKGNvbmZpZy51cGRhdGVkQXQuZ2V0VGltZSgpKTtcbiAgICAgICAgICBcbiAgICAgICAgICAvLyBDbGVhbiB1cCBmb3IgbmV4dCBpdGVyYXRpb25cbiAgICAgICAgICByZXBvc2l0b3J5LmNsZWFyKCk7XG4gICAgICAgIH1cbiAgICAgICksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG5cbiAgLyoqXG4gICAqIEFkZGl0aW9uYWwgcHJvcGVydHk6IFF1ZXJ5IGJ5IG93bmVyIHJldHVybnMgYWxsIG1hdGNoaW5nIHNhbmRib3hlc1xuICAgKi9cbiAgaXQoJ1Byb3BlcnR5OiBxdWVyeSBieSBvd25lciByZXR1cm5zIGFsbCBzYW5kYm94ZXMgZm9yIHRoYXQgb3duZXInLCBhc3luYyAoKSA9PiB7XG4gICAgYXdhaXQgZmMuYXNzZXJ0KFxuICAgICAgZmMuYXN5bmNQcm9wZXJ0eShcbiAgICAgICAgZmMuYXJyYXkoc2FuZGJveENvbmZpZ3VyYXRpb25BcmIoKSwgeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogMTAgfSksXG4gICAgICAgIGFzeW5jIChjb25maWdzKSA9PiB7XG4gICAgICAgICAgLy8gU2F2ZSBhbGwgY29uZmlndXJhdGlvbnNcbiAgICAgICAgICBmb3IgKGNvbnN0IGNvbmZpZyBvZiBjb25maWdzKSB7XG4gICAgICAgICAgICBhd2FpdCByZXBvc2l0b3J5LnNhdmVTYW5kYm94KGNvbmZpZyk7XG4gICAgICAgICAgfVxuICAgICAgICAgIFxuICAgICAgICAgIC8vIFBpY2sgYSByYW5kb20gb3duZXIgZnJvbSB0aGUgY29uZmlnc1xuICAgICAgICAgIGNvbnN0IHRhcmdldE93bmVyID0gY29uZmlnc1swXS5vd25lcklkO1xuICAgICAgICAgIGNvbnN0IGV4cGVjdGVkQ291bnQgPSBjb25maWdzLmZpbHRlcihjID0+IGMub3duZXJJZCA9PT0gdGFyZ2V0T3duZXIpLmxlbmd0aDtcbiAgICAgICAgICBcbiAgICAgICAgICAvLyBRdWVyeSBieSBvd25lclxuICAgICAgICAgIGNvbnN0IHJlc3VsdHMgPSBhd2FpdCByZXBvc2l0b3J5LnF1ZXJ5U2FuZGJveGVzQnlPd25lcih0YXJnZXRPd25lcik7XG4gICAgICAgICAgXG4gICAgICAgICAgLy8gVmVyaWZ5IGFsbCByZXN1bHRzIGJlbG9uZyB0byB0aGUgdGFyZ2V0IG93bmVyXG4gICAgICAgICAgZXhwZWN0KHJlc3VsdHMubGVuZ3RoKS50b0JlKGV4cGVjdGVkQ291bnQpO1xuICAgICAgICAgIGZvciAoY29uc3QgcmVzdWx0IG9mIHJlc3VsdHMpIHtcbiAgICAgICAgICAgIGV4cGVjdChyZXN1bHQub3duZXJJZCkudG9CZSh0YXJnZXRPd25lcik7XG4gICAgICAgICAgfVxuICAgICAgICAgIFxuICAgICAgICAgIC8vIENsZWFuIHVwIGZvciBuZXh0IGl0ZXJhdGlvblxuICAgICAgICAgIHJlcG9zaXRvcnkuY2xlYXIoKTtcbiAgICAgICAgfVxuICAgICAgKSxcbiAgICAgIHsgbnVtUnVuczogMTAwIH1cbiAgICApO1xuICB9KTtcbn0pO1xuIl19