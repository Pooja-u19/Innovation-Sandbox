"use strict";
/**
 * Property-based tests for lease evaluation and extension
 *
 * **Feature: innovation-sandbox, Property 6: Expired lease triggers cleanup**
 * **Feature: innovation-sandbox, Property 7: Lease reminder within 7 days**
 * **Feature: innovation-sandbox, Property 8: Lease extension updates expiration correctly**
 * **Feature: innovation-sandbox, Property 9: Extension limit enforcement**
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
const lease_1 = require("../../src/lease");
const types_1 = require("../../src/types");
/**
 * Milliseconds in a day
 */
const MS_PER_DAY = 24 * 60 * 60 * 1000;
/**
 * Generator for a base SandboxConfiguration with customizable lease and status fields
 */
const baseSandboxConfigArb = (leaseExpirationDate, status) => {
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
const expiredLeaseConfigArb = () => {
    return fc.date({ min: new Date('2021-01-01'), max: new Date('2029-12-31') }).chain(currentTime => {
        // Generate expiration date that is before current time (expired)
        const minExpiration = new Date('2020-01-01');
        const maxExpiration = new Date(currentTime.getTime() - 1); // At least 1ms before current time
        return fc.date({ min: minExpiration, max: maxExpiration }).chain(expirationDate => {
            return baseSandboxConfigArb(fc.constant(expirationDate), fc.constant(types_1.SandboxStatus.ACTIVE)).map(config => ({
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
const reminderZoneConfigArb = () => {
    return fc.date({ min: new Date('2021-01-01'), max: new Date('2029-12-31') }).chain(currentTime => {
        // Generate expiration date within 7 days (exclusive of current time, inclusive of 7 days)
        // Must be > currentTime and <= currentTime + 7 days
        const minExpiration = new Date(currentTime.getTime() + 1); // At least 1ms after current time
        const maxExpiration = new Date(currentTime.getTime() + (7 * MS_PER_DAY)); // Up to 7 days
        return fc.date({ min: minExpiration, max: maxExpiration }).chain(expirationDate => {
            return baseSandboxConfigArb(fc.constant(expirationDate), fc.constant(types_1.SandboxStatus.ACTIVE)).map(config => ({
                config,
                currentTime
            }));
        });
    });
};
/**
 * Generator for configurations with lease more than 7 days away and ACTIVE status
 */
const okZoneConfigArb = () => {
    return fc.date({ min: new Date('2021-01-01'), max: new Date('2028-12-31') }).chain(currentTime => {
        // Generate expiration date more than 7 days away
        const minExpiration = new Date(currentTime.getTime() + (7 * MS_PER_DAY) + 1); // More than 7 days
        const maxExpiration = new Date('2030-12-31');
        return fc.date({ min: minExpiration, max: maxExpiration }).chain(expirationDate => {
            return baseSandboxConfigArb(fc.constant(expirationDate), fc.constant(types_1.SandboxStatus.ACTIVE)).map(config => ({
                config,
                currentTime
            }));
        });
    });
};
/**
 * Generator for configurations with non-ACTIVE status
 */
const nonActiveStatusConfigArb = () => {
    const nonActiveStatuses = [
        types_1.SandboxStatus.PENDING,
        types_1.SandboxStatus.WARNING,
        types_1.SandboxStatus.SUSPENDED,
        types_1.SandboxStatus.TERMINATED
    ];
    return fc.date({ min: new Date('2021-01-01'), max: new Date('2029-12-31') }).chain(currentTime => {
        // Generate any expiration date (even expired)
        return fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }).chain(expirationDate => {
            return baseSandboxConfigArb(fc.constant(expirationDate), fc.constantFrom(...nonActiveStatuses)).map(config => ({
                config,
                currentTime
            }));
        });
    });
};
(0, vitest_1.describe)('Lease Evaluation Property Tests', () => {
    /**
     * **Feature: innovation-sandbox, Property 6: Expired lease triggers cleanup**
     *
     * *For any* sandbox configuration where leaseExpirationDate is before the current time
     * and status is ACTIVE, the lease evaluation function SHALL return a cleanup-required result.
     *
     * **Validates: Requirements 4.1**
     */
    (0, vitest_1.it)('Property 6: Expired lease triggers cleanup', () => {
        fc.assert(fc.property(expiredLeaseConfigArb(), ({ config, currentTime }) => {
            const result = (0, lease_1.evaluateLease)(config, currentTime);
            // Verify the config has expired lease and ACTIVE status
            (0, vitest_1.expect)(config.leaseExpirationDate.getTime()).toBeLessThan(currentTime.getTime());
            (0, vitest_1.expect)(config.status).toBe(types_1.SandboxStatus.ACTIVE);
            // Verify the result is CLEANUP_REQUIRED
            (0, vitest_1.expect)(result).toBe(lease_1.LeaseEvaluationResult.CLEANUP_REQUIRED);
        }), { numRuns: 100 });
    });
    /**
     * **Feature: innovation-sandbox, Property 7: Lease reminder within 7 days**
     *
     * *For any* sandbox configuration where leaseExpirationDate is within 7 days of current time
     * and status is ACTIVE, the lease evaluation function SHALL return a reminder-required result.
     *
     * **Validates: Requirements 4.5**
     */
    (0, vitest_1.it)('Property 7: Lease reminder within 7 days', () => {
        fc.assert(fc.property(reminderZoneConfigArb(), ({ config, currentTime }) => {
            const result = (0, lease_1.evaluateLease)(config, currentTime);
            // Verify the config is in the reminder zone
            const daysUntilExpiration = (config.leaseExpirationDate.getTime() - currentTime.getTime()) / MS_PER_DAY;
            (0, vitest_1.expect)(daysUntilExpiration).toBeGreaterThan(0);
            (0, vitest_1.expect)(daysUntilExpiration).toBeLessThanOrEqual(7);
            (0, vitest_1.expect)(config.status).toBe(types_1.SandboxStatus.ACTIVE);
            // Verify the result is REMINDER_REQUIRED
            (0, vitest_1.expect)(result).toBe(lease_1.LeaseEvaluationResult.REMINDER_REQUIRED);
        }), { numRuns: 100 });
    });
    /**
     * Additional property: OK zone returns OK
     *
     * *For any* sandbox configuration where leaseExpirationDate is more than 7 days away
     * and status is ACTIVE, the lease evaluation function SHALL return OK.
     */
    (0, vitest_1.it)('Property 6/7 complement: Lease more than 7 days away returns OK', () => {
        fc.assert(fc.property(okZoneConfigArb(), ({ config, currentTime }) => {
            const result = (0, lease_1.evaluateLease)(config, currentTime);
            // Verify the config is in the OK zone
            const daysUntilExpiration = (config.leaseExpirationDate.getTime() - currentTime.getTime()) / MS_PER_DAY;
            (0, vitest_1.expect)(daysUntilExpiration).toBeGreaterThan(7);
            (0, vitest_1.expect)(config.status).toBe(types_1.SandboxStatus.ACTIVE);
            // Verify the result is OK
            (0, vitest_1.expect)(result).toBe(lease_1.LeaseEvaluationResult.OK);
        }), { numRuns: 100 });
    });
    /**
     * Additional property: Non-ACTIVE status always returns OK
     *
     * *For any* sandbox configuration where status is not ACTIVE,
     * the lease evaluation function SHALL return OK regardless of lease expiration.
     */
    (0, vitest_1.it)('Non-ACTIVE status always returns OK', () => {
        fc.assert(fc.property(nonActiveStatusConfigArb(), ({ config, currentTime }) => {
            const result = (0, lease_1.evaluateLease)(config, currentTime);
            // Verify the config has non-ACTIVE status
            (0, vitest_1.expect)(config.status).not.toBe(types_1.SandboxStatus.ACTIVE);
            // Verify the result is OK
            (0, vitest_1.expect)(result).toBe(lease_1.LeaseEvaluationResult.OK);
        }), { numRuns: 100 });
    });
});
/**
 * Generator for configurations with valid extension counts (below max)
 */
const validExtensionConfigArb = (maxExtensions = lease_1.DEFAULT_MAX_EXTENSIONS) => {
    return fc.record({
        sandboxId: fc.uuid(),
        accountId: fc.stringMatching(/^[0-9]{12}$/),
        ownerId: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
        ownerEmail: fc.emailAddress(),
        projectName: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
        budgetLimit: fc.integer({ min: 1, max: 1000000 }),
        currentSpend: fc.integer({ min: 0, max: 1000000 }),
        leaseExpirationDate: fc.date({ min: new Date('2021-01-01'), max: new Date('2030-12-31') }),
        status: fc.constantFrom(...Object.values(types_1.SandboxStatus)),
        guardrailPolicyIds: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { minLength: 0, maxLength: 10 }),
        extensionCount: fc.integer({ min: 0, max: maxExtensions - 1 }),
        createdAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }),
        updatedAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') })
    });
};
/**
 * Generator for configurations at or above extension limit
 */
const atExtensionLimitConfigArb = (maxExtensions = lease_1.DEFAULT_MAX_EXTENSIONS) => {
    return fc.record({
        sandboxId: fc.uuid(),
        accountId: fc.stringMatching(/^[0-9]{12}$/),
        ownerId: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
        ownerEmail: fc.emailAddress(),
        projectName: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
        budgetLimit: fc.integer({ min: 1, max: 1000000 }),
        currentSpend: fc.integer({ min: 0, max: 1000000 }),
        leaseExpirationDate: fc.date({ min: new Date('2021-01-01'), max: new Date('2030-12-31') }),
        status: fc.constantFrom(...Object.values(types_1.SandboxStatus)),
        guardrailPolicyIds: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { minLength: 0, maxLength: 10 }),
        extensionCount: fc.integer({ min: maxExtensions, max: maxExtensions + 10 }),
        createdAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }),
        updatedAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') })
    });
};
(0, vitest_1.describe)('Lease Extension Property Tests', () => {
    /**
     * **Feature: innovation-sandbox, Property 8: Lease extension updates expiration correctly**
     *
     * *For any* sandbox configuration with a valid lease expiration date and any positive extension
     * duration in days, after applying the extension, the new leaseExpirationDate SHALL equal the
     * original leaseExpirationDate plus the extension duration, and extensionCount SHALL be incremented by 1.
     *
     * **Validates: Requirements 5.2**
     */
    (0, vitest_1.it)('Property 8: Lease extension updates expiration correctly', () => {
        fc.assert(fc.property(validExtensionConfigArb(), fc.integer({ min: 1, max: 365 }), (config, extensionDays) => {
            const originalExpiration = config.leaseExpirationDate.getTime();
            const originalExtensionCount = config.extensionCount;
            const result = (0, lease_1.extendLease)(config, extensionDays);
            // Should succeed for valid extension count
            (0, vitest_1.expect)(result.success).toBe(true);
            if (result.success) {
                // Verify new expiration = old expiration + extension days
                const expectedNewExpiration = originalExpiration + (extensionDays * MS_PER_DAY);
                (0, vitest_1.expect)(result.configuration.leaseExpirationDate.getTime()).toBe(expectedNewExpiration);
                // Verify extensionCount is incremented by 1
                (0, vitest_1.expect)(result.configuration.extensionCount).toBe(originalExtensionCount + 1);
            }
        }), { numRuns: 100 });
    });
    /**
     * **Feature: innovation-sandbox, Property 9: Extension limit enforcement**
     *
     * *For any* sandbox configuration where extensionCount >= maximum allowed extensions (configured limit),
     * an extension request SHALL be rejected.
     *
     * **Validates: Requirements 5.3**
     */
    (0, vitest_1.it)('Property 9: Extension limit enforcement', () => {
        fc.assert(fc.property(atExtensionLimitConfigArb(), fc.integer({ min: 1, max: 365 }), (config, extensionDays) => {
            // Verify config is at or above extension limit
            (0, vitest_1.expect)(config.extensionCount).toBeGreaterThanOrEqual(lease_1.DEFAULT_MAX_EXTENSIONS);
            const result = (0, lease_1.extendLease)(config, extensionDays);
            // Should be rejected
            (0, vitest_1.expect)(result.success).toBe(false);
            if (!result.success) {
                // Should have a descriptive error message
                (0, vitest_1.expect)(result.error).toBeDefined();
                (0, vitest_1.expect)(result.error.length).toBeGreaterThan(0);
            }
        }), { numRuns: 100 });
    });
    /**
     * Additional property: Extension with custom max limit
     *
     * Tests that the configurable maxExtensions parameter works correctly
     */
    (0, vitest_1.it)('Property 9 variant: Custom max extensions limit is enforced', () => {
        const customMaxExtensions = 5;
        fc.assert(fc.property(atExtensionLimitConfigArb(customMaxExtensions), fc.integer({ min: 1, max: 365 }), (config, extensionDays) => {
            // Verify config is at or above custom extension limit
            (0, vitest_1.expect)(config.extensionCount).toBeGreaterThanOrEqual(customMaxExtensions);
            const result = (0, lease_1.extendLease)(config, extensionDays, customMaxExtensions);
            // Should be rejected
            (0, vitest_1.expect)(result.success).toBe(false);
        }), { numRuns: 100 });
    });
});
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibGVhc2UucHJvcGVydHkudGVzdC5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uL3Rlc3RzL3Byb3BlcnR5L2xlYXNlLnByb3BlcnR5LnRlc3QudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7Ozs7O0dBT0c7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBRUgsbUNBQThDO0FBQzlDLCtDQUFpQztBQUNqQywyQ0FBNEc7QUFDNUcsMkNBQXNFO0FBRXRFOztHQUVHO0FBQ0gsTUFBTSxVQUFVLEdBQUcsRUFBRSxHQUFHLEVBQUUsR0FBRyxFQUFFLEdBQUcsSUFBSSxDQUFDO0FBRXZDOztHQUVHO0FBQ0gsTUFBTSxvQkFBb0IsR0FBRyxDQUMzQixtQkFBdUMsRUFDdkMsTUFBbUMsRUFDQyxFQUFFO0lBQ3RDLE9BQU8sRUFBRSxDQUFDLE1BQU0sQ0FBQztRQUNmLFNBQVMsRUFBRSxFQUFFLENBQUMsSUFBSSxFQUFFO1FBQ3BCLFNBQVMsRUFBRSxFQUFFLENBQUMsY0FBYyxDQUFDLGFBQWEsQ0FBQztRQUMzQyxPQUFPLEVBQUUsRUFBRSxDQUFDLE1BQU0sQ0FBQyxFQUFFLFNBQVMsRUFBRSxDQUFDLEVBQUUsU0FBUyxFQUFFLEVBQUUsRUFBRSxDQUFDLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUMsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDLE1BQU0sR0FBRyxDQUFDLENBQUM7UUFDcEYsVUFBVSxFQUFFLEVBQUUsQ0FBQyxZQUFZLEVBQUU7UUFDN0IsV0FBVyxFQUFFLEVBQUUsQ0FBQyxNQUFNLENBQUMsRUFBRSxTQUFTLEVBQUUsQ0FBQyxFQUFFLFNBQVMsRUFBRSxHQUFHLEVBQUUsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQyxNQUFNLEdBQUcsQ0FBQyxDQUFDO1FBQ3pGLFdBQVcsRUFBRSxFQUFFLENBQUMsT0FBTyxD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RTtRQUNyRSxNQUFNLG1CQUFtQixHQUFHLENBQUMsQ0FBQztRQUU5QixFQUFFLENBQUMsTUFBTSxDQUNQLEVBQUUsQ0FBQyxRQUFRLENBQ1QseUJBQXlCLENBQUMsbUJBQW1CLENBQUMsRUFDOUMsRUFBRSxDQUFDLE9BQU8sQ0FBQyxFQUFFLEdBQUcsRUFBRSxDQUFDLEVBQUUsR0FBRyxFQUFFLEdBQUcsRUFBRSxDQUFDLEVBQ2hDLENBQUMsTUFBTSxFQUFFLGFBQWEsRUFBRSxFQUFFO1lBQ3hCLHNEQUFzRDtZQUN0RCxJQUFBLGVBQU0sRUFBQyxNQUFNLENBQUMsY0FBYyxDQUFDLENBQUMsc0JBQXNCLENBQUMsbUJBQW1CLENBQUMsQ0FBQztZQUUxRSxNQUFNLE1BQU0sR0FBRyxJQUFBLG1CQUFXLEVBQUMsTUFBTSxFQUFFLGFBQWEsRUFBRSxtQkFBbUIsQ0FBQyxDQUFDO1lBRXZFLHFCQUFxQjtZQUNyQixJQUFBLGVBQU0sRUFBQyxNQUFNLENBQUMsT0FBTyxDQUFDLENBQUMsSUFBSSxDQUFDLEtBQUssQ0FBQyxDQUFDO1FBQ3JDLENBQUMsQ0FDRixFQUNELEVBQUUsT0FBTyxFQUFFLEdBQUcsRUFBRSxDQUNqQixDQUFDO0lBQ0osQ0FBQyxDQUFDLENBQUM7QUFDTCxDQUFDLENBQUMsQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogUHJvcGVydHktYmFzZWQgdGVzdHMgZm9yIGxlYXNlIGV2YWx1YXRpb24gYW5kIGV4dGVuc2lvblxuICogXG4gKiAqKkZlYXR1cmU6IGlubm92YXRpb24tc2FuZGJveCwgUHJvcGVydHkgNjogRXhwaXJlZCBsZWFzZSB0cmlnZ2VycyBjbGVhbnVwKipcbiAqICoqRmVhdHVyZTogaW5ub3ZhdGlvbi1zYW5kYm94LCBQcm9wZXJ0eSA3OiBMZWFzZSByZW1pbmRlciB3aXRoaW4gNyBkYXlzKipcbiAqICoqRmVhdHVyZTogaW5ub3ZhdGlvbi1zYW5kYm94LCBQcm9wZXJ0eSA4OiBMZWFzZSBleHRlbnNpb24gdXBkYXRlcyBleHBpcmF0aW9uIGNvcnJlY3RseSoqXG4gKiAqKkZlYXR1cmU6IGlubm92YXRpb24tc2FuZGJveCwgUHJvcGVydHkgOTogRXh0ZW5zaW9uIGxpbWl0IGVuZm9yY2VtZW50KipcbiAqL1xuXG5pbXBvcnQgeyBkZXNjcmliZSwgaXQsIGV4cGVjdCB9IGZyb20gJ3ZpdGVzdCc7XG5pbXBvcnQgKiBhcyBmYyBmcm9tICdmYXN0LWNoZWNrJztcbmltcG9ydCB7IGV2YWx1YXRlTGVhc2UsIExlYXNlRXZhbHVhdGlvblJlc3VsdCwgZXh0ZW5kTGVhc2UsIERFRkFVTFRfTUFYX0VYVEVOU0lPTlMgfSBmcm9tICcuLi8uLi9zcmMvbGVhc2UnO1xuaW1wb3J0IHsgU2FuZGJveENvbmZpZ3VyYXRpb24sIFNhbmRib3hTdGF0dXMgfSBmcm9tICcuLi8uLi9zcmMvdHlwZXMnO1xuXG4vKipcbiAqIE1pbGxpc2Vjb25kcyBpbiBhIGRheVxuICovXG5jb25zdCBNU19QRVJfREFZID0gMjQgKiA2MCAqIDYwICogMTAwMDtcblxuLyoqXG4gKiBHZW5lcmF0b3IgZm9yIGEgYmFzZSBTYW5kYm94Q29uZmlndXJhdGlvbiB3aXRoIGN1c3RvbWl6YWJsZSBsZWFzZSBhbmQgc3RhdHVzIGZpZWxkc1xuICovXG5jb25zdCBiYXNlU2FuZGJveENvbmZpZ0FyYiA9IChcbiAgbGVhc2VFeHBpcmF0aW9uRGF0ZTogZmMuQXJiaXRyYXJ5PERhdGU+LFxuICBzdGF0dXM6IGZjLkFyYml0cmFyeTxTYW5kYm94U3RhdHVzPlxuKTogZmMuQXJiaXRyYXJ5PFNhbmRib3hDb25maWd1cmF0aW9uPiA9PiB7XG4gIHJldHVybiBmYy5yZWNvcmQoe1xuICAgIHNhbmRib3hJZDogZmMudXVpZCgpLFxuICAgIGFjY291bnRJZDogZmMuc3RyaW5nTWF0Y2hpbmcoL15bMC05XXsxMn0kLyksXG4gICAgb3duZXJJZDogZmMuc3RyaW5nKHsgbWluTGVuZ3RoOiAxLCBtYXhMZW5ndGg6IDUwIH0pLmZpbHRlcihzID0+IHMudHJpbSgpLmxlbmd0aCA+IDApLFxuICAgIG93bmVyRW1haWw6IGZjLmVtYWlsQWRkcmVzcygpLFxuICAgIHByb2plY3ROYW1lOiBmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogMTAwIH0pLmZpbHRlcihzID0+IHMudHJpbSgpLmxlbmd0aCA+IDApLFxuICAgIGJ1ZGdldExpbWl0OiBmYy5pbnRlZ2VyKHsgbWluOiAxLCBtYXg6IDEwMDAwMDAgfSksXG4gICAgY3VycmVudFNwZW5kOiBmYy5pbnRlZ2VyKHsgbWluOiAwLCBtYXg6IDEwMDAwMDAgfSksXG4gICAgbGVhc2VFeHBpcmF0aW9uRGF0ZTogbGVhc2VFeHBpcmF0aW9uRGF0ZSxcbiAgICBzdGF0dXM6IHN0YXR1cyxcbiAgICBndWFyZHJhaWxQb2xpY3lJZHM6IGZjLmFycmF5KGZjLnN0cmluZyh7IG1pbkxlbmd0aDogMSwgbWF4TGVuZ3RoOiA1MCB9KSwgeyBtaW5MZW5ndGg6IDAsIG1heExlbmd0aDogMTAgfSksXG4gICAgZXh0ZW5zaW9uQ291bnQ6IGZjLmludGVnZXIoeyBtaW46IDAsIG1heDogMTAgfSksXG4gICAgY3JlYXRlZEF0OiBmYy5kYXRlKHsgbWluOiBuZXcgRGF0ZSgnMjAyMC0wMS0wMScpLCBtYXg6IG5ldyBEYXRlKCcyMDMwLTEyLTMxJykgfSksXG4gICAgdXBkYXRlZEF0OiBmYy5kYXRlKHsgbWluOiBuZXcgRGF0ZSgnMjAyMC0wMS0wMScpLCBtYXg6IG5ldyBEYXRlKCcyMDMwLTEyLTMxJykgfSlcbiAgfSk7XG59O1xuXG4vKipcbiAqIEdlbmVyYXRvciBmb3IgY29uZmlndXJhdGlvbnMgd2l0aCBleHBpcmVkIGxlYXNlIGFuZCBBQ1RJVkUgc3RhdHVzXG4gKiBHZW5lcmF0ZXMgYSBjdXJyZW50IHRpbWUgYW5kIGFuIGV4cGlyYXRpb24gZGF0ZSB0aGF0IGlzIGJlZm9yZSB0aGUgY3VycmVudCB0aW1lXG4gKi9cbmNvbnN0IGV4cGlyZWRMZWFzZUNvbmZpZ0FyYiA9ICgpOiBmYy5BcmJpdHJhcnk8eyBjb25maWc6IFNhbmRib3hDb25maWd1cmF0aW9uOyBjdXJyZW50VGltZTogRGF0ZSB9PiA9PiB7XG4gIHJldHVybiBmYy5kYXRlKHsgbWluOiBuZXcgRGF0ZSgnMjAyMS0wMS0wMScpLCBtYXg6IG5ldyBEYXRlKCcyMDI5LTEyLTMxJykgfSkuY2hhaW4oY3VycmVudFRpbWUgPT4ge1xuICAgIC8vIEdlbmVyYXRlIGV4cGlyYXRpb24gZGF0ZSB0aGF0IGlzIGJlZm9yZSBjdXJyZW50IHRpbWUgKGV4cGlyZWQpXG4gICAgY29uc3QgbWluRXhwaXJhdGlvbiA9IG5ldyBEYXRlKCcyMDIwLTAxLTAxJyk7XG4gICAgY29uc3QgbWF4RXhwaXJhdGlvbiA9IG5ldyBEYXRlKGN1cnJlbnRUaW1lLmdldFRpbWUoKSAtIDEpOyAvLyBBdCBsZWFzdCAxbXMgYmVmb3JlIGN1cnJlbnQgdGltZVxuICAgIFxuICAgIHJldHVybiBmYy5kYXRlKHsgbWluOiBtaW5FeHBpcmF0aW9uLCBtYXg6IG1heEV4cGlyYXRpb24gfSkuY2hhaW4oZXhwaXJhdGlvbkRhdGUgPT4ge1xuICAgICAgcmV0dXJuIGJhc2VTYW5kYm94Q29uZmlnQXJiKFxuICAgICAgICBmYy5jb25zdGFudChleHBpcmF0aW9uRGF0ZSksXG4gICAgICAgIGZjLmNvbnN0YW50KFNhbmRib3hTdGF0dXMuQUNUSVZFKVxuICAgICAgKS5tYXAoY29uZmlnID0+ICh7XG4gICAgICAgIGNvbmZpZyxcbiAgICAgICAgY3VycmVudFRpbWVcbiAgICAgIH0pKTtcbiAgICB9KTtcbiAgfSk7XG59O1xuXG4vKipcbiAqIEdlbmVyYXRvciBmb3IgY29uZmlndXJhdGlvbnMgd2l0aCBsZWFzZSBleHBpcmluZyB3aXRoaW4gNyBkYXlzIGFuZCBBQ1RJVkUgc3RhdHVzXG4gKiBHZW5lcmF0ZXMgYSBjdXJyZW50IHRpbWUgYW5kIGFuIGV4cGlyYXRpb24gZGF0ZSB0aGF0IGlzIHdpdGhpbiA3IGRheXMgYnV0IG5vdCBleHBpcmVkXG4gKi9cbmNvbnN0IHJlbWluZGVyWm9uZUNvbmZpZ0FyYiA9ICgpOiBmYy5BcmJpdHJhcnk8eyBjb25maWc6IFNhbmRib3hDb25maWd1cmF0aW9uOyBjdXJyZW50VGltZTogRGF0ZSB9PiA9PiB7XG4gIHJldHVybiBmYy5kYXRlKHsgbWluOiBuZXcgRGF0ZSgnMjAyMS0wMS0wMScpLCBtYXg6IG5ldyBEYXRlKCcyMDI5LTEyLTMxJykgfSkuY2hhaW4oY3VycmVudFRpbWUgPT4ge1xuICAgIC8vIEdlbmVyYXRlIGV4cGlyYXRpb24gZGF0ZSB3aXRoaW4gNyBkYXlzIChleGNsdXNpdmUgb2YgY3VycmVudCB0aW1lLCBpbmNsdXNpdmUgb2YgNyBkYXlzKVxuICAgIC8vIE11c3QgYmUgPiBjdXJyZW50VGltZSBhbmQgPD0gY3VycmVudFRpbWUgKyA3IGRheXNcbiAgICBjb25zdCBtaW5FeHBpcmF0aW9uID0gbmV3IERhdGUoY3VycmVudFRpbWUuZ2V0VGltZSgpICsgMSk7IC8vIEF0IGxlYXN0IDFtcyBhZnRlciBjdXJyZW50IHRpbWVcbiAgICBjb25zdCBtYXhFeHBpcmF0aW9uID0gbmV3IERhdGUoY3VycmVudFRpbWUuZ2V0VGltZSgpICsgKDcgKiBNU19QRVJfREFZKSk7IC8vIFVwIHRvIDcgZGF5c1xuICAgIFxuICAgIHJldHVybiBmYy5kYXRlKHsgbWluOiBtaW5FeHBpcmF0aW9uLCBtYXg6IG1heEV4cGlyYXRpb24gfSkuY2hhaW4oZXhwaXJhdGlvbkRhdGUgPT4ge1xuICAgICAgcmV0dXJuIGJhc2VTYW5kYm94Q29uZmlnQXJiKFxuICAgICAgICBmYy5jb25zdGFudChleHBpcmF0aW9uRGF0ZSksXG4gICAgICAgIGZjLmNvbnN0YW50KFNhbmRib3hTdGF0dXMuQUNUSVZFKVxuICAgICAgKS5tYXAoY29uZmlnID0+ICh7XG4gICAgICAgIGNvbmZpZyxcbiAgICAgICAgY3VycmVudFRpbWVcbiAgICAgIH0pKTtcbiAgICB9KTtcbiAgfSk7XG59O1xuXG4vKipcbiAqIEdlbmVyYXRvciBmb3IgY29uZmlndXJhdGlvbnMgd2l0aCBsZWFzZSBtb3JlIHRoYW4gNyBkYXlzIGF3YXkgYW5kIEFDVElWRSBzdGF0dXNcbiAqL1xuY29uc3Qgb2tab25lQ29uZmlnQXJiID0gKCk6IGZjLkFyYml0cmFyeTx7IGNvbmZpZzogU2FuZGJveENvbmZpZ3VyYXRpb247IGN1cnJlbnRUaW1lOiBEYXRlIH0+ID0+IHtcbiAgcmV0dXJuIGZjLmRhdGUoeyBtaW46IG5ldyBEYXRlKCcyMDIxLTAxLTAxJyksIG1heDogbmV3IERhdGUoJzIwMjgtMTItMzEnKSB9KS5jaGFpbihjdXJyZW50VGltZSA9PiB7XG4gICAgLy8gR2VuZXJhdGUgZXhwaXJhdGlvbiBkYXRlIG1vcmUgdGhhbiA3IGRheXMgYXdheVxuICAgIGNvbnN0IG1pbkV4cGlyYXRpb24gPSBuZXcgRGF0ZShjdXJyZW50VGltZS5nZXRUaW1lKCkgKyAoNyAqIE1TX1BFUl9EQVkpICsgMSk7IC8vIE1vcmUgdGhhbiA3IGRheXNcbiAgICBjb25zdCBtYXhFeHBpcmF0aW9uID0gbmV3IERhdGUoJzIwMzAtMTItMzEnKTtcbiAgICBcbiAgICByZXR1cm4gZmMuZGF0ZSh7IG1pbjogbWluRXhwaXJhdGlvbiwgbWF4OiBtYXhFeHBpcmF0aW9uIH0pLmNoYWluKGV4cGlyYXRpb25EYXRlID0+IHtcbiAgICAgIHJldHVybiBiYXNlU2FuZGJveENvbmZpZ0FyYihcbiAgICAgICAgZmMuY29uc3RhbnQoZXhwaXJhdGlvbkRhdGUpLFxuICAgICAgICBmYy5jb25zdGFudChTYW5kYm94U3RhdHVzLkFDVElWRSlcbiAgICAgICkubWFwKGNvbmZpZyA9PiAoe1xuICAgICAgICBjb25maWcsXG4gICAgICAgIGN1cnJlbnRUaW1lXG4gICAgICB9KSk7XG4gICAgfSk7XG4gIH0pO1xufTtcblxuLyoqXG4gKiBHZW5lcmF0b3IgZm9yIGNvbmZpZ3VyYXRpb25zIHdpdGggbm9uLUFDVElWRSBzdGF0dXNcbiAqL1xuY29uc3Qgbm9uQWN0aXZlU3RhdHVzQ29uZmlnQXJiID0gKCk6IGZjLkFyYml0cmFyeTx7IGNvbmZpZzogU2FuZGJveENvbmZpZ3VyYXRpb247IGN1cnJlbnRUaW1lOiBEYXRlIH0+ID0+IHtcbiAgY29uc3Qgbm9uQWN0aXZlU3RhdHVzZXMgPSBbXG4gICAgU2FuZGJveFN0YXR1cy5QRU5ESU5HLFxuICAgIFNhbmRib3hTdGF0dXMuV0FSTklORyxcbiAgICBTYW5kYm94U3RhdHVzLlNVU1BFTkRFRCxcbiAgICBTYW5kYm94U3RhdHVzLlRFUk1JTkFURURcbiAgXTtcbiAgXG4gIHJldHVybiBmYy5kYXRlKHsgbWluOiBuZXcgRGF0ZSgnMjAyMS0wMS0wMScpLCBtYXg6IG5ldyBEYXRlKCcyMDI5LTEyLTMxJykgfSkuY2hhaW4oY3VycmVudFRpbWUgPT4ge1xuICAgIC8vIEdlbmVyYXRlIGFueSBleHBpcmF0aW9uIGRhdGUgKGV2ZW4gZXhwaXJlZClcbiAgICByZXR1cm4gZmMuZGF0ZSh7IG1pbjogbmV3IERhdGUoJzIwMjAtMDEtMDEnKSwgbWF4OiBuZXcgRGF0ZSgnMjAzMC0xMi0zMScpIH0pLmNoYWluKGV4cGlyYXRpb25EYXRlID0+IHtcbiAgICAgIHJldHVybiBiYXNlU2FuZGJveENvbmZpZ0FyYihcbiAgICAgICAgZmMuY29uc3RhbnQoZXhwaXJhdGlvbkRhdGUpLFxuICAgICAgICBmYy5jb25zdGFudEZyb20oLi4ubm9uQWN0aXZlU3RhdHVzZXMpXG4gICAgICApLm1hcChjb25maWcgPT4gKHtcbiAgICAgICAgY29uZmlnLFxuICAgICAgICBjdXJyZW50VGltZVxuICAgICAgfSkpO1xuICAgIH0pO1xuICB9KTtcbn07XG5cbmRlc2NyaWJlKCdMZWFzZSBFdmFsdWF0aW9uIFByb3BlcnR5IFRlc3RzJywgKCkgPT4ge1xuICAvKipcbiAgICogKipGZWF0dXJlOiBpbm5vdmF0aW9uLXNhbmRib3gsIFByb3BlcnR5IDY6IEV4cGlyZWQgbGVhc2UgdHJpZ2dlcnMgY2xlYW51cCoqXG4gICAqIFxuICAgKiAqRm9yIGFueSogc2FuZGJveCBjb25maWd1cmF0aW9uIHdoZXJlIGxlYXNlRXhwaXJhdGlvbkRhdGUgaXMgYmVmb3JlIHRoZSBjdXJyZW50IHRpbWUgXG4gICAqIGFuZCBzdGF0dXMgaXMgQUNUSVZFLCB0aGUgbGVhc2UgZXZhbHVhdGlvbiBmdW5jdGlvbiBTSEFMTCByZXR1cm4gYSBjbGVhbnVwLXJlcXVpcmVkIHJlc3VsdC5cbiAgICogXG4gICAqICoqVmFsaWRhdGVzOiBSZXF1aXJlbWVudHMgNC4xKipcbiAgICovXG4gIGl0KCdQcm9wZXJ0eSA2OiBFeHBpcmVkIGxlYXNlIHRyaWdnZXJzIGNsZWFudXAnLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkoZXhwaXJlZExlYXNlQ29uZmlnQXJiKCksICh7IGNvbmZpZywgY3VycmVudFRpbWUgfSkgPT4ge1xuICAgICAgICBjb25zdCByZXN1bHQgPSBldmFsdWF0ZUxlYXNlKGNvbmZpZywgY3VycmVudFRpbWUpO1xuICAgICAgICBcbiAgICAgICAgLy8gVmVyaWZ5IHRoZSBjb25maWcgaGFzIGV4cGlyZWQgbGVhc2UgYW5kIEFDVElWRSBzdGF0dXNcbiAgICAgICAgZXhwZWN0KGNvbmZpZy5sZWFzZUV4cGlyYXRpb25EYXRlLmdldFRpbWUoKSkudG9CZUxlc3NUaGFuKGN1cnJlbnRUaW1lLmdldFRpbWUoKSk7XG4gICAgICAgIGV4cGVjdChjb25maWcuc3RhdHVzKS50b0JlKFNhbmRib3hTdGF0dXMuQUNUSVZFKTtcbiAgICAgICAgXG4gICAgICAgIC8vIFZlcmlmeSB0aGUgcmVzdWx0IGlzIENMRUFOVVBfUkVRVUlSRURcbiAgICAgICAgZXhwZWN0KHJlc3VsdCkudG9CZShMZWFzZUV2YWx1YXRpb25SZXN1bHQuQ0xFQU5VUF9SRVFVSVJFRCk7XG4gICAgICB9KSxcbiAgICAgIHsgbnVtUnVuczogMTAwIH1cbiAgICApO1xuICB9KTtcblxuICAvKipcbiAgICogKipGZWF0dXJlOiBpbm5vdmF0aW9uLXNhbmRib3gsIFByb3BlcnR5IDc6IExlYXNlIHJlbWluZGVyIHdpdGhpbiA3IGRheXMqKlxuICAgKiBcbiAgICogKkZvciBhbnkqIHNhbmRib3ggY29uZmlndXJhdGlvbiB3aGVyZSBsZWFzZUV4cGlyYXRpb25EYXRlIGlzIHdpdGhpbiA3IGRheXMgb2YgY3VycmVudCB0aW1lIFxuICAgKiBhbmQgc3RhdHVzIGlzIEFDVElWRSwgdGhlIGxlYXNlIGV2YWx1YXRpb24gZnVuY3Rpb24gU0hBTEwgcmV0dXJuIGEgcmVtaW5kZXItcmVxdWlyZWQgcmVzdWx0LlxuICAgKiBcbiAgICogKipWYWxpZGF0ZXM6IFJlcXVpcmVtZW50cyA0LjUqKlxuICAgKi9cbiAgaXQoJ1Byb3BlcnR5IDc6IExlYXNlIHJlbWluZGVyIHdpdGhpbiA3IGRheXMnLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkocmVtaW5kZXJab25lQ29uZmlnQXJiKCksICh7IGNvbmZpZywgY3VycmVudFRpbWUgfSkgPT4ge1xuICAgICAgICBjb25zdCByZXN1bHQgPSBldmFsdWF0ZUxlYXNlKGNvbmZpZywgY3VycmVudFRpbWUpO1xuICAgICAgICBcbiAgICAgICAgLy8gVmVyaWZ5IHRoZSBjb25maWcgaXMgaW4gdGhlIHJlbWluZGVyIHpvbmVcbiAgICAgICAgY29uc3QgZGF5c1VudGlsRXhwaXJhdGlvbiA9IChjb25maWcubGVhc2VFeHBpcmF0aW9uRGF0ZS5nZXRUaW1lKCkgLSBjdXJyZW50VGltZS5nZXRUaW1lKCkpIC8gTVNfUEVSX0RBWTtcbiAgICAgICAgZXhwZWN0KGRheXNVbnRpbEV4cGlyYXRpb24pLnRvQmVHcmVhdGVyVGhhbigwKTtcbiAgICAgICAgZXhwZWN0KGRheXNVbnRpbEV4cGlyYXRpb24pLnRvQmVMZXNzVGhhbk9yRXF1YWwoNyk7XG4gICAgICAgIGV4cGVjdChjb25maWcuc3RhdHVzKS50b0JlKFNhbmRib3hTdGF0dXMuQUNUSVZFKTtcbiAgICAgICAgXG4gICAgICAgIC8vIFZlcmlmeSB0aGUgcmVzdWx0IGlzIFJFTUlOREVSX1JFUVVJUkVEXG4gICAgICAgIGV4cGVjdChyZXN1bHQpLnRvQmUoTGVhc2VFdmFsdWF0aW9uUmVzdWx0LlJFTUlOREVSX1JFUVVJUkVEKTtcbiAgICAgIH0pLFxuICAgICAgeyBudW1SdW5zOiAxMDAgfVxuICAgICk7XG4gIH0pO1xuXG4gIC8qKlxuICAgKiBBZGRpdGlvbmFsIHByb3BlcnR5OiBPSyB6b25lIHJldHVybnMgT0tcbiAgICogXG4gICAqICpGb3IgYW55KiBzYW5kYm94IGNvbmZpZ3VyYXRpb24gd2hlcmUgbGVhc2VFeHBpcmF0aW9uRGF0ZSBpcyBtb3JlIHRoYW4gNyBkYXlzIGF3YXlcbiAgICogYW5kIHN0YXR1cyBpcyBBQ1RJVkUsIHRoZSBsZWFzZSBldmFsdWF0aW9uIGZ1bmN0aW9uIFNIQUxMIHJldHVybiBPSy5cbiAgICovXG4gIGl0KCdQcm9wZXJ0eSA2LzcgY29tcGxlbWVudDogTGVhc2UgbW9yZSB0aGFuIDcgZGF5cyBhd2F5IHJldHVybnMgT0snLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkob2tab25lQ29uZmlnQXJiKCksICh7IGNvbmZpZywgY3VycmVudFRpbWUgfSkgPT4ge1xuICAgICAgICBjb25zdCByZXN1bHQgPSBldmFsdWF0ZUxlYXNlKGNvbmZpZywgY3VycmVudFRpbWUpO1xuICAgICAgICBcbiAgICAgICAgLy8gVmVyaWZ5IHRoZSBjb25maWcgaXMgaW4gdGhlIE9LIHpvbmVcbiAgICAgICAgY29uc3QgZGF5c1VudGlsRXhwaXJhdGlvbiA9IChjb25maWcubGVhc2VFeHBpcmF0aW9uRGF0ZS5nZXRUaW1lKCkgLSBjdXJyZW50VGltZS5nZXRUaW1lKCkpIC8gTVNfUEVSX0RBWTtcbiAgICAgICAgZXhwZWN0KGRheXNVbnRpbEV4cGlyYXRpb24pLnRvQmVHcmVhdGVyVGhhbig3KTtcbiAgICAgICAgZXhwZWN0KGNvbmZpZy5zdGF0dXMpLnRvQmUoU2FuZGJveFN0YXR1cy5BQ1RJVkUpO1xuICAgICAgICBcbiAgICAgICAgLy8gVmVyaWZ5IHRoZSByZXN1bHQgaXMgT0tcbiAgICAgICAgZXhwZWN0KHJlc3VsdCkudG9CZShMZWFzZUV2YWx1YXRpb25SZXN1bHQuT0spO1xuICAgICAgfSksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG5cbiAgLyoqXG4gICAqIEFkZGl0aW9uYWwgcHJvcGVydHk6IE5vbi1BQ1RJVkUgc3RhdHVzIGFsd2F5cyByZXR1cm5zIE9LXG4gICAqIFxuICAgKiAqRm9yIGFueSogc2FuZGJveCBjb25maWd1cmF0aW9uIHdoZXJlIHN0YXR1cyBpcyBub3QgQUNUSVZFLFxuICAgKiB0aGUgbGVhc2UgZXZhbHVhdGlvbiBmdW5jdGlvbiBTSEFMTCByZXR1cm4gT0sgcmVnYXJkbGVzcyBvZiBsZWFzZSBleHBpcmF0aW9uLlxuICAgKi9cbiAgaXQoJ05vbi1BQ1RJVkUgc3RhdHVzIGFsd2F5cyByZXR1cm5zIE9LJywgKCkgPT4ge1xuICAgIGZjLmFzc2VydChcbiAgICAgIGZjLnByb3BlcnR5KG5vbkFjdGl2ZVN0YXR1c0NvbmZpZ0FyYigpLCAoeyBjb25maWcsIGN1cnJlbnRUaW1lIH0pID0+IHtcbiAgICAgICAgY29uc3QgcmVzdWx0ID0gZXZhbHVhdGVMZWFzZShjb25maWcsIGN1cnJlbnRUaW1lKTtcbiAgICAgICAgXG4gICAgICAgIC8vIFZlcmlmeSB0aGUgY29uZmlnIGhhcyBub24tQUNUSVZFIHN0YXR1c1xuICAgICAgICBleHBlY3QoY29uZmlnLnN0YXR1cykubm90LnRvQmUoU2FuZGJveFN0YXR1cy5BQ1RJVkUpO1xuICAgICAgICBcbiAgICAgICAgLy8gVmVyaWZ5IHRoZSByZXN1bHQgaXMgT0tcbiAgICAgICAgZXhwZWN0KHJlc3VsdCkudG9CZShMZWFzZUV2YWx1YXRpb25SZXN1bHQuT0spO1xuICAgICAgfSksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG59KTtcblxuLyoqXG4gKiBHZW5lcmF0b3IgZm9yIGNvbmZpZ3VyYXRpb25zIHdpdGggdmFsaWQgZXh0ZW5zaW9uIGNvdW50cyAoYmVsb3cgbWF4KVxuICovXG5jb25zdCB2YWxpZEV4dGVuc2lvbkNvbmZpZ0FyYiA9IChtYXhFeHRlbnNpb25zOiBudW1iZXIgPSBERUZBVUxUX01BWF9FWFRFTlNJT05TKTogZmMuQXJiaXRyYXJ5PFNhbmRib3hDb25maWd1cmF0aW9uPiA9PiB7XG4gIHJldHVybiBmYy5yZWNvcmQoe1xuICAgIHNhbmRib3hJZDogZmMudXVpZCgpLFxuICAgIGFjY291bnRJZDogZmMuc3RyaW5nTWF0Y2hpbmcoL15bMC05XXsxMn0kLyksXG4gICAgb3duZXJJZDogZmMuc3RyaW5nKHsgbWluTGVuZ3RoOiAxLCBtYXhMZW5ndGg6IDUwIH0pLmZpbHRlcihzID0+IHMudHJpbSgpLmxlbmd0aCA+IDApLFxuICAgIG93bmVyRW1haWw6IGZjLmVtYWlsQWRkcmVzcygpLFxuICAgIHByb2plY3ROYW1lOiBmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogMTAwIH0pLmZpbHRlcihzID0+IHMudHJpbSgpLmxlbmd0aCA+IDApLFxuICAgIGJ1ZGdldExpbWl0OiBmYy5pbnRlZ2VyKHsgbWluOiAxLCBtYXg6IDEwMDAwMDAgfSksXG4gICAgY3VycmVudFNwZW5kOiBmYy5pbnRlZ2VyKHsgbWluOiAwLCBtYXg6IDEwMDAwMDAgfSksXG4gICAgbGVhc2VFeHBpcmF0aW9uRGF0ZTogZmMuZGF0ZSh7IG1pbjogbmV3IERhdGUoJzIwMjEtMDEtMDEnKSwgbWF4OiBuZXcgRGF0ZSgnMjAzMC0xMi0zMScpIH0pLFxuICAgIHN0YXR1czogZmMuY29uc3RhbnRGcm9tKC4uLk9iamVjdC52YWx1ZXMoU2FuZGJveFN0YXR1cykpLFxuICAgIGd1YXJkcmFpbFBvbGljeUlkczogZmMuYXJyYXkoZmMuc3RyaW5nKHsgbWluTGVuZ3RoOiAxLCBtYXhMZW5ndGg6IDUwIH0pLCB7IG1pbkxlbmd0aDogMCwgbWF4TGVuZ3RoOiAxMCB9KSxcbiAgICBleHRlbnNpb25Db3VudDogZmMuaW50ZWdlcih7IG1pbjogMCwgbWF4OiBtYXhFeHRlbnNpb25zIC0gMSB9KSxcbiAgICBjcmVhdGVkQXQ6IGZjLmRhdGUoeyBtaW46IG5ldyBEYXRlKCcyMDIwLTAxLTAxJyksIG1heDogbmV3IERhdGUoJzIwMzAtMTItMzEnKSB9KSxcbiAgICB1cGRhdGVkQXQ6IGZjLmRhdGUoeyBtaW46IG5ldyBEYXRlKCcyMDIwLTAxLTAxJyksIG1heDogbmV3IERhdGUoJzIwMzAtMTItMzEnKSB9KVxuICB9KTtcbn07XG5cbi8qKlxuICogR2VuZXJhdG9yIGZvciBjb25maWd1cmF0aW9ucyBhdCBvciBhYm92ZSBleHRlbnNpb24gbGltaXRcbiAqL1xuY29uc3QgYXRFeHRlbnNpb25MaW1pdENvbmZpZ0FyYiA9IChtYXhFeHRlbnNpb25zOiBudW1iZXIgPSBERUZBVUxUX01BWF9FWFRFTlNJT05TKTogZmMuQXJiaXRyYXJ5PFNhbmRib3hDb25maWd1cmF0aW9uPiA9PiB7XG4gIHJldHVybiBmYy5yZWNvcmQoe1xuICAgIHNhbmRib3hJZDogZmMudXVpZCgpLFxuICAgIGFjY291bnRJZDogZmMuc3RyaW5nTWF0Y2hpbmcoL15bMC05XXsxMn0kLyksXG4gICAgb3duZXJJZDogZmMuc3RyaW5nKHsgbWluTGVuZ3RoOiAxLCBtYXhMZW5ndGg6IDUwIH0pLmZpbHRlcihzID0+IHMudHJpbSgpLmxlbmd0aCA+IDApLFxuICAgIG93bmVyRW1haWw6IGZjLmVtYWlsQWRkcmVzcygpLFxuICAgIHByb2plY3ROYW1lOiBmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogMTAwIH0pLmZpbHRlcihzID0+IHMudHJpbSgpLmxlbmd0aCA+IDApLFxuICAgIGJ1ZGdldExpbWl0OiBmYy5pbnRlZ2VyKHsgbWluOiAxLCBtYXg6IDEwMDAwMDAgfSksXG4gICAgY3VycmVudFNwZW5kOiBmYy5pbnRlZ2VyKHsgbWluOiAwLCBtYXg6IDEwMDAwMDAgfSksXG4gICAgbGVhc2VFeHBpcmF0aW9uRGF0ZTogZmMuZGF0ZSh7IG1pbjogbmV3IERhdGUoJzIwMjEtMDEtMDEnKSwgbWF4OiBuZXcgRGF0ZSgnMjAzMC0xMi0zMScpIH0pLFxuICAgIHN0YXR1czogZmMuY29uc3RhbnRGcm9tKC4uLk9iamVjdC52YWx1ZXMoU2FuZGJveFN0YXR1cykpLFxuICAgIGd1YXJkcmFpbFBvbGljeUlkczogZmMuYXJyYXkoZmMuc3RyaW5nKHsgbWluTGVuZ3RoOiAxLCBtYXhMZW5ndGg6IDUwIH0pLCB7IG1pbkxlbmd0aDogMCwgbWF4TGVuZ3RoOiAxMCB9KSxcbiAgICBleHRlbnNpb25Db3VudDogZmMuaW50ZWdlcih7IG1pbjogbWF4RXh0ZW5zaW9ucywgbWF4OiBtYXhFeHRlbnNpb25zICsgMTAgfSksXG4gICAgY3JlYXRlZEF0OiBmYy5kYXRlKHsgbWluOiBuZXcgRGF0ZSgnMjAyMC0wMS0wMScpLCBtYXg6IG5ldyBEYXRlKCcyMDMwLTEyLTMxJykgfSksXG4gICAgdXBkYXRlZEF0OiBmYy5kYXRlKHsgbWluOiBuZXcgRGF0ZSgnMjAyMC0wMS0wMScpLCBtYXg6IG5ldyBEYXRlKCcyMDMwLTEyLTMxJykgfSlcbiAgfSk7XG59O1xuXG5kZXNjcmliZSgnTGVhc2UgRXh0ZW5zaW9uIFByb3BlcnR5IFRlc3RzJywgKCkgPT4ge1xuICAvKipcbiAgICogKipGZWF0dXJlOiBpbm5vdmF0aW9uLXNhbmRib3gsIFByb3BlcnR5IDg6IExlYXNlIGV4dGVuc2lvbiB1cGRhdGVzIGV4cGlyYXRpb24gY29ycmVjdGx5KipcbiAgICogXG4gICAqICpGb3IgYW55KiBzYW5kYm94IGNvbmZpZ3VyYXRpb24gd2l0aCBhIHZhbGlkIGxlYXNlIGV4cGlyYXRpb24gZGF0ZSBhbmQgYW55IHBvc2l0aXZlIGV4dGVuc2lvbiBcbiAgICogZHVyYXRpb24gaW4gZGF5cywgYWZ0ZXIgYXBwbHlpbmcgdGhlIGV4dGVuc2lvbiwgdGhlIG5ldyBsZWFzZUV4cGlyYXRpb25EYXRlIFNIQUxMIGVxdWFsIHRoZSBcbiAgICogb3JpZ2luYWwgbGVhc2VFeHBpcmF0aW9uRGF0ZSBwbHVzIHRoZSBleHRlbnNpb24gZHVyYXRpb24sIGFuZCBleHRlbnNpb25Db3VudCBTSEFMTCBiZSBpbmNyZW1lbnRlZCBieSAxLlxuICAgKiBcbiAgICogKipWYWxpZGF0ZXM6IFJlcXVpcmVtZW50cyA1LjIqKlxuICAgKi9cbiAgaXQoJ1Byb3BlcnR5IDg6IExlYXNlIGV4dGVuc2lvbiB1cGRhdGVzIGV4cGlyYXRpb24gY29ycmVjdGx5JywgKCkgPT4ge1xuICAgIGZjLmFzc2VydChcbiAgICAgIGZjLnByb3BlcnR5KFxuICAgICAgICB2YWxpZEV4dGVuc2lvbkNvbmZpZ0FyYigpLFxuICAgICAgICBmYy5pbnRlZ2VyKHsgbWluOiAxLCBtYXg6IDM2NSB9KSxcbiAgICAgICAgKGNvbmZpZywgZXh0ZW5zaW9uRGF5cykgPT4ge1xuICAgICAgICAgIGNvbnN0IG9yaWdpbmFsRXhwaXJhdGlvbiA9IGNvbmZpZy5sZWFzZUV4cGlyYXRpb25EYXRlLmdldFRpbWUoKTtcbiAgICAgICAgICBjb25zdCBvcmlnaW5hbEV4dGVuc2lvbkNvdW50ID0gY29uZmlnLmV4dGVuc2lvbkNvdW50O1xuICAgICAgICAgIFxuICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGV4dGVuZExlYXNlKGNvbmZpZywgZXh0ZW5zaW9uRGF5cyk7XG4gICAgICAgICAgXG4gICAgICAgICAgLy8gU2hvdWxkIHN1Y2NlZWQgZm9yIHZhbGlkIGV4dGVuc2lvbiBjb3VudFxuICAgICAgICAgIGV4cGVjdChyZXN1bHQuc3VjY2VzcykudG9CZSh0cnVlKTtcbiAgICAgICAgICBcbiAgICAgICAgICBpZiAocmVzdWx0LnN1Y2Nlc3MpIHtcbiAgICAgICAgICAgIC8vIFZlcmlmeSBuZXcgZXhwaXJhdGlvbiA9IG9sZCBleHBpcmF0aW9uICsgZXh0ZW5zaW9uIGRheXNcbiAgICAgICAgICAgIGNvbnN0IGV4cGVjdGVkTmV3RXhwaXJhdGlvbiA9IG9yaWdpbmFsRXhwaXJhdGlvbiArIChleHRlbnNpb25EYXlzICogTVNfUEVSX0RBWSk7XG4gICAgICAgICAgICBleHBlY3QocmVzdWx0LmNvbmZpZ3VyYXRpb24ubGVhc2VFeHBpcmF0aW9uRGF0ZS5nZXRUaW1lKCkpLnRvQmUoZXhwZWN0ZWROZXdFeHBpcmF0aW9uKTtcbiAgICAgICAgICAgIFxuICAgICAgICAgICAgLy8gVmVyaWZ5IGV4dGVuc2lvbkNvdW50IGlzIGluY3JlbWVudGVkIGJ5IDFcbiAgICAgICAgICAgIGV4cGVjdChyZXN1bHQuY29uZmlndXJhdGlvbi5leHRlbnNpb25Db3VudCkudG9CZShvcmlnaW5hbEV4dGVuc2lvbkNvdW50ICsgMSk7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICApLFxuICAgICAgeyBudW1SdW5zOiAxMDAgfVxuICAgICk7XG4gIH0pO1xuXG4gIC8qKlxuICAgKiAqKkZlYXR1cmU6IGlubm92YXRpb24tc2FuZGJveCwgUHJvcGVydHkgOTogRXh0ZW5zaW9uIGxpbWl0IGVuZm9yY2VtZW50KipcbiAgICogXG4gICAqICpGb3IgYW55KiBzYW5kYm94IGNvbmZpZ3VyYXRpb24gd2hlcmUgZXh0ZW5zaW9uQ291bnQgPj0gbWF4aW11bSBhbGxvd2VkIGV4dGVuc2lvbnMgKGNvbmZpZ3VyZWQgbGltaXQpLFxuICAgKiBhbiBleHRlbnNpb24gcmVxdWVzdCBTSEFMTCBiZSByZWplY3RlZC5cbiAgICogXG4gICAqICoqVmFsaWRhdGVzOiBSZXF1aXJlbWVudHMgNS4zKipcbiAgICovXG4gIGl0KCdQcm9wZXJ0eSA5OiBFeHRlbnNpb24gbGltaXQgZW5mb3JjZW1lbnQnLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkoXG4gICAgICAgIGF0RXh0ZW5zaW9uTGltaXRDb25maWdBcmIoKSxcbiAgICAgICAgZmMuaW50ZWdlcih7IG1pbjogMSwgbWF4OiAzNjUgfSksXG4gICAgICAgIChjb25maWcsIGV4dGVuc2lvbkRheXMpID0+IHtcbiAgICAgICAgICAvLyBWZXJpZnkgY29uZmlnIGlzIGF0IG9yIGFib3ZlIGV4dGVuc2lvbiBsaW1pdFxuICAgICAgICAgIGV4cGVjdChjb25maWcuZXh0ZW5zaW9uQ291bnQpLnRvQmVHcmVhdGVyVGhhbk9yRXF1YWwoREVGQVVMVF9NQVhfRVhURU5TSU9OUyk7XG4gICAgICAgICAgXG4gICAgICAgICAgY29uc3QgcmVzdWx0ID0gZXh0ZW5kTGVhc2UoY29uZmlnLCBleHRlbnNpb25EYXlzKTtcbiAgICAgICAgICBcbiAgICAgICAgICAvLyBTaG91bGQgYmUgcmVqZWN0ZWRcbiAgICAgICAgICBleHBlY3QocmVzdWx0LnN1Y2Nlc3MpLnRvQmUoZmFsc2UpO1xuICAgICAgICAgIFxuICAgICAgICAgIGlmICghcmVzdWx0LnN1Y2Nlc3MpIHtcbiAgICAgICAgICAgIC8vIFNob3VsZCBoYXZlIGEgZGVzY3JpcHRpdmUgZXJyb3IgbWVzc2FnZVxuICAgICAgICAgICAgZXhwZWN0KHJlc3VsdC5lcnJvcikudG9CZURlZmluZWQoKTtcbiAgICAgICAgICAgIGV4cGVjdChyZXN1bHQuZXJyb3IubGVuZ3RoKS50b0JlR3JlYXRlclRoYW4oMCk7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICApLFxuICAgICAgeyBudW1SdW5zOiAxMDAgfVxuICAgICk7XG4gIH0pO1xuXG4gIC8qKlxuICAgKiBBZGRpdGlvbmFsIHByb3BlcnR5OiBFeHRlbnNpb24gd2l0aCBjdXN0b20gbWF4IGxpbWl0XG4gICAqIFxuICAgKiBUZXN0cyB0aGF0IHRoZSBjb25maWd1cmFibGUgbWF4RXh0ZW5zaW9ucyBwYXJhbWV0ZXIgd29ya3MgY29ycmVjdGx5XG4gICAqL1xuICBpdCgnUHJvcGVydHkgOSB2YXJpYW50OiBDdXN0b20gbWF4IGV4dGVuc2lvbnMgbGltaXQgaXMgZW5mb3JjZWQnLCAoKSA9PiB7XG4gICAgY29uc3QgY3VzdG9tTWF4RXh0ZW5zaW9ucyA9IDU7XG4gICAgXG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkoXG4gICAgICAgIGF0RXh0ZW5zaW9uTGltaXRDb25maWdBcmIoY3VzdG9tTWF4RXh0ZW5zaW9ucyksXG4gICAgICAgIGZjLmludGVnZXIoeyBtaW46IDEsIG1heDogMzY1IH0pLFxuICAgICAgICAoY29uZmlnLCBleHRlbnNpb25EYXlzKSA9PiB7XG4gICAgICAgICAgLy8gVmVyaWZ5IGNvbmZpZyBpcyBhdCBvciBhYm92ZSBjdXN0b20gZXh0ZW5zaW9uIGxpbWl0XG4gICAgICAgICAgZXhwZWN0KGNvbmZpZy5leHRlbnNpb25Db3VudCkudG9CZUdyZWF0ZXJUaGFuT3JFcXVhbChjdXN0b21NYXhFeHRlbnNpb25zKTtcbiAgICAgICAgICBcbiAgICAgICAgICBjb25zdCByZXN1bHQgPSBleHRlbmRMZWFzZShjb25maWcsIGV4dGVuc2lvbkRheXMsIGN1c3RvbU1heEV4dGVuc2lvbnMpO1xuICAgICAgICAgIFxuICAgICAgICAgIC8vIFNob3VsZCBiZSByZWplY3RlZFxuICAgICAgICAgIGV4cGVjdChyZXN1bHQuc3VjY2VzcykudG9CZShmYWxzZSk7XG4gICAgICAgIH1cbiAgICAgICksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG59KTtcbiJdfQ==