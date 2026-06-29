"use strict";
/**
 * Property-based tests for Inventory service
 *
 * **Feature: innovation-sandbox, Property 10: Inventory query returns complete records**
 * **Feature: innovation-sandbox, Property 11: Inventory filtering returns matching records**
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
const inventory_1 = require("../../src/inventory");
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
 * Generator for SandboxQuery with optional filters
 */
const sandboxQueryArb = () => {
    return fc.record({
        status: fc.option(fc.constantFrom(...Object.values(types_1.SandboxStatus)), { nil: undefined }),
        ownerId: fc.option(fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0), { nil: undefined }),
        createdAfter: fc.option(fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }), { nil: undefined }),
        createdBefore: fc.option(fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }), { nil: undefined })
    });
};
(0, vitest_1.describe)('Inventory Property Tests', () => {
    /**
     * **Feature: innovation-sandbox, Property 10: Inventory query returns complete records**
     *
     * *For any* set of sandbox configurations stored in the system, an inventory query
     * SHALL return all sandboxes, and each returned sandbox SHALL include: accountId,
     * ownerId, createdAt, leaseExpirationDate, and currentSpend.
     *
     * **Validates: Requirements 6.1, 6.2**
     */
    (0, vitest_1.it)('Property 10: Inventory query returns complete records with all required fields', () => {
        fc.assert(fc.property(fc.array(sandboxConfigurationArb(), { minLength: 0, maxLength: 20 }), (sandboxes) => {
            // Query with no filters should return all sandboxes
            const result = (0, inventory_1.querySandboxes)(sandboxes, {});
            // Verify count matches
            (0, vitest_1.expect)(result.totalCount).toBe(sandboxes.length);
            (0, vitest_1.expect)(result.sandboxes.length).toBe(sandboxes.length);
            // Verify each returned record has all required display fields
            for (const record of result.sandboxes) {
                // Required fields per Requirements 6.2
                (0, vitest_1.expect)(record.accountId).toBeDefined();
                (0, vitest_1.expect)(typeof record.accountId).toBe('string');
                (0, vitest_1.expect)(record.ownerId).toBeDefined();
                (0, vitest_1.expect)(typeof record.ownerId).toBe('string');
                (0, vitest_1.expect)(record.createdAt).toBeDefined();
                (0, vitest_1.expect)(record.createdAt instanceof Date).toBe(true);
                (0, vitest_1.expect)(record.leaseExpirationDate).toBeDefined();
                (0, vitest_1.expect)(record.leaseExpirationDate instanceof Date).toBe(true);
                (0, vitest_1.expect)(record.currentSpend).toBeDefined();
                (0, vitest_1.expect)(typeof record.currentSpend).toBe('number');
                // Additional fields that should be present
                (0, vitest_1.expect)(record.sandboxId).toBeDefined();
                (0, vitest_1.expect)(record.ownerEmail).toBeDefined();
                (0, vitest_1.expect)(record.projectName).toBeDefined();
                (0, vitest_1.expect)(record.budgetLimit).toBeDefined();
                (0, vitest_1.expect)(record.status).toBeDefined();
            }
            // Verify all original sandboxes are represented in results
            const resultIds = new Set(result.sandboxes.map(s => s.sandboxId));
            for (const sandbox of sandboxes) {
                (0, vitest_1.expect)(resultIds.has(sandbox.sandboxId)).toBe(true);
            }
        }), { numRuns: 100 });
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
    (0, vitest_1.it)('Property 11: Inventory filtering returns only and all matching records', () => {
        fc.assert(fc.property(fc.array(sandboxConfigurationArb(), { minLength: 0, maxLength: 20 }), sandboxQueryArb(), (sandboxes, query) => {
            const result = (0, inventory_1.querySandboxes)(sandboxes, query);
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
            (0, vitest_1.expect)(result.totalCount).toBe(expectedMatches.length);
            (0, vitest_1.expect)(result.sandboxes.length).toBe(expectedMatches.length);
            // Verify all returned records match the filter criteria
            for (const record of result.sandboxes) {
                if (query.status !== undefined) {
                    (0, vitest_1.expect)(record.status).toBe(query.status);
                }
                if (query.ownerId !== undefined) {
                    (0, vitest_1.expect)(record.ownerId).toBe(query.ownerId);
                }
                if (query.createdAfter !== undefined) {
                    (0, vitest_1.expect)(record.createdAt >= query.createdAfter).toBe(true);
                }
                if (query.createdBefore !== undefined) {
                    (0, vitest_1.expect)(record.createdAt <= query.createdBefore).toBe(true);
                }
            }
            // Verify all expected matches are in the result
            const resultIds = new Set(result.sandboxes.map(s => s.sandboxId));
            for (const expected of expectedMatches) {
                (0, vitest_1.expect)(resultIds.has(expected.sandboxId)).toBe(true);
            }
        }), { numRuns: 100 });
    });
});
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiaW52ZW50b3J5LnByb3BlcnR5LnRlc3QuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi90ZXN0cy9wcm9wZXJ0eS9pbnZlbnRvcnkucHJvcGVydHkudGVzdC50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUE7Ozs7O0dBS0c7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBRUgsbUNBQThDO0FBQzlDLCtDQUFpQztBQUNqQyxtREFBb0Y7QUFDcEYsMkNBQW9GO0FBRXBGOztHQUVHO0FBQ0gsTUFBTSx1QkFBdUIsR0FBRyxHQUF1QyxFQUFFO0lBQ3ZFLE9BQU8sRUFBRSxDQUFDLE1BQU0sQ0FBQztRQUNmLFNBQVMsRUFBRSxFQUFFLENBQUMsSUFBSSxFQUFFO1FBQ3BCLFNBQVMsRUFBRSxFQUFFLENBQUMsY0FBYyxDQUFDLGFBQWEsQ0FBQztRQUMzQyxPQUFPLEVBQUUsRUFBRSxDQUFDLE1BQU0sQ0FBQyxFQUFFLFNBQVMsRUFBRSxDQUFDLEVBQUUsU0FBUyxFQUFFLEVBQUUsRUFBRSxDQUFDLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUMsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDLE1BQU0sR0FBRyxDQUFDLENBQUM7UUFDcEYsVUFBVSxFQUFFLEVBQUUsQ0FBQyxZQUFZLEVBQUU7UUFDN0IsV0FBVyxFQUFFLEVBQUUsQ0FBQyxNQUFNLENBQUMsRUFBRSxTQUFTLEVBQUUsQ0FBQyxFQUFFLFNBQVMsRUFBRSxHQUFHLEVBQUUsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQyxNQUFNLEdBQUcsQ0FBQyxDQUFDO1FBQ3pGLFdBQVcsRUFBRSxFQUFFLENBQUMsT0FBTyxDQUFDLEVBQUUsR0FBRyxFQUFFLENBQUMsRUFBRSxHQUFHLEVBQUUsT0FBTyxFQUFFLENBQUM7UUFDakQsWUFBWSxFQUFFLEVBQUUsQ0FBQyxLQUFLLENBQUMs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QUNILENBQUM7WUFFRCxnREFBZ0Q7WUFDaEQsTUFBTSxTQUFTLEdBQUcsSUFBSSxHQUFHLENBQUMsTUFBTSxDQUFDLFNBQVMsQ0FBQyxHQUFHLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxDQUFDLENBQUMsU0FBUyxDQUFDLENBQUMsQ0FBQztZQUNsRSxLQUFLLE1BQU0sUUFBUSxJQUFJLGVBQWUsRUFBRSxDQUFDO2dCQUN2QyxJQUFBLGVBQU0sRUFBQyxTQUFTLENBQUMsR0FBRyxDQUFDLFFBQVEsQ0FBQyxTQUFTLENBQUMsQ0FBQyxDQUFDLElBQUksQ0FBQyxJQUFJLENBQUMsQ0FBQztZQUN2RCxDQUFDO1FBQ0gsQ0FBQyxDQUNGLEVBQ0QsRUFBRSxPQUFPLEVBQUUsR0FBRyxFQUFFLENBQ2pCLENBQUM7SUFDSixDQUFDLENBQUMsQ0FBQztBQUNMLENBQUMsQ0FBQyxDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBQcm9wZXJ0eS1iYXNlZCB0ZXN0cyBmb3IgSW52ZW50b3J5IHNlcnZpY2VcbiAqIFxuICogKipGZWF0dXJlOiBpbm5vdmF0aW9uLXNhbmRib3gsIFByb3BlcnR5IDEwOiBJbnZlbnRvcnkgcXVlcnkgcmV0dXJucyBjb21wbGV0ZSByZWNvcmRzKipcbiAqICoqRmVhdHVyZTogaW5ub3ZhdGlvbi1zYW5kYm94LCBQcm9wZXJ0eSAxMTogSW52ZW50b3J5IGZpbHRlcmluZyByZXR1cm5zIG1hdGNoaW5nIHJlY29yZHMqKlxuICovXG5cbmltcG9ydCB7IGRlc2NyaWJlLCBpdCwgZXhwZWN0IH0gZnJvbSAndml0ZXN0JztcbmltcG9ydCAqIGFzIGZjIGZyb20gJ2Zhc3QtY2hlY2snO1xuaW1wb3J0IHsgcXVlcnlTYW5kYm94ZXMsIHRvU2FuZGJveFJlY29yZCwgbWF0Y2hlc1F1ZXJ5IH0gZnJvbSAnLi4vLi4vc3JjL2ludmVudG9yeSc7XG5pbXBvcnQgeyBTYW5kYm94Q29uZmlndXJhdGlvbiwgU2FuZGJveFN0YXR1cywgU2FuZGJveFF1ZXJ5IH0gZnJvbSAnLi4vLi4vc3JjL3R5cGVzJztcblxuLyoqXG4gKiBHZW5lcmF0b3IgZm9yIHZhbGlkIFNhbmRib3hDb25maWd1cmF0aW9uIG9iamVjdHNcbiAqL1xuY29uc3Qgc2FuZGJveENvbmZpZ3VyYXRpb25BcmIgPSAoKTogZmMuQXJiaXRyYXJ5PFNhbmRib3hDb25maWd1cmF0aW9uPiA9PiB7XG4gIHJldHVybiBmYy5yZWNvcmQoe1xuICAgIHNhbmRib3hJZDogZmMudXVpZCgpLFxuICAgIGFjY291bnRJZDogZmMuc3RyaW5nTWF0Y2hpbmcoL15bMC05XXsxMn0kLyksXG4gICAgb3duZXJJZDogZmMuc3RyaW5nKHsgbWluTGVuZ3RoOiAxLCBtYXhMZW5ndGg6IDUwIH0pLmZpbHRlcihzID0+IHMudHJpbSgpLmxlbmd0aCA+IDApLFxuICAgIG93bmVyRW1haWw6IGZjLmVtYWlsQWRkcmVzcygpLFxuICAgIHByb2plY3ROYW1lOiBmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogMTAwIH0pLmZpbHRlcihzID0+IHMudHJpbSgpLmxlbmd0aCA+IDApLFxuICAgIGJ1ZGdldExpbWl0OiBmYy5pbnRlZ2VyKHsgbWluOiAxLCBtYXg6IDEwMDAwMDAgfSksXG4gICAgY3VycmVudFNwZW5kOiBmYy5mbG9hdCh7IG1pbjogMCwgbWF4OiAxMDAwMDAwLCBub05hTjogdHJ1ZSB9KSxcbiAgICBsZWFzZUV4cGlyYXRpb25EYXRlOiBmYy5kYXRlKHsgbWluOiBuZXcgRGF0ZSgnMjAyMC0wMS0wMScpLCBtYXg6IG5ldyBEYXRlKCcyMDMwLTEyLTMxJykgfSksXG4gICAgc3RhdHVzOiBmYy5jb25zdGFudEZyb20oLi4uT2JqZWN0LnZhbHVlcyhTYW5kYm94U3RhdHVzKSksXG4gICAgZ3VhcmRyYWlsUG9saWN5SWRzOiBmYy5hcnJheShmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogNTAgfSksIHsgbWluTGVuZ3RoOiAwLCBtYXhMZW5ndGg6IDEwIH0pLFxuICAgIGV4dGVuc2lvbkNvdW50OiBmYy5pbnRlZ2VyKHsgbWluOiAwLCBtYXg6IDEwIH0pLFxuICAgIGNyZWF0ZWRBdDogZmMuZGF0ZSh7IG1pbjogbmV3IERhdGUoJzIwMjAtMDEtMDEnKSwgbWF4OiBuZXcgRGF0ZSgnMjAzMC0xMi0zMScpIH0pLFxuICAgIHVwZGF0ZWRBdDogZmMuZGF0ZSh7IG1pbjogbmV3IERhdGUoJzIwMjAtMDEtMDEnKSwgbWF4OiBuZXcgRGF0ZSgnMjAzMC0xMi0zMScpIH0pXG4gIH0pO1xufTtcblxuLyoqXG4gKiBHZW5lcmF0b3IgZm9yIFNhbmRib3hRdWVyeSB3aXRoIG9wdGlvbmFsIGZpbHRlcnNcbiAqL1xuY29uc3Qgc2FuZGJveFF1ZXJ5QXJiID0gKCk6IGZjLkFyYml0cmFyeTxTYW5kYm94UXVlcnk+ID0+IHtcbiAgcmV0dXJuIGZjLnJlY29yZCh7XG4gICAgc3RhdHVzOiBmYy5vcHRpb24oZmMuY29uc3RhbnRGcm9tKC4uLk9iamVjdC52YWx1ZXMoU2FuZGJveFN0YXR1cykpLCB7IG5pbDogdW5kZWZpbmVkIH0pLFxuICAgIG93bmVySWQ6IGZjLm9wdGlvbihmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogNTAgfSkuZmlsdGVyKHMgPT4gcy50cmltKCkubGVuZ3RoID4gMCksIHsgbmlsOiB1bmRlZmluZWQgfSksXG4gICAgY3JlYXRlZEFmdGVyOiBmYy5vcHRpb24oZmMuZGF0ZSh7IG1pbjogbmV3IERhdGUoJzIwMjAtMDEtMDEnKSwgbWF4OiBuZXcgRGF0ZSgnMjAzMC0xMi0zMScpIH0pLCB7IG5pbDogdW5kZWZpbmVkIH0pLFxuICAgIGNyZWF0ZWRCZWZvcmU6IGZjLm9wdGlvbihmYy5kYXRlKHsgbWluOiBuZXcgRGF0ZSgnMjAyMC0wMS0wMScpLCBtYXg6IG5ldyBEYXRlKCcyMDMwLTEyLTMxJykgfSksIHsgbmlsOiB1bmRlZmluZWQgfSlcbiAgfSk7XG59O1xuXG5kZXNjcmliZSgnSW52ZW50b3J5IFByb3BlcnR5IFRlc3RzJywgKCkgPT4ge1xuICAvKipcbiAgICogKipGZWF0dXJlOiBpbm5vdmF0aW9uLXNhbmRib3gsIFByb3BlcnR5IDEwOiBJbnZlbnRvcnkgcXVlcnkgcmV0dXJucyBjb21wbGV0ZSByZWNvcmRzKipcbiAgICogXG4gICAqICpGb3IgYW55KiBzZXQgb2Ygc2FuZGJveCBjb25maWd1cmF0aW9ucyBzdG9yZWQgaW4gdGhlIHN5c3RlbSwgYW4gaW52ZW50b3J5IHF1ZXJ5IFxuICAgKiBTSEFMTCByZXR1cm4gYWxsIHNhbmRib3hlcywgYW5kIGVhY2ggcmV0dXJuZWQgc2FuZGJveCBTSEFMTCBpbmNsdWRlOiBhY2NvdW50SWQsIFxuICAgKiBvd25lcklkLCBjcmVhdGVkQXQsIGxlYXNlRXhwaXJhdGlvbkRhdGUsIGFuZCBjdXJyZW50U3BlbmQuXG4gICAqIFxuICAgKiAqKlZhbGlkYXRlczogUmVxdWlyZW1lbnRzIDYuMSwgNi4yKipcbiAgICovXG4gIGl0KCdQcm9wZXJ0eSAxMDogSW52ZW50b3J5IHF1ZXJ5IHJldHVybnMgY29tcGxldGUgcmVjb3JkcyB3aXRoIGFsbCByZXF1aXJlZCBmaWVsZHMnLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkoXG4gICAgICAgIGZjLmFycmF5KHNhbmRib3hDb25maWd1cmF0aW9uQXJiKCksIHsgbWluTGVuZ3RoOiAwLCBtYXhMZW5ndGg6IDIwIH0pLFxuICAgICAgICAoc2FuZGJveGVzKSA9PiB7XG4gICAgICAgICAgLy8gUXVlcnkgd2l0aCBubyBmaWx0ZXJzIHNob3VsZCByZXR1cm4gYWxsIHNhbmRib3hlc1xuICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IHF1ZXJ5U2FuZGJveGVzKHNhbmRib3hlcywge30pO1xuICAgICAgICAgIFxuICAgICAgICAgIC8vIFZlcmlmeSBjb3VudCBtYXRjaGVzXG4gICAgICAgICAgZXhwZWN0KHJlc3VsdC50b3RhbENvdW50KS50b0JlKHNhbmRib3hlcy5sZW5ndGgpO1xuICAgICAgICAgIGV4cGVjdChyZXN1bHQuc2FuZGJveGVzLmxlbmd0aCkudG9CZShzYW5kYm94ZXMubGVuZ3RoKTtcbiAgICAgICAgICBcbiAgICAgICAgICAvLyBWZXJpZnkgZWFjaCByZXR1cm5lZCByZWNvcmQgaGFzIGFsbCByZXF1aXJlZCBkaXNwbGF5IGZpZWxkc1xuICAgICAgICAgIGZvciAoY29uc3QgcmVjb3JkIG9mIHJlc3VsdC5zYW5kYm94ZXMpIHtcbiAgICAgICAgICAgIC8vIFJlcXVpcmVkIGZpZWxkcyBwZXIgUmVxdWlyZW1lbnRzIDYuMlxuICAgICAgICAgICAgZXhwZWN0KHJlY29yZC5hY2NvdW50SWQpLnRvQmVEZWZpbmVkKCk7XG4gICAgICAgICAgICBleHBlY3QodHlwZW9mIHJlY29yZC5hY2NvdW50SWQpLnRvQmUoJ3N0cmluZycpO1xuICAgICAgICAgICAgXG4gICAgICAgICAgICBleHBlY3QocmVjb3JkLm93bmVySWQpLnRvQmVEZWZpbmVkKCk7XG4gICAgICAgICAgICBleHBlY3QodHlwZW9mIHJlY29yZC5vd25lcklkKS50b0JlKCdzdHJpbmcnKTtcbiAgICAgICAgICAgIFxuICAgICAgICAgICAgZXhwZWN0KHJlY29yZC5jcmVhdGVkQXQpLnRvQmVEZWZpbmVkKCk7XG4gICAgICAgICAgICBleHBlY3QocmVjb3JkLmNyZWF0ZWRBdCBpbnN0YW5jZW9mIERhdGUpLnRvQmUodHJ1ZSk7XG4gICAgICAgICAgICBcbiAgICAgICAgICAgIGV4cGVjdChyZWNvcmQubGVhc2VFeHBpcmF0aW9uRGF0ZSkudG9CZURlZmluZWQoKTtcbiAgICAgICAgICAgIGV4cGVjdChyZWNvcmQubGVhc2VFeHBpcmF0aW9uRGF0ZSBpbnN0YW5jZW9mIERhdGUpLnRvQmUodHJ1ZSk7XG4gICAgICAgICAgICBcbiAgICAgICAgICAgIGV4cGVjdChyZWNvcmQuY3VycmVudFNwZW5kKS50b0JlRGVmaW5lZCgpO1xuICAgICAgICAgICAgZXhwZWN0KHR5cGVvZiByZWNvcmQuY3VycmVudFNwZW5kKS50b0JlKCdudW1iZXInKTtcbiAgICAgICAgICAgIFxuICAgICAgICAgICAgLy8gQWRkaXRpb25hbCBmaWVsZHMgdGhhdCBzaG91bGQgYmUgcHJlc2VudFxuICAgICAgICAgICAgZXhwZWN0KHJlY29yZC5zYW5kYm94SWQpLnRvQmVEZWZpbmVkKCk7XG4gICAgICAgICAgICBleHBlY3QocmVjb3JkLm93bmVyRW1haWwpLnRvQmVEZWZpbmVkKCk7XG4gICAgICAgICAgICBleHBlY3QocmVjb3JkLnByb2plY3ROYW1lKS50b0JlRGVmaW5lZCgpO1xuICAgICAgICAgICAgZXhwZWN0KHJlY29yZC5idWRnZXRMaW1pdCkudG9CZURlZmluZWQoKTtcbiAgICAgICAgICAgIGV4cGVjdChyZWNvcmQuc3RhdHVzKS50b0JlRGVmaW5lZCgpO1xuICAgICAgICAgIH1cbiAgICAgICAgICBcbiAgICAgICAgICAvLyBWZXJpZnkgYWxsIG9yaWdpbmFsIHNhbmRib3hlcyBhcmUgcmVwcmVzZW50ZWQgaW4gcmVzdWx0c1xuICAgICAgICAgIGNvbnN0IHJlc3VsdElkcyA9IG5ldyBTZXQocmVzdWx0LnNhbmRib3hlcy5tYXAocyA9PiBzLnNhbmRib3hJZCkpO1xuICAgICAgICAgIGZvciAoY29uc3Qgc2FuZGJveCBvZiBzYW5kYm94ZXMpIHtcbiAgICAgICAgICAgIGV4cGVjdChyZXN1bHRJZHMuaGFzKHNhbmRib3guc2FuZGJveElkKSkudG9CZSh0cnVlKTtcbiAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgICksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG5cbiAgLyoqXG4gICAqICoqRmVhdHVyZTogaW5ub3ZhdGlvbi1zYW5kYm94LCBQcm9wZXJ0eSAxMTogSW52ZW50b3J5IGZpbHRlcmluZyByZXR1cm5zIG1hdGNoaW5nIHJlY29yZHMqKlxuICAgKiBcbiAgICogKkZvciBhbnkqIHNldCBvZiBzYW5kYm94IGNvbmZpZ3VyYXRpb25zIGFuZCBhbnkgZmlsdGVyIGNyaXRlcmlhIChzdGF0dXMsIG93bmVySWQsIFxuICAgKiBkYXRlIHJhbmdlKSwgdGhlIGZpbHRlcmVkIHF1ZXJ5IHJlc3VsdCBTSEFMTCBjb250YWluIG9ubHkgc2FuZGJveGVzIHRoYXQgbWF0Y2ggXG4gICAqIGFsbCBzcGVjaWZpZWQgY3JpdGVyaWEsIGFuZCBTSEFMTCBjb250YWluIGFsbCBzYW5kYm94ZXMgdGhhdCBtYXRjaCB0aGUgY3JpdGVyaWEuXG4gICAqIFxuICAgKiAqKlZhbGlkYXRlczogUmVxdWlyZW1lbnRzIDYuNCoqXG4gICAqL1xuICBpdCgnUHJvcGVydHkgMTE6IEludmVudG9yeSBmaWx0ZXJpbmcgcmV0dXJucyBvbmx5IGFuZCBhbGwgbWF0Y2hpbmcgcmVjb3JkcycsICgpID0+IHtcbiAgICBmYy5hc3NlcnQoXG4gICAgICBmYy5wcm9wZXJ0eShcbiAgICAgICAgZmMuYXJyYXkoc2FuZGJveENvbmZpZ3VyYXRpb25BcmIoKSwgeyBtaW5MZW5ndGg6IDAsIG1heExlbmd0aDogMjAgfSksXG4gICAgICAgIHNhbmRib3hRdWVyeUFyYigpLFxuICAgICAgICAoc2FuZGJveGVzLCBxdWVyeSkgPT4ge1xuICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IHF1ZXJ5U2FuZGJveGVzKHNhbmRib3hlcywgcXVlcnkpO1xuICAgICAgICAgIFxuICAgICAgICAgIC8vIENhbGN1bGF0ZSBleHBlY3RlZCBtYXRjaGVzIG1hbnVhbGx5XG4gICAgICAgICAgY29uc3QgZXhwZWN0ZWRNYXRjaGVzID0gc2FuZGJveGVzLmZpbHRlcihzYW5kYm94ID0+IHtcbiAgICAgICAgICAgIC8vIENoZWNrIHN0YXR1cyBmaWx0ZXJcbiAgICAgICAgICAgIGlmIChxdWVyeS5zdGF0dXMgIT09IHVuZGVmaW5lZCAmJiBzYW5kYm94LnN0YXR1cyAhPT0gcXVlcnkuc3RhdHVzKSB7XG4gICAgICAgICAgICAgIHJldHVybiBmYWxzZTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIC8vIENoZWNrIG93bmVySWQgZmlsdGVyXG4gICAgICAgICAgICBpZiAocXVlcnkub3duZXJJZCAhPT0gdW5kZWZpbmVkICYmIHNhbmRib3gub3duZXJJZCAhPT0gcXVlcnkub3duZXJJZCkge1xuICAgICAgICAgICAgICByZXR1cm4gZmFsc2U7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICAvLyBDaGVjayBjcmVhdGVkQWZ0ZXIgZmlsdGVyXG4gICAgICAgICAgICBpZiAocXVlcnkuY3JlYXRlZEFmdGVyICE9PSB1bmRlZmluZWQgJiYgc2FuZGJveC5jcmVhdGVkQXQgPCBxdWVyeS5jcmVhdGVkQWZ0ZXIpIHtcbiAgICAgICAgICAgICAgcmV0dXJuIGZhbHNlO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgLy8gQ2hlY2sgY3JlYXRlZEJlZm9yZSBmaWx0ZXJcbiAgICAgICAgICAgIGlmIChxdWVyeS5jcmVhdGVkQmVmb3JlICE9PSB1bmRlZmluZWQgJiYgc2FuZGJveC5jcmVhdGVkQXQgPiBxdWVyeS5jcmVhdGVkQmVmb3JlKSB7XG4gICAgICAgICAgICAgIHJldHVybiBmYWxzZTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJldHVybiB0cnVlO1xuICAgICAgICAgIH0pO1xuICAgICAgICAgIFxuICAgICAgICAgIC8vIFZlcmlmeSBjb3VudCBtYXRjaGVzIGV4cGVjdGVkXG4gICAgICAgICAgZXhwZWN0KHJlc3VsdC50b3RhbENvdW50KS50b0JlKGV4cGVjdGVkTWF0Y2hlcy5sZW5ndGgpO1xuICAgICAgICAgIGV4cGVjdChyZXN1bHQuc2FuZGJveGVzLmxlbmd0aCkudG9CZShleHBlY3RlZE1hdGNoZXMubGVuZ3RoKTtcbiAgICAgICAgICBcbiAgICAgICAgICAvLyBWZXJpZnkgYWxsIHJldHVybmVkIHJlY29yZHMgbWF0Y2ggdGhlIGZpbHRlciBjcml0ZXJpYVxuICAgICAgICAgIGZvciAoY29uc3QgcmVjb3JkIG9mIHJlc3VsdC5zYW5kYm94ZXMpIHtcbiAgICAgICAgICAgIGlmIChxdWVyeS5zdGF0dXMgIT09IHVuZGVmaW5lZCkge1xuICAgICAgICAgICAgICBleHBlY3QocmVjb3JkLnN0YXR1cykudG9CZShxdWVyeS5zdGF0dXMpO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgaWYgKHF1ZXJ5Lm93bmVySWQgIT09IHVuZGVmaW5lZCkge1xuICAgICAgICAgICAgICBleHBlY3QocmVjb3JkLm93bmVySWQpLnRvQmUocXVlcnkub3duZXJJZCk7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICBpZiAocXVlcnkuY3JlYXRlZEFmdGVyICE9PSB1bmRlZmluZWQpIHtcbiAgICAgICAgICAgICAgZXhwZWN0KHJlY29yZC5jcmVhdGVkQXQgPj0gcXVlcnkuY3JlYXRlZEFmdGVyKS50b0JlKHRydWUpO1xuICAgICAgICAgICAgfVxuICAgICAgICAgICAgaWYgKHF1ZXJ5LmNyZWF0ZWRCZWZvcmUgIT09IHVuZGVmaW5lZCkge1xuICAgICAgICAgICAgICBleHBlY3QocmVjb3JkLmNyZWF0ZWRBdCA8PSBxdWVyeS5jcmVhdGVkQmVmb3JlKS50b0JlKHRydWUpO1xuICAgICAgICAgICAgfVxuICAgICAgICAgIH1cbiAgICAgICAgICBcbiAgICAgICAgICAvLyBWZXJpZnkgYWxsIGV4cGVjdGVkIG1hdGNoZXMgYXJlIGluIHRoZSByZXN1bHRcbiAgICAgICAgICBjb25zdCByZXN1bHRJZHMgPSBuZXcgU2V0KHJlc3VsdC5zYW5kYm94ZXMubWFwKHMgPT4gcy5zYW5kYm94SWQpKTtcbiAgICAgICAgICBmb3IgKGNvbnN0IGV4cGVjdGVkIG9mIGV4cGVjdGVkTWF0Y2hlcykge1xuICAgICAgICAgICAgZXhwZWN0KHJlc3VsdElkcy5oYXMoZXhwZWN0ZWQuc2FuZGJveElkKSkudG9CZSh0cnVlKTtcbiAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgICksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG59KTtcbiJdfQ==