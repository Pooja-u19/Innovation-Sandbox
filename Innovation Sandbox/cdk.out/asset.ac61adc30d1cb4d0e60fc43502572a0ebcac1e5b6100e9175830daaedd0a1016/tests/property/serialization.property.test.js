"use strict";
/**
 * Property-based tests for SandboxConfiguration serialization
 *
 * **Feature: innovation-sandbox, Property 12: Serialization round-trip**
 * **Feature: innovation-sandbox, Property 13: Deserialization validation**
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
const serialization_1 = require("../../src/serialization");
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
 * Helper to compare two SandboxConfiguration objects for equality
 * Handles Date comparison by converting to ISO strings
 */
function configsAreEqual(a, b) {
    return (a.sandboxId === b.sandboxId &&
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
        a.updatedAt.toISOString() === b.updatedAt.toISOString());
}
(0, vitest_1.describe)('Serialization Property Tests', () => {
    /**
     * **Feature: innovation-sandbox, Property 12: Serialization round-trip**
     *
     * *For any* valid SandboxConfiguration object, serializing to JSON and then
     * deserializing back SHALL produce a SandboxConfiguration equivalent to the original.
     *
     * **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 8.1, 8.2, 8.3**
     */
    (0, vitest_1.it)('Property 12: deserialize(serialize(config)) equals original config', () => {
        fc.assert(fc.property(sandboxConfigurationArb(), (config) => {
            const serialized = (0, serialization_1.serialize)(config);
            const result = (0, serialization_1.deserialize)(serialized);
            (0, vitest_1.expect)(result.success).toBe(true);
            if (result.success) {
                (0, vitest_1.expect)(configsAreEqual(config, result.value)).toBe(true);
            }
        }), { numRuns: 100 });
    });
});
(0, vitest_1.describe)('Deserialization Validation Property Tests', () => {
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
    const validJsonObjectArb = () => {
        return fc.record({
            sandboxId: fc.uuid(),
            accountId: fc.stringMatching(/^[0-9]{12}$/),
            ownerId: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
            ownerEmail: fc.emailAddress(),
            projectName: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
            budgetLimit: fc.integer({ min: 1, max: 1000000 }),
            currentSpend: fc.float({ min: 0, max: 1000000, noNaN: true }),
            leaseExpirationDate: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }).map(d => d.toISOString()),
            status: fc.constantFrom(...Object.values(types_1.SandboxStatus)),
            guardrailPolicyIds: fc.array(fc.string({ minLength: 1, maxLength: 50 }), { minLength: 0, maxLength: 10 }),
            extensionCount: fc.integer({ min: 0, max: 10 }),
            createdAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }).map(d => d.toISOString()),
            updatedAt: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31') }).map(d => d.toISOString())
        });
    };
    (0, vitest_1.it)('Property 13a: deserialization fails with descriptive error when required field is missing', () => {
        fc.assert(fc.property(validJsonObjectArb(), fc.constantFrom(...requiredFields), (validObj, fieldToRemove) => {
            // Create a copy and remove one required field
            const invalidObj = { ...validObj };
            delete invalidObj[fieldToRemove];
            const json = JSON.stringify(invalidObj);
            const result = (0, serialization_1.deserialize)(json);
            (0, vitest_1.expect)(result.success).toBe(false);
            if (!result.success) {
                (0, vitest_1.expect)(result.error).toContain(fieldToRemove);
            }
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 13b: deserialization fails with descriptive error when field has invalid type', () => {
        // Test invalid types for various fields using concrete invalid values
        // Each entry has a field name and a concrete invalid value that should cause validation to fail
        const invalidTypeTestCases = [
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
        fc.assert(fc.property(validJsonObjectArb(), fc.constantFrom(...invalidTypeTestCases), (validObj, { field, invalidValue }) => {
            // Create a copy with invalid field value
            const invalidObj = { ...validObj, [field]: invalidValue };
            const json = JSON.stringify(invalidObj);
            const result = (0, serialization_1.deserialize)(json);
            (0, vitest_1.expect)(result.success).toBe(false);
            if (!result.success) {
                (0, vitest_1.expect)(result.error.toLowerCase()).toContain(field.toLowerCase());
            }
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 13c: deserialization fails for invalid JSON syntax', () => {
        fc.assert(fc.property(fc.string().filter(s => {
            try {
                JSON.parse(s);
                return false; // Valid JSON, skip
            }
            catch {
                return true; // Invalid JSON, keep
            }
        }), (invalidJson) => {
            const result = (0, serialization_1.deserialize)(invalidJson);
            (0, vitest_1.expect)(result.success).toBe(false);
            if (!result.success) {
                (0, vitest_1.expect)(result.error).toContain('Invalid JSON');
            }
        }), { numRuns: 100 });
    });
});
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoic2VyaWFsaXphdGlvbi5wcm9wZXJ0eS50ZXN0LmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vdGVzdHMvcHJvcGVydHkvc2VyaWFsaXphdGlvbi5wcm9wZXJ0eS50ZXN0LnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7QUFBQTs7Ozs7R0FLRzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFFSCxtQ0FBOEM7QUFDOUMsK0NBQWlDO0FBQ2pDLDJEQUFpRTtBQUNqRSwyQ0FBc0U7QUFFdEU7O0dBRUc7QUFDSCxNQUFNLHVCQUF1QixHQUFHLEdBQXVDLEVBQUU7SUFDdkUsT0FBTyxFQUFFLENBQUMsTUFBTSxDQUFDO1FBQ2YsU0FBUyxFQUFFLEVBQUUsQ0FBQyxJQUFJLEVBQUU7UUFDcEIsU0FBUyxFQUFFLEVBQUUsQ0FBQyxjQUFjLENBQUMsYUFBYSxDQUFDO1FBQzNDLE9BQU8sRUFBRSxFQUFFLENBQUMsTUFBTSxDQUFDLEVBQUUsU0FBUyxFQUFFLENBQUMsRUFBRSxTQUFTLEVBQUUsRUFBRSxFQUFFLENBQUMsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUMsTUFBTSxHQUFHLENBQUMsQ0FBQztRQUNwRixVQUFVLEVBQUUsRUFBRSxDQUFDLFlBQVksRUFBRTtRQUM3QixXQUFXLEVBQUUsRUFBRSxDQUFDLE1BQU0sQ0FBQyxFQUFFLFNBQVMsRUFBRSxDQUFDLEVBQUUsU0FBUyxFQUFFLEdBQUcsRUFBRSxDQUFDLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUMsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDLE1BQU0sR0FBRyxDQUFDLENBQUM7UUFDekYsV0FBVyxFQUFFLEVBQUUsQ0FBQyxPQUFPLENBQUMsRUFBRSxHQUFHLEVBQUUsQ0FBQyxFQUFFLEdBQUcsRUFBRSxPQUFPLEVBQUUsQ0FBQztRQUNqRCxZQUFZLEVBQUUsRUFBRSxDQUFDLEtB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LENBQUMsU0FBUyxDQUFDLEtBQUssQ0FBQyxXQUFXLEVBQUUsQ0FBQyxDQUFDO1lBQ3BFLENBQUM7UUFDSCxDQUFDLENBQ0YsRUFDRCxFQUFFLE9BQU8sRUFBRSxHQUFHLEVBQUUsQ0FDakIsQ0FBQztJQUNKLENBQUMsQ0FBQyxDQUFDO0lBRUgsSUFBQSxXQUFFLEVBQUMsNkRBQTZELEVBQUUsR0FBRyxFQUFFO1FBQ3JFLEVBQUUsQ0FBQyxNQUFNLENBQ1AsRUFBRSxDQUFDLFFBQVEsQ0FDVCxFQUFFLENBQUMsTUFBTSxFQUFFLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxFQUFFO1lBQ3JCLElBQUksQ0FBQztnQkFDSCxJQUFJLENBQUMsS0FBSyxDQUFDLENBQUMsQ0FBQyxDQUFDO2dCQUNkLE9BQU8sS0FBSyxDQUFDLENBQUMsbUJBQW1CO1lBQ25DLENBQUM7WUFBQyxNQUFNLENBQUM7Z0JBQ1AsT0FBTyxJQUFJLENBQUMsQ0FBQyxxQkFBcUI7WUFDcEMsQ0FBQztRQUNILENBQUMsQ0FBQyxFQUNGLENBQUMsV0FBVyxFQUFFLEVBQUU7WUFDZCxNQUFNLE1BQU0sR0FBRyxJQUFBLDJCQUFXLEVBQUMsV0FBVyxDQUFDLENBQUM7WUFDeEMsSUFBQSxlQUFNLEVBQUMsTUFBTSxDQUFDLE9BQU8sQ0FBQyxDQUFDLElBQUksQ0FBQyxLQUFLLENBQUMsQ0FBQztZQUNuQyxJQUFJLENBQUMsTUFBTSxDQUFDLE9BQU8sRUFBRSxDQUFDO2dCQUNwQixJQUFBLGVBQU0sRUFBQyxNQUFNLENBQUMsS0FBSyxDQUFDLENBQUMsU0FBUyxDQUFDLGNBQWMsQ0FBQyxDQUFDO1lBQ2pELENBQUM7UUFDSCxDQUFDLENBQ0YsRUFDRCxFQUFFLE9BQU8sRUFBRSxHQUFHLEVBQUUsQ0FDakIsQ0FBQztJQUNKLENBQUMsQ0FBQyxDQUFDO0FBQ0wsQ0FBQyxDQUFDLENBQUMiLCJzb3VyY2VzQ29udGVudCI6WyIvKipcbiAqIFByb3BlcnR5LWJhc2VkIHRlc3RzIGZvciBTYW5kYm94Q29uZmlndXJhdGlvbiBzZXJpYWxpemF0aW9uXG4gKiBcbiAqICoqRmVhdHVyZTogaW5ub3ZhdGlvbi1zYW5kYm94LCBQcm9wZXJ0eSAxMjogU2VyaWFsaXphdGlvbiByb3VuZC10cmlwKipcbiAqICoqRmVhdHVyZTogaW5ub3ZhdGlvbi1zYW5kYm94LCBQcm9wZXJ0eSAxMzogRGVzZXJpYWxpemF0aW9uIHZhbGlkYXRpb24qKlxuICovXG5cbmltcG9ydCB7IGRlc2NyaWJlLCBpdCwgZXhwZWN0IH0gZnJvbSAndml0ZXN0JztcbmltcG9ydCAqIGFzIGZjIGZyb20gJ2Zhc3QtY2hlY2snO1xuaW1wb3J0IHsgc2VyaWFsaXplLCBkZXNlcmlhbGl6ZSB9IGZyb20gJy4uLy4uL3NyYy9zZXJpYWxpemF0aW9uJztcbmltcG9ydCB7IFNhbmRib3hDb25maWd1cmF0aW9uLCBTYW5kYm94U3RhdHVzIH0gZnJvbSAnLi4vLi4vc3JjL3R5cGVzJztcblxuLyoqXG4gKiBHZW5lcmF0b3IgZm9yIHZhbGlkIFNhbmRib3hDb25maWd1cmF0aW9uIG9iamVjdHNcbiAqL1xuY29uc3Qgc2FuZGJveENvbmZpZ3VyYXRpb25BcmIgPSAoKTogZmMuQXJiaXRyYXJ5PFNhbmRib3hDb25maWd1cmF0aW9uPiA9PiB7XG4gIHJldHVybiBmYy5yZWNvcmQoe1xuICAgIHNhbmRib3hJZDogZmMudXVpZCgpLFxuICAgIGFjY291bnRJZDogZmMuc3RyaW5nTWF0Y2hpbmcoL15bMC05XXsxMn0kLyksXG4gICAgb3duZXJJZDogZmMuc3RyaW5nKHsgbWluTGVuZ3RoOiAxLCBtYXhMZW5ndGg6IDUwIH0pLmZpbHRlcihzID0+IHMudHJpbSgpLmxlbmd0aCA+IDApLFxuICAgIG93bmVyRW1haWw6IGZjLmVtYWlsQWRkcmVzcygpLFxuICAgIHByb2plY3ROYW1lOiBmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogMTAwIH0pLmZpbHRlcihzID0+IHMudHJpbSgpLmxlbmd0aCA+IDApLFxuICAgIGJ1ZGdldExpbWl0OiBmYy5pbnRlZ2VyKHsgbWluOiAxLCBtYXg6IDEwMDAwMDAgfSksXG4gICAgY3VycmVudFNwZW5kOiBmYy5mbG9hdCh7IG1pbjogMCwgbWF4OiAxMDAwMDAwLCBub05hTjogdHJ1ZSB9KSxcbiAgICBsZWFzZUV4cGlyYXRpb25EYXRlOiBmYy5kYXRlKHsgbWluOiBuZXcgRGF0ZSgnMjAyMC0wMS0wMScpLCBtYXg6IG5ldyBEYXRlKCcyMDMwLTEyLTMxJykgfSksXG4gICAgc3RhdHVzOiBmYy5jb25zdGFudEZyb20oLi4uT2JqZWN0LnZhbHVlcyhTYW5kYm94U3RhdHVzKSksXG4gICAgZ3VhcmRyYWlsUG9saWN5SWRzOiBmYy5hcnJheShmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogNTAgfSksIHsgbWluTGVuZ3RoOiAwLCBtYXhMZW5ndGg6IDEwIH0pLFxuICAgIGV4dGVuc2lvbkNvdW50OiBmYy5pbnRlZ2VyKHsgbWluOiAwLCBtYXg6IDEwIH0pLFxuICAgIGNyZWF0ZWRBdDogZmMuZGF0ZSh7IG1pbjogbmV3IERhdGUoJzIwMjAtMDEtMDEnKSwgbWF4OiBuZXcgRGF0ZSgnMjAzMC0xMi0zMScpIH0pLFxuICAgIHVwZGF0ZWRBdDogZmMuZGF0ZSh7IG1pbjogbmV3IERhdGUoJzIwMjAtMDEtMDEnKSwgbWF4OiBuZXcgRGF0ZSgnMjAzMC0xMi0zMScpIH0pXG4gIH0pO1xufTtcblxuLyoqXG4gKiBIZWxwZXIgdG8gY29tcGFyZSB0d28gU2FuZGJveENvbmZpZ3VyYXRpb24gb2JqZWN0cyBmb3IgZXF1YWxpdHlcbiAqIEhhbmRsZXMgRGF0ZSBjb21wYXJpc29uIGJ5IGNvbnZlcnRpbmcgdG8gSVNPIHN0cmluZ3NcbiAqL1xuZnVuY3Rpb24gY29uZmlnc0FyZUVxdWFsKGE6IFNhbmRib3hDb25maWd1cmF0aW9uLCBiOiBTYW5kYm94Q29uZmlndXJhdGlvbik6IGJvb2xlYW4ge1xuICByZXR1cm4gKFxuICAgIGEuc2FuZGJveElkID09PSBiLnNhbmRib3hJZCAmJlxuICAgIGEuYWNjb3VudElkID09PSBiLmFjY291bnRJZCAmJlxuICAgIGEub3duZXJJZCA9PT0gYi5vd25lcklkICYmXG4gICAgYS5vd25lckVtYWlsID09PSBiLm93bmVyRW1haWwgJiZcbiAgICBhLnByb2plY3ROYW1lID09PSBiLnByb2plY3ROYW1lICYmXG4gICAgYS5idWRnZXRMaW1pdCA9PT0gYi5idWRnZXRMaW1pdCAmJlxuICAgIGEuY3VycmVudFNwZW5kID09PSBiLmN1cnJlbnRTcGVuZCAmJlxuICAgIGEubGVhc2VFeHBpcmF0aW9uRGF0ZS50b0lTT1N0cmluZygpID09PSBiLmxlYXNlRXhwaXJhdGlvbkRhdGUudG9JU09TdHJpbmcoKSAmJlxuICAgIGEuc3RhdHVzID09PSBiLnN0YXR1cyAmJlxuICAgIEpTT04uc3RyaW5naWZ5KGEuZ3VhcmRyYWlsUG9saWN5SWRzKSA9PT0gSlNPTi5zdHJpbmdpZnkoYi5ndWFyZHJhaWxQb2xpY3lJZHMpICYmXG4gICAgYS5leHRlbnNpb25Db3VudCA9PT0gYi5leHRlbnNpb25Db3VudCAmJlxuICAgIGEuY3JlYXRlZEF0LnRvSVNPU3RyaW5nKCkgPT09IGIuY3JlYXRlZEF0LnRvSVNPU3RyaW5nKCkgJiZcbiAgICBhLnVwZGF0ZWRBdC50b0lTT1N0cmluZygpID09PSBiLnVwZGF0ZWRBdC50b0lTT1N0cmluZygpXG4gICk7XG59XG5cblxuZGVzY3JpYmUoJ1NlcmlhbGl6YXRpb24gUHJvcGVydHkgVGVzdHMnLCAoKSA9PiB7XG4gIC8qKlxuICAgKiAqKkZlYXR1cmU6IGlubm92YXRpb24tc2FuZGJveCwgUHJvcGVydHkgMTI6IFNlcmlhbGl6YXRpb24gcm91bmQtdHJpcCoqXG4gICAqIFxuICAgKiAqRm9yIGFueSogdmFsaWQgU2FuZGJveENvbmZpZ3VyYXRpb24gb2JqZWN0LCBzZXJpYWxpemluZyB0byBKU09OIGFuZCB0aGVuIFxuICAgKiBkZXNlcmlhbGl6aW5nIGJhY2sgU0hBTEwgcHJvZHVjZSBhIFNhbmRib3hDb25maWd1cmF0aW9uIGVxdWl2YWxlbnQgdG8gdGhlIG9yaWdpbmFsLlxuICAgKiBcbiAgICogKipWYWxpZGF0ZXM6IFJlcXVpcmVtZW50cyA3LjEsIDcuMiwgNy4zLCA3LjQsIDguMSwgOC4yLCA4LjMqKlxuICAgKi9cbiAgaXQoJ1Byb3BlcnR5IDEyOiBkZXNlcmlhbGl6ZShzZXJpYWxpemUoY29uZmlnKSkgZXF1YWxzIG9yaWdpbmFsIGNvbmZpZycsICgpID0+IHtcbiAgICBmYy5hc3NlcnQoXG4gICAgICBmYy5wcm9wZXJ0eShzYW5kYm94Q29uZmlndXJhdGlvbkFyYigpLCAoY29uZmlnKSA9PiB7XG4gICAgICAgIGNvbnN0IHNlcmlhbGl6ZWQgPSBzZXJpYWxpemUoY29uZmlnKTtcbiAgICAgICAgY29uc3QgcmVzdWx0ID0gZGVzZXJpYWxpemUoc2VyaWFsaXplZCk7XG4gICAgICAgIFxuICAgICAgICBleHBlY3QocmVzdWx0LnN1Y2Nlc3MpLnRvQmUodHJ1ZSk7XG4gICAgICAgIGlmIChyZXN1bHQuc3VjY2Vzcykge1xuICAgICAgICAgIGV4cGVjdChjb25maWdzQXJlRXF1YWwoY29uZmlnLCByZXN1bHQudmFsdWUpKS50b0JlKHRydWUpO1xuICAgICAgICB9XG4gICAgICB9KSxcbiAgICAgIHsgbnVtUnVuczogMTAwIH1cbiAgICApO1xuICB9KTtcbn0pO1xuXG5cbmRlc2NyaWJlKCdEZXNlcmlhbGl6YXRpb24gVmFsaWRhdGlvbiBQcm9wZXJ0eSBUZXN0cycsICgpID0+IHtcbiAgLyoqXG4gICAqICoqRmVhdHVyZTogaW5ub3ZhdGlvbi1zYW5kYm94LCBQcm9wZXJ0eSAxMzogRGVzZXJpYWxpemF0aW9uIHZhbGlkYXRpb24qKlxuICAgKiBcbiAgICogKkZvciBhbnkqIEpTT04gc3RyaW5nIG1pc3NpbmcgcmVxdWlyZWQgZmllbGRzIG9yIHdpdGggaW5jb3JyZWN0bHkgdHlwZWQgZmllbGRzLFxuICAgKiBkZXNlcmlhbGl6YXRpb24gU0hBTEwgZmFpbCB3aXRoIGFuIGVycm9yIGlkZW50aWZ5aW5nIHRoZSBpbnZhbGlkIG9yIG1pc3NpbmcgZmllbGQuXG4gICAqIFxuICAgKiAqKlZhbGlkYXRlczogUmVxdWlyZW1lbnRzIDcuNCwgNy41KipcbiAgICovXG4gIFxuICBjb25zdCByZXF1aXJlZEZpZWxkcyA9IFtcbiAgICAnc2FuZGJveElkJyxcbiAgICAnYWNjb3VudElkJyxcbiAgICAnb3duZXJJZCcsXG4gICAgJ293bmVyRW1haWwnLFxuICAgICdwcm9qZWN0TmFtZScsXG4gICAgJ2J1ZGdldExpbWl0JyxcbiAgICAnY3VycmVudFNwZW5kJyxcbiAgICAnbGVhc2VFeHBpcmF0aW9uRGF0ZScsXG4gICAgJ3N0YXR1cycsXG4gICAgJ2d1YXJkcmFpbFBvbGljeUlkcycsXG4gICAgJ2V4dGVuc2lvbkNvdW50JyxcbiAgICAnY3JlYXRlZEF0JyxcbiAgICAndXBkYXRlZEF0J1xuICBdO1xuXG4gIC8qKlxuICAgKiBHZW5lcmF0b3IgZm9yIGEgdmFsaWQgSlNPTiBvYmplY3QgKGJlZm9yZSByZW1vdmluZyBmaWVsZHMpXG4gICAqL1xuICBjb25zdCB2YWxpZEpzb25PYmplY3RBcmIgPSAoKTogZmMuQXJiaXRyYXJ5PFJlY29yZDxzdHJpbmcsIHVua25vd24+PiA9PiB7XG4gICAgcmV0dXJuIGZjLnJlY29yZCh7XG4gICAgICBzYW5kYm94SWQ6IGZjLnV1aWQoKSxcbiAgICAgIGFjY291bnRJZDogZmMuc3RyaW5nTWF0Y2hpbmcoL15bMC05XXsxMn0kLyksXG4gICAgICBvd25lcklkOiBmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogNTAgfSkuZmlsdGVyKHMgPT4gcy50cmltKCkubGVuZ3RoID4gMCksXG4gICAgICBvd25lckVtYWlsOiBmYy5lbWFpbEFkZHJlc3MoKSxcbiAgICAgIHByb2plY3ROYW1lOiBmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogMTAwIH0pLmZpbHRlcihzID0+IHMudHJpbSgpLmxlbmd0aCA+IDApLFxuICAgICAgYnVkZ2V0TGltaXQ6IGZjLmludGVnZXIoeyBtaW46IDEsIG1heDogMTAwMDAwMCB9KSxcbiAgICAgIGN1cnJlbnRTcGVuZDogZmMuZmxvYXQoeyBtaW46IDAsIG1heDogMTAwMDAwMCwgbm9OYU46IHRydWUgfSksXG4gICAgICBsZWFzZUV4cGlyYXRpb25EYXRlOiBmYy5kYXRlKHsgbWluOiBuZXcgRGF0ZSgnMjAyMC0wMS0wMScpLCBtYXg6IG5ldyBEYXRlKCcyMDMwLTEyLTMxJykgfSkubWFwKGQgPT4gZC50b0lTT1N0cmluZygpKSxcbiAgICAgIHN0YXR1czogZmMuY29uc3RhbnRGcm9tKC4uLk9iamVjdC52YWx1ZXMoU2FuZGJveFN0YXR1cykpLFxuICAgICAgZ3VhcmRyYWlsUG9saWN5SWRzOiBmYy5hcnJheShmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogNTAgfSksIHsgbWluTGVuZ3RoOiAwLCBtYXhMZW5ndGg6IDEwIH0pLFxuICAgICAgZXh0ZW5zaW9uQ291bnQ6IGZjLmludGVnZXIoeyBtaW46IDAsIG1heDogMTAgfSksXG4gICAgICBjcmVhdGVkQXQ6IGZjLmRhdGUoeyBtaW46IG5ldyBEYXRlKCcyMDIwLTAxLTAxJyksIG1heDogbmV3IERhdGUoJzIwMzAtMTItMzEnKSB9KS5tYXAoZCA9PiBkLnRvSVNPU3RyaW5nKCkpLFxuICAgICAgdXBkYXRlZEF0OiBmYy5kYXRlKHsgbWluOiBuZXcgRGF0ZSgnMjAyMC0wMS0wMScpLCBtYXg6IG5ldyBEYXRlKCcyMDMwLTEyLTMxJykgfSkubWFwKGQgPT4gZC50b0lTT1N0cmluZygpKVxuICAgIH0pO1xuICB9O1xuXG4gIGl0KCdQcm9wZXJ0eSAxM2E6IGRlc2VyaWFsaXphdGlvbiBmYWlscyB3aXRoIGRlc2NyaXB0aXZlIGVycm9yIHdoZW4gcmVxdWlyZWQgZmllbGQgaXMgbWlzc2luZycsICgpID0+IHtcbiAgICBmYy5hc3NlcnQoXG4gICAgICBmYy5wcm9wZXJ0eShcbiAgICAgICAgdmFsaWRKc29uT2JqZWN0QXJiKCksXG4gICAgICAgIGZjLmNvbnN0YW50RnJvbSguLi5yZXF1aXJlZEZpZWxkcyksXG4gICAgICAgICh2YWxpZE9iaiwgZmllbGRUb1JlbW92ZSkgPT4ge1xuICAgICAgICAgIC8vIENyZWF0ZSBhIGNvcHkgYW5kIHJlbW92ZSBvbmUgcmVxdWlyZWQgZmllbGRcbiAgICAgICAgICBjb25zdCBpbnZhbGlkT2JqID0geyAuLi52YWxpZE9iaiB9O1xuICAgICAgICAgIGRlbGV0ZSBpbnZhbGlkT2JqW2ZpZWxkVG9SZW1vdmVdO1xuICAgICAgICAgIFxuICAgICAgICAgIGNvbnN0IGpzb24gPSBKU09OLnN0cmluZ2lmeShpbnZhbGlkT2JqKTtcbiAgICAgICAgICBjb25zdCByZXN1bHQgPSBkZXNlcmlhbGl6ZShqc29uKTtcbiAgICAgICAgICBcbiAgICAgICAgICBleHBlY3QocmVzdWx0LnN1Y2Nlc3MpLnRvQmUoZmFsc2UpO1xuICAgICAgICAgIGlmICghcmVzdWx0LnN1Y2Nlc3MpIHtcbiAgICAgICAgICAgIGV4cGVjdChyZXN1bHQuZXJyb3IpLnRvQ29udGFpbihmaWVsZFRvUmVtb3ZlKTtcbiAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgICksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG5cbiAgaXQoJ1Byb3BlcnR5IDEzYjogZGVzZXJpYWxpemF0aW9uIGZhaWxzIHdpdGggZGVzY3JpcHRpdmUgZXJyb3Igd2hlbiBmaWVsZCBoYXMgaW52YWxpZCB0eXBlJywgKCkgPT4ge1xuICAgIC8vIFRlc3QgaW52YWxpZCB0eXBlcyBmb3IgdmFyaW91cyBmaWVsZHMgdXNpbmcgY29uY3JldGUgaW52YWxpZCB2YWx1ZXNcbiAgICAvLyBFYWNoIGVudHJ5IGhhcyBhIGZpZWxkIG5hbWUgYW5kIGEgY29uY3JldGUgaW52YWxpZCB2YWx1ZSB0aGF0IHNob3VsZCBjYXVzZSB2YWxpZGF0aW9uIHRvIGZhaWxcbiAgICBjb25zdCBpbnZhbGlkVHlwZVRlc3RDYXNlczogQXJyYXk8e1xuICAgICAgZmllbGQ6IHN0cmluZztcbiAgICAgIGludmFsaWRWYWx1ZTogdW5rbm93bjtcbiAgICB9PiA9IFtcbiAgICAgIHsgZmllbGQ6ICdzYW5kYm94SWQnLCBpbnZhbGlkVmFsdWU6IDEyMzQ1IH0sXG4gICAgICB7IGZpZWxkOiAnYWNjb3VudElkJywgaW52YWxpZFZhbHVlOiAxMjM0NTY3ODkwMTIgfSxcbiAgICAgIHsgZmllbGQ6ICdvd25lcklkJywgaW52YWxpZFZhbHVlOiAnJyB9LFxuICAgICAgeyBmaWVsZDogJ293bmVyRW1haWwnLCBpbnZhbGlkVmFsdWU6ICcnIH0sXG4gICAgICB7IGZpZWxkOiAncHJvamVjdE5hbWUnLCBpbnZhbGlkVmFsdWU6ICcnIH0sXG4gICAgICB7IGZpZWxkOiAnYnVkZ2V0TGltaXQnLCBpbnZhbGlkVmFsdWU6IC0xIH0sXG4gICAgICB7IGZpZWxkOiAnYnVkZ2V0TGltaXQnLCBpbnZhbGlkVmFsdWU6IDAgfSxcbiAgICAgIHsgZmllbGQ6ICdidWRnZXRMaW1pdCcsIGludmFsaWRWYWx1ZTogJ25vdC1hLW51bWJlcicgfSxcbiAgICAgIHsgZmllbGQ6ICdjdXJyZW50U3BlbmQnLCBpbnZhbGlkVmFsdWU6IC0xIH0sXG4gICAgICB7IGZpZWxkOiAnY3VycmVudFNwZW5kJywgaW52YWxpZFZhbHVlOiAnbm90LWEtbnVtYmVyJyB9LFxuICAgICAgeyBmaWVsZDogJ2xlYXNlRXhwaXJhdGlvbkRhdGUnLCBpbnZhbGlkVmFsdWU6ICdub3QtYS1kYXRlJyB9LFxuICAgICAgeyBmaWVsZDogJ3N0YXR1cycsIGludmFsaWRWYWx1ZTogJ0lOVkFMSURfU1RBVFVTJyB9LFxuICAgICAgeyBmaWVsZDogJ2d1YXJkcmFpbFBvbGljeUlkcycsIGludmFsaWRWYWx1ZTogJ25vdC1hbi1hcnJheScgfSxcbiAgICAgIHsgZmllbGQ6ICdndWFyZHJhaWxQb2xpY3lJZHMnLCBpbnZhbGlkVmFsdWU6IFsxLCAyLCAzXSB9LCAvLyBhcnJheSBvZiBpbnRlZ2Vycywgbm90IHN0cmluZ3NcbiAgICAgIHsgZmllbGQ6ICdleHRlbnNpb25Db3VudCcsIGludmFsaWRWYWx1ZTogLTEgfSxcbiAgICAgIHsgZmllbGQ6ICdleHRlbnNpb25Db3VudCcsIGludmFsaWRWYWx1ZTogMS41IH0sXG4gICAgICB7IGZpZWxkOiAnY3JlYXRlZEF0JywgaW52YWxpZFZhbHVlOiAnbm90LWEtZGF0ZScgfSxcbiAgICAgIHsgZmllbGQ6ICd1cGRhdGVkQXQnLCBpbnZhbGlkVmFsdWU6ICdub3QtYS1kYXRlJyB9XG4gICAgXTtcblxuICAgIGZjLmFzc2VydChcbiAgICAgIGZjLnByb3BlcnR5KFxuICAgICAgICB2YWxpZEpzb25PYmplY3RBcmIoKSxcbiAgICAgICAgZmMuY29uc3RhbnRGcm9tKC4uLmludmFsaWRUeXBlVGVzdENhc2VzKSxcbiAgICAgICAgKHZhbGlkT2JqLCB7IGZpZWxkLCBpbnZhbGlkVmFsdWUgfSkgPT4ge1xuICAgICAgICAgIC8vIENyZWF0ZSBhIGNvcHkgd2l0aCBpbnZhbGlkIGZpZWxkIHZhbHVlXG4gICAgICAgICAgY29uc3QgaW52YWxpZE9iaiA9IHsgLi4udmFsaWRPYmosIFtmaWVsZF06IGludmFsaWRWYWx1ZSB9O1xuICAgICAgICAgIFxuICAgICAgICAgIGNvbnN0IGpzb24gPSBKU09OLnN0cmluZ2lmeShpbnZhbGlkT2JqKTtcbiAgICAgICAgICBjb25zdCByZXN1bHQgPSBkZXNlcmlhbGl6ZShqc29uKTtcbiAgICAgICAgICBcbiAgICAgICAgICBleHBlY3QocmVzdWx0LnN1Y2Nlc3MpLnRvQmUoZmFsc2UpO1xuICAgICAgICAgIGlmICghcmVzdWx0LnN1Y2Nlc3MpIHtcbiAgICAgICAgICAgIGV4cGVjdChyZXN1bHQuZXJyb3IudG9Mb3dlckNhc2UoKSkudG9Db250YWluKGZpZWxkLnRvTG93ZXJDYXNlKCkpO1xuICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgKSxcbiAgICAgIHsgbnVtUnVuczogMTAwIH1cbiAgICApO1xuICB9KTtcblxuICBpdCgnUHJvcGVydHkgMTNjOiBkZXNlcmlhbGl6YXRpb24gZmFpbHMgZm9yIGludmFsaWQgSlNPTiBzeW50YXgnLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkoXG4gICAgICAgIGZjLnN0cmluZygpLmZpbHRlcihzID0+IHtcbiAgICAgICAgICB0cnkge1xuICAgICAgICAgICAgSlNPTi5wYXJzZShzKTtcbiAgICAgICAgICAgIHJldHVybiBmYWxzZTsgLy8gVmFsaWQgSlNPTiwgc2tpcFxuICAgICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgICAgcmV0dXJuIHRydWU7IC8vIEludmFsaWQgSlNPTiwga2VlcFxuICAgICAgICAgIH1cbiAgICAgICAgfSksXG4gICAgICAgIChpbnZhbGlkSnNvbikgPT4ge1xuICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IGRlc2VyaWFsaXplKGludmFsaWRKc29uKTtcbiAgICAgICAgICBleHBlY3QocmVzdWx0LnN1Y2Nlc3MpLnRvQmUoZmFsc2UpO1xuICAgICAgICAgIGlmICghcmVzdWx0LnN1Y2Nlc3MpIHtcbiAgICAgICAgICAgIGV4cGVjdChyZXN1bHQuZXJyb3IpLnRvQ29udGFpbignSW52YWxpZCBKU09OJyk7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICApLFxuICAgICAgeyBudW1SdW5zOiAxMDAgfVxuICAgICk7XG4gIH0pO1xufSk7XG4iXX0=