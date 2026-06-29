"use strict";
/**
 * Property-based tests for budget evaluation
 *
 * **Feature: innovation-sandbox, Property 3: Budget 80% threshold triggers warning**
 * **Feature: innovation-sandbox, Property 4: Budget 100% threshold triggers restriction**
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
const budget_1 = require("../../src/budget");
const types_1 = require("../../src/types");
/**
 * Generator for a base SandboxConfiguration with customizable budget fields
 */
const baseSandboxConfigArb = (budgetLimit, currentSpend) => {
    return fc.record({
        sandboxId: fc.uuid(),
        accountId: fc.stringMatching(/^[0-9]{12}$/),
        ownerId: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
        ownerEmail: fc.emailAddress(),
        projectName: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
        budgetLimit: budgetLimit,
        currentSpend: currentSpend,
        leaseExpirationDate: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }),
        status: fc.constantFrom(...Object.values(types_1.SandboxStatus)),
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
const warningZoneConfigArb = () => {
    // Use minimum budget of 5 to ensure warning zone exists (80% = 4, 99% = 4)
    return fc.integer({ min: 5, max: 1000000 }).chain(budgetLimit => {
        // Generate spend between 80% (inclusive) and 100% (exclusive) of budget
        const minSpend = Math.ceil(budgetLimit * 0.8);
        const maxSpend = budgetLimit - 1; // Just under 100%
        return baseSandboxConfigArb(fc.constant(budgetLimit), fc.integer({ min: minSpend, max: maxSpend }));
    });
};
/**
 * Generator for configurations with spend >= 100% of budget (RESTRICT zone)
 */
const restrictZoneConfigArb = () => {
    return fc.integer({ min: 1, max: 1000000 }).chain(budgetLimit => {
        // Generate spend >= 100% of budget
        return baseSandboxConfigArb(fc.constant(budgetLimit), fc.integer({ min: budgetLimit, max: budgetLimit * 2 }));
    });
};
/**
 * Generator for configurations with spend < 80% of budget (OK zone)
 */
const okZoneConfigArb = () => {
    return fc.integer({ min: 2, max: 1000000 }).chain(budgetLimit => {
        // Generate spend < 80% of budget
        const maxSpend = Math.floor(budgetLimit * 0.8) - 1;
        if (maxSpend < 0) {
            return baseSandboxConfigArb(fc.constant(budgetLimit), fc.constant(0));
        }
        return baseSandboxConfigArb(fc.constant(budgetLimit), fc.integer({ min: 0, max: maxSpend }));
    });
};
(0, vitest_1.describe)('Budget Evaluation Property Tests', () => {
    /**
     * **Feature: innovation-sandbox, Property 3: Budget 80% threshold triggers warning**
     *
     * *For any* sandbox configuration where currentSpend >= 0.8 * budgetLimit and
     * currentSpend < budgetLimit, the budget evaluation function SHALL return a WARNING alert type.
     *
     * **Validates: Requirements 2.2**
     */
    (0, vitest_1.it)('Property 3: Budget 80% threshold triggers warning', () => {
        fc.assert(fc.property(warningZoneConfigArb(), (config) => {
            const result = (0, budget_1.evaluateBudget)(config);
            // Verify the config is in the warning zone
            const spendRatio = config.currentSpend / config.budgetLimit;
            (0, vitest_1.expect)(spendRatio).toBeGreaterThanOrEqual(0.8);
            (0, vitest_1.expect)(spendRatio).toBeLessThan(1.0);
            // Verify the result is WARNING
            (0, vitest_1.expect)(result).toBe(budget_1.BudgetEvaluationResult.WARNING);
        }), { numRuns: 100 });
    });
    /**
     * **Feature: innovation-sandbox, Property 4: Budget 100% threshold triggers restriction**
     *
     * *For any* sandbox configuration where currentSpend >= budgetLimit,
     * the budget evaluation function SHALL return a RESTRICT alert type.
     *
     * **Validates: Requirements 2.3**
     */
    (0, vitest_1.it)('Property 4: Budget 100% threshold triggers restriction', () => {
        fc.assert(fc.property(restrictZoneConfigArb(), (config) => {
            const result = (0, budget_1.evaluateBudget)(config);
            // Verify the config is in the restrict zone
            (0, vitest_1.expect)(config.currentSpend).toBeGreaterThanOrEqual(config.budgetLimit);
            // Verify the result is RESTRICT
            (0, vitest_1.expect)(result).toBe(budget_1.BudgetEvaluationResult.RESTRICT);
        }), { numRuns: 100 });
    });
    /**
     * Additional property: OK zone returns OK
     *
     * *For any* sandbox configuration where currentSpend < 0.8 * budgetLimit,
     * the budget evaluation function SHALL return OK.
     */
    (0, vitest_1.it)('Property 3/4 complement: Budget below 80% returns OK', () => {
        fc.assert(fc.property(okZoneConfigArb(), (config) => {
            const result = (0, budget_1.evaluateBudget)(config);
            // Verify the config is in the OK zone
            const spendRatio = config.currentSpend / config.budgetLimit;
            (0, vitest_1.expect)(spendRatio).toBeLessThan(0.8);
            // Verify the result is OK
            (0, vitest_1.expect)(result).toBe(budget_1.BudgetEvaluationResult.OK);
        }), { numRuns: 100 });
    });
});
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYnVkZ2V0LnByb3BlcnR5LnRlc3QuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi90ZXN0cy9wcm9wZXJ0eS9idWRnZXQucHJvcGVydHkudGVzdC50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUE7Ozs7O0dBS0c7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBRUgsbUNBQThDO0FBQzlDLCtDQUFpQztBQUNqQyw2Q0FBMEU7QUFDMUUsMkNBQXNFO0FBRXRFOztHQUVHO0FBQ0gsTUFBTSxvQkFBb0IsR0FBRyxDQUMzQixXQUFpQyxFQUNqQyxZQUFrQyxFQUNFLEVBQUU7SUFDdEMsT0FBTyxFQUFFLENBQUMsTUFBTSxDQUFDO1FBQ2YsU0FBUyxFQUFFLEVBQUUsQ0FBQyxJQUFJLEVBQUU7UUFDcEIsU0FBUyxFQUFFLEVBQUUsQ0FBQyxjQUFjLENBQUMsYUFBYSxDQUFDO1FBQzNDLE9BQU8sRUFBRSxFQUFFLENBQUMsTUFBTSxDQUFDLEVBQUUsU0FBUyxFQUFFLENBQUMsRUFBRSxTQUFTLEVBQUUsRUFBRSxFQUFFLENBQUMsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUMsTUFBTSxHQUFHLENBQUMsQ0FBQztRQUNwRixVQUFVLEVBQUUsRUFBRSxDQUFDLFlBQVksRUFBRTtRQUM3QixXQUFXLEVBQUUsRUFBRSxDQUFDLE1BQU0sQ0FBQyxFQUFFLFNBQVMsRUFBRSxDQUFDLEVBQUUsU0FBUyxFQUFFLEdBQUcsRUFBRSxDQUFDLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUMsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDLE1BQU0sR0FBRyxDQUFDLENBQUM7UUFDekYsV0FBVyxFQUFFLFdBQVc7UUFDeEIsWUFBWSxFQUFFLFlBQVk7UUFDMUIsbUJBQW1CLEVBQUUsRUFBRSxDQUFDLElBQUksQ0FBQyxFQUFFLEdBQUcsRUFBRSxJQUFJLElBQUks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Q0FBQztBQUNMLENBQUMsQ0FBQyxDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBQcm9wZXJ0eS1iYXNlZCB0ZXN0cyBmb3IgYnVkZ2V0IGV2YWx1YXRpb25cbiAqIFxuICogKipGZWF0dXJlOiBpbm5vdmF0aW9uLXNhbmRib3gsIFByb3BlcnR5IDM6IEJ1ZGdldCA4MCUgdGhyZXNob2xkIHRyaWdnZXJzIHdhcm5pbmcqKlxuICogKipGZWF0dXJlOiBpbm5vdmF0aW9uLXNhbmRib3gsIFByb3BlcnR5IDQ6IEJ1ZGdldCAxMDAlIHRocmVzaG9sZCB0cmlnZ2VycyByZXN0cmljdGlvbioqXG4gKi9cblxuaW1wb3J0IHsgZGVzY3JpYmUsIGl0LCBleHBlY3QgfSBmcm9tICd2aXRlc3QnO1xuaW1wb3J0ICogYXMgZmMgZnJvbSAnZmFzdC1jaGVjayc7XG5pbXBvcnQgeyBldmFsdWF0ZUJ1ZGdldCwgQnVkZ2V0RXZhbHVhdGlvblJlc3VsdCB9IGZyb20gJy4uLy4uL3NyYy9idWRnZXQnO1xuaW1wb3J0IHsgU2FuZGJveENvbmZpZ3VyYXRpb24sIFNhbmRib3hTdGF0dXMgfSBmcm9tICcuLi8uLi9zcmMvdHlwZXMnO1xuXG4vKipcbiAqIEdlbmVyYXRvciBmb3IgYSBiYXNlIFNhbmRib3hDb25maWd1cmF0aW9uIHdpdGggY3VzdG9taXphYmxlIGJ1ZGdldCBmaWVsZHNcbiAqL1xuY29uc3QgYmFzZVNhbmRib3hDb25maWdBcmIgPSAoXG4gIGJ1ZGdldExpbWl0OiBmYy5BcmJpdHJhcnk8bnVtYmVyPixcbiAgY3VycmVudFNwZW5kOiBmYy5BcmJpdHJhcnk8bnVtYmVyPlxuKTogZmMuQXJiaXRyYXJ5PFNhbmRib3hDb25maWd1cmF0aW9uPiA9PiB7XG4gIHJldHVybiBmYy5yZWNvcmQoe1xuICAgIHNhbmRib3hJZDogZmMudXVpZCgpLFxuICAgIGFjY291bnRJZDogZmMuc3RyaW5nTWF0Y2hpbmcoL15bMC05XXsxMn0kLyksXG4gICAgb3duZXJJZDogZmMuc3RyaW5nKHsgbWluTGVuZ3RoOiAxLCBtYXhMZW5ndGg6IDUwIH0pLmZpbHRlcihzID0+IHMudHJpbSgpLmxlbmd0aCA+IDApLFxuICAgIG93bmVyRW1haWw6IGZjLmVtYWlsQWRkcmVzcygpLFxuICAgIHByb2plY3ROYW1lOiBmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogMTAwIH0pLmZpbHRlcihzID0+IHMudHJpbSgpLmxlbmd0aCA+IDApLFxuICAgIGJ1ZGdldExpbWl0OiBidWRnZXRMaW1pdCxcbiAgICBjdXJyZW50U3BlbmQ6IGN1cnJlbnRTcGVuZCxcbiAgICBsZWFzZUV4cGlyYXRpb25EYXRlOiBmYy5kYXRlKHsgbWluOiBuZXcgRGF0ZSgnMjAyMC0wMS0wMScpLCBtYXg6IG5ldyBEYXRlKCcyMDMwLTEyLTMxJykgfSksXG4gICAgc3RhdHVzOiBmYy5jb25zdGFudEZyb20oLi4uT2JqZWN0LnZhbHVlcyhTYW5kYm94U3RhdHVzKSksXG4gICAgZ3VhcmRyYWlsUG9saWN5SWRzOiBmYy5hcnJheShmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogNTAgfSksIHsgbWluTGVuZ3RoOiAwLCBtYXhMZW5ndGg6IDEwIH0pLFxuICAgIGV4dGVuc2lvbkNvdW50OiBmYy5pbnRlZ2VyKHsgbWluOiAwLCBtYXg6IDEwIH0pLFxuICAgIGNyZWF0ZWRBdDogZmMuZGF0ZSh7IG1pbjogbmV3IERhdGUoJzIwMjAtMDEtMDEnKSwgbWF4OiBuZXcgRGF0ZSgnMjAzMC0xMi0zMScpIH0pLFxuICAgIHVwZGF0ZWRBdDogZmMuZGF0ZSh7IG1pbjogbmV3IERhdGUoJzIwMjAtMDEtMDEnKSwgbWF4OiBuZXcgRGF0ZSgnMjAzMC0xMi0zMScpIH0pXG4gIH0pO1xufTtcblxuLyoqXG4gKiBHZW5lcmF0b3IgZm9yIGNvbmZpZ3VyYXRpb25zIHdpdGggc3BlbmQgYmV0d2VlbiA4MCUgYW5kIDk5Ljk5JSBvZiBidWRnZXQgKFdBUk5JTkcgem9uZSlcbiAqIFdlIG5lZWQgYnVkZ2V0TGltaXQgPj0gNSB0byBlbnN1cmUgdGhlcmUncyBhIHZhbGlkIHdhcm5pbmcgem9uZSAoODAlIHRvIDwxMDAlKVxuICovXG5jb25zdCB3YXJuaW5nWm9uZUNvbmZpZ0FyYiA9ICgpOiBmYy5BcmJpdHJhcnk8U2FuZGJveENvbmZpZ3VyYXRpb24+ID0+IHtcbiAgLy8gVXNlIG1pbmltdW0gYnVkZ2V0IG9mIDUgdG8gZW5zdXJlIHdhcm5pbmcgem9uZSBleGlzdHMgKDgwJSA9IDQsIDk5JSA9IDQpXG4gIHJldHVybiBmYy5pbnRlZ2VyKHsgbWluOiA1LCBtYXg6IDEwMDAwMDAgfSkuY2hhaW4oYnVkZ2V0TGltaXQgPT4ge1xuICAgIC8vIEdlbmVyYXRlIHNwZW5kIGJldHdlZW4gODAlIChpbmNsdXNpdmUpIGFuZCAxMDAlIChleGNsdXNpdmUpIG9mIGJ1ZGdldFxuICAgIGNvbnN0IG1pblNwZW5kID0gTWF0aC5jZWlsKGJ1ZGdldExpbWl0ICogMC44KTtcbiAgICBjb25zdCBtYXhTcGVuZCA9IGJ1ZGdldExpbWl0IC0gMTsgLy8gSnVzdCB1bmRlciAxMDAlXG4gICAgXG4gICAgcmV0dXJuIGJhc2VTYW5kYm94Q29uZmlnQXJiKFxuICAgICAgZmMuY29uc3RhbnQoYnVkZ2V0TGltaXQpLFxuICAgICAgZmMuaW50ZWdlcih7IG1pbjogbWluU3BlbmQsIG1heDogbWF4U3BlbmQgfSlcbiAgICApO1xuICB9KTtcbn07XG5cbi8qKlxuICogR2VuZXJhdG9yIGZvciBjb25maWd1cmF0aW9ucyB3aXRoIHNwZW5kID49IDEwMCUgb2YgYnVkZ2V0IChSRVNUUklDVCB6b25lKVxuICovXG5jb25zdCByZXN0cmljdFpvbmVDb25maWdBcmIgPSAoKTogZmMuQXJiaXRyYXJ5PFNhbmRib3hDb25maWd1cmF0aW9uPiA9PiB7XG4gIHJldHVybiBmYy5pbnRlZ2VyKHsgbWluOiAxLCBtYXg6IDEwMDAwMDAgfSkuY2hhaW4oYnVkZ2V0TGltaXQgPT4ge1xuICAgIC8vIEdlbmVyYXRlIHNwZW5kID49IDEwMCUgb2YgYnVkZ2V0XG4gICAgcmV0dXJuIGJhc2VTYW5kYm94Q29uZmlnQXJiKFxuICAgICAgZmMuY29uc3RhbnQoYnVkZ2V0TGltaXQpLFxuICAgICAgZmMuaW50ZWdlcih7IG1pbjogYnVkZ2V0TGltaXQsIG1heDogYnVkZ2V0TGltaXQgKiAyIH0pXG4gICAgKTtcbiAgfSk7XG59O1xuXG4vKipcbiAqIEdlbmVyYXRvciBmb3IgY29uZmlndXJhdGlvbnMgd2l0aCBzcGVuZCA8IDgwJSBvZiBidWRnZXQgKE9LIHpvbmUpXG4gKi9cbmNvbnN0IG9rWm9uZUNvbmZpZ0FyYiA9ICgpOiBmYy5BcmJpdHJhcnk8U2FuZGJveENvbmZpZ3VyYXRpb24+ID0+IHtcbiAgcmV0dXJuIGZjLmludGVnZXIoeyBtaW46IDIsIG1heDogMTAwMDAwMCB9KS5jaGFpbihidWRnZXRMaW1pdCA9PiB7XG4gICAgLy8gR2VuZXJhdGUgc3BlbmQgPCA4MCUgb2YgYnVkZ2V0XG4gICAgY29uc3QgbWF4U3BlbmQgPSBNYXRoLmZsb29yKGJ1ZGdldExpbWl0ICogMC44KSAtIDE7XG4gICAgXG4gICAgaWYgKG1heFNwZW5kIDwgMCkge1xuICAgICAgcmV0dXJuIGJhc2VTYW5kYm94Q29uZmlnQXJiKFxuICAgICAgICBmYy5jb25zdGFudChidWRnZXRMaW1pdCksXG4gICAgICAgIGZjLmNvbnN0YW50KDApXG4gICAgICApO1xuICAgIH1cbiAgICBcbiAgICByZXR1cm4gYmFzZVNhbmRib3hDb25maWdBcmIoXG4gICAgICBmYy5jb25zdGFudChidWRnZXRMaW1pdCksXG4gICAgICBmYy5pbnRlZ2VyKHsgbWluOiAwLCBtYXg6IG1heFNwZW5kIH0pXG4gICAgKTtcbiAgfSk7XG59O1xuXG5kZXNjcmliZSgnQnVkZ2V0IEV2YWx1YXRpb24gUHJvcGVydHkgVGVzdHMnLCAoKSA9PiB7XG4gIC8qKlxuICAgKiAqKkZlYXR1cmU6IGlubm92YXRpb24tc2FuZGJveCwgUHJvcGVydHkgMzogQnVkZ2V0IDgwJSB0aHJlc2hvbGQgdHJpZ2dlcnMgd2FybmluZyoqXG4gICAqIFxuICAgKiAqRm9yIGFueSogc2FuZGJveCBjb25maWd1cmF0aW9uIHdoZXJlIGN1cnJlbnRTcGVuZCA+PSAwLjggKiBidWRnZXRMaW1pdCBhbmQgXG4gICAqIGN1cnJlbnRTcGVuZCA8IGJ1ZGdldExpbWl0LCB0aGUgYnVkZ2V0IGV2YWx1YXRpb24gZnVuY3Rpb24gU0hBTEwgcmV0dXJuIGEgV0FSTklORyBhbGVydCB0eXBlLlxuICAgKiBcbiAgICogKipWYWxpZGF0ZXM6IFJlcXVpcmVtZW50cyAyLjIqKlxuICAgKi9cbiAgaXQoJ1Byb3BlcnR5IDM6IEJ1ZGdldCA4MCUgdGhyZXNob2xkIHRyaWdnZXJzIHdhcm5pbmcnLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkod2FybmluZ1pvbmVDb25maWdBcmIoKSwgKGNvbmZpZykgPT4ge1xuICAgICAgICBjb25zdCByZXN1bHQgPSBldmFsdWF0ZUJ1ZGdldChjb25maWcpO1xuICAgICAgICBcbiAgICAgICAgLy8gVmVyaWZ5IHRoZSBjb25maWcgaXMgaW4gdGhlIHdhcm5pbmcgem9uZVxuICAgICAgICBjb25zdCBzcGVuZFJhdGlvID0gY29uZmlnLmN1cnJlbnRTcGVuZCAvIGNvbmZpZy5idWRnZXRMaW1pdDtcbiAgICAgICAgZXhwZWN0KHNwZW5kUmF0aW8pLnRvQmVHcmVhdGVyVGhhbk9yRXF1YWwoMC44KTtcbiAgICAgICAgZXhwZWN0KHNwZW5kUmF0aW8pLnRvQmVMZXNzVGhhbigxLjApO1xuICAgICAgICBcbiAgICAgICAgLy8gVmVyaWZ5IHRoZSByZXN1bHQgaXMgV0FSTklOR1xuICAgICAgICBleHBlY3QocmVzdWx0KS50b0JlKEJ1ZGdldEV2YWx1YXRpb25SZXN1bHQuV0FSTklORyk7XG4gICAgICB9KSxcbiAgICAgIHsgbnVtUnVuczogMTAwIH1cbiAgICApO1xuICB9KTtcblxuICAvKipcbiAgICogKipGZWF0dXJlOiBpbm5vdmF0aW9uLXNhbmRib3gsIFByb3BlcnR5IDQ6IEJ1ZGdldCAxMDAlIHRocmVzaG9sZCB0cmlnZ2VycyByZXN0cmljdGlvbioqXG4gICAqIFxuICAgKiAqRm9yIGFueSogc2FuZGJveCBjb25maWd1cmF0aW9uIHdoZXJlIGN1cnJlbnRTcGVuZCA+PSBidWRnZXRMaW1pdCwgXG4gICAqIHRoZSBidWRnZXQgZXZhbHVhdGlvbiBmdW5jdGlvbiBTSEFMTCByZXR1cm4gYSBSRVNUUklDVCBhbGVydCB0eXBlLlxuICAgKiBcbiAgICogKipWYWxpZGF0ZXM6IFJlcXVpcmVtZW50cyAyLjMqKlxuICAgKi9cbiAgaXQoJ1Byb3BlcnR5IDQ6IEJ1ZGdldCAxMDAlIHRocmVzaG9sZCB0cmlnZ2VycyByZXN0cmljdGlvbicsICgpID0+IHtcbiAgICBmYy5hc3NlcnQoXG4gICAgICBmYy5wcm9wZXJ0eShyZXN0cmljdFpvbmVDb25maWdBcmIoKSwgKGNvbmZpZykgPT4ge1xuICAgICAgICBjb25zdCByZXN1bHQgPSBldmFsdWF0ZUJ1ZGdldChjb25maWcpO1xuICAgICAgICBcbiAgICAgICAgLy8gVmVyaWZ5IHRoZSBjb25maWcgaXMgaW4gdGhlIHJlc3RyaWN0IHpvbmVcbiAgICAgICAgZXhwZWN0KGNvbmZpZy5jdXJyZW50U3BlbmQpLnRvQmVHcmVhdGVyVGhhbk9yRXF1YWwoY29uZmlnLmJ1ZGdldExpbWl0KTtcbiAgICAgICAgXG4gICAgICAgIC8vIFZlcmlmeSB0aGUgcmVzdWx0IGlzIFJFU1RSSUNUXG4gICAgICAgIGV4cGVjdChyZXN1bHQpLnRvQmUoQnVkZ2V0RXZhbHVhdGlvblJlc3VsdC5SRVNUUklDVCk7XG4gICAgICB9KSxcbiAgICAgIHsgbnVtUnVuczogMTAwIH1cbiAgICApO1xuICB9KTtcblxuICAvKipcbiAgICogQWRkaXRpb25hbCBwcm9wZXJ0eTogT0sgem9uZSByZXR1cm5zIE9LXG4gICAqIFxuICAgKiAqRm9yIGFueSogc2FuZGJveCBjb25maWd1cmF0aW9uIHdoZXJlIGN1cnJlbnRTcGVuZCA8IDAuOCAqIGJ1ZGdldExpbWl0LFxuICAgKiB0aGUgYnVkZ2V0IGV2YWx1YXRpb24gZnVuY3Rpb24gU0hBTEwgcmV0dXJuIE9LLlxuICAgKi9cbiAgaXQoJ1Byb3BlcnR5IDMvNCBjb21wbGVtZW50OiBCdWRnZXQgYmVsb3cgODAlIHJldHVybnMgT0snLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkob2tab25lQ29uZmlnQXJiKCksIChjb25maWcpID0+IHtcbiAgICAgICAgY29uc3QgcmVzdWx0ID0gZXZhbHVhdGVCdWRnZXQoY29uZmlnKTtcbiAgICAgICAgXG4gICAgICAgIC8vIFZlcmlmeSB0aGUgY29uZmlnIGlzIGluIHRoZSBPSyB6b25lXG4gICAgICAgIGNvbnN0IHNwZW5kUmF0aW8gPSBjb25maWcuY3VycmVudFNwZW5kIC8gY29uZmlnLmJ1ZGdldExpbWl0O1xuICAgICAgICBleHBlY3Qoc3BlbmRSYXRpbykudG9CZUxlc3NUaGFuKDAuOCk7XG4gICAgICAgIFxuICAgICAgICAvLyBWZXJpZnkgdGhlIHJlc3VsdCBpcyBPS1xuICAgICAgICBleHBlY3QocmVzdWx0KS50b0JlKEJ1ZGdldEV2YWx1YXRpb25SZXN1bHQuT0spO1xuICAgICAgfSksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG59KTtcbiJdfQ==