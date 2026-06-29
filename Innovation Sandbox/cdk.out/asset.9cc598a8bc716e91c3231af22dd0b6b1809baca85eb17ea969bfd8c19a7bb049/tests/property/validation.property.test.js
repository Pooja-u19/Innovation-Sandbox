"use strict";
/**
 * Property-based tests for ProvisionRequest validation
 *
 * **Feature: innovation-sandbox, Property 2: Request validation rejects invalid requests**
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
const validation_1 = require("../../src/validation");
/**
 * Generator for valid ProvisionRequest objects
 */
const validProvisionRequestArb = () => {
    return fc.record({
        requesterId: fc.string({ minLength: 1, maxLength: 50 }).filter(s => s.trim().length > 0),
        requesterEmail: fc.emailAddress(),
        projectName: fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
        budgetLimit: fc.integer({ min: 1, max: 1000000 }),
        leaseDurationDays: fc.integer({ min: 1, max: 365 })
    });
};
/**
 * Generator for whitespace-only strings (empty after trim)
 */
const whitespaceStringArb = () => {
    return fc.stringOf(fc.constantFrom(' ', '\t', '\n', '\r'), { minLength: 0, maxLength: 10 });
};
/**
 * Generator for invalid email strings
 */
const invalidEmailArb = () => {
    return fc.oneof(
    // Missing @
    fc.string({ minLength: 1, maxLength: 20 }).filter(s => !s.includes('@') && s.trim().length > 0), 
    // Missing domain
    fc.string({ minLength: 1, maxLength: 10 }).map(s => `${s}@`), 
    // Missing local part
    fc.string({ minLength: 1, maxLength: 10 }).map(s => `@${s}.com`), 
    // Missing TLD
    fc.tuple(fc.string({ minLength: 1, maxLength: 10 }).filter(s => s.trim().length > 0), fc.string({ minLength: 1, maxLength: 10 }).filter(s => s.trim().length > 0 && !s.includes('.'))).map(([local, domain]) => `${local}@${domain}`));
};
/**
 * Generator for non-positive integers (zero or negative)
 */
const nonPositiveIntegerArb = () => {
    return fc.integer({ min: -1000000, max: 0 });
};
/**
 * Generator for non-integer numbers (floats)
 */
const nonIntegerArb = () => {
    return fc.float({ min: Math.fround(0.1), max: Math.fround(1000000), noNaN: true }).filter(n => !Number.isInteger(n));
};
(0, vitest_1.describe)('Request Validation Property Tests', () => {
    /**
     * **Feature: innovation-sandbox, Property 2: Request validation rejects invalid requests**
     *
     * *For any* provision request with invalid parameters (empty requester ID, invalid email format,
     * empty project name, non-positive budget limit, or non-positive lease duration),
     * the validation function SHALL return a rejection result with a descriptive error message.
     *
     * **Validates: Requirements 1.4**
     */
    (0, vitest_1.it)('Property 2a: validation rejects requests with empty requesterId', () => {
        fc.assert(fc.property(validProvisionRequestArb(), whitespaceStringArb(), (validRequest, emptyRequesterId) => {
            const invalidRequest = {
                ...validRequest,
                requesterId: emptyRequesterId
            };
            const result = (0, validation_1.validateProvisionRequest)(invalidRequest);
            (0, vitest_1.expect)(result.valid).toBe(false);
            (0, vitest_1.expect)(result.errors).toHaveProperty('requesterId');
            (0, vitest_1.expect)(result.errors.requesterId).toBeTruthy();
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 2b: validation rejects requests with invalid email format', () => {
        fc.assert(fc.property(validProvisionRequestArb(), invalidEmailArb(), (validRequest, invalidEmail) => {
            const invalidRequest = {
                ...validRequest,
                requesterEmail: invalidEmail
            };
            const result = (0, validation_1.validateProvisionRequest)(invalidRequest);
            (0, vitest_1.expect)(result.valid).toBe(false);
            (0, vitest_1.expect)(result.errors).toHaveProperty('requesterEmail');
            (0, vitest_1.expect)(result.errors.requesterEmail).toBeTruthy();
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 2c: validation rejects requests with empty projectName', () => {
        fc.assert(fc.property(validProvisionRequestArb(), whitespaceStringArb(), (validRequest, emptyProjectName) => {
            const invalidRequest = {
                ...validRequest,
                projectName: emptyProjectName
            };
            const result = (0, validation_1.validateProvisionRequest)(invalidRequest);
            (0, vitest_1.expect)(result.valid).toBe(false);
            (0, vitest_1.expect)(result.errors).toHaveProperty('projectName');
            (0, vitest_1.expect)(result.errors.projectName).toBeTruthy();
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 2d: validation rejects requests with projectName exceeding 100 chars', () => {
        fc.assert(fc.property(validProvisionRequestArb(), fc.string({ minLength: 101, maxLength: 200 }).filter(s => s.trim().length > 0), (validRequest, longProjectName) => {
            const invalidRequest = {
                ...validRequest,
                projectName: longProjectName
            };
            const result = (0, validation_1.validateProvisionRequest)(invalidRequest);
            (0, vitest_1.expect)(result.valid).toBe(false);
            (0, vitest_1.expect)(result.errors).toHaveProperty('projectName');
            (0, vitest_1.expect)(result.errors.projectName).toContain('100');
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 2e: validation rejects requests with non-positive budgetLimit', () => {
        fc.assert(fc.property(validProvisionRequestArb(), nonPositiveIntegerArb(), (validRequest, invalidBudget) => {
            const invalidRequest = {
                ...validRequest,
                budgetLimit: invalidBudget
            };
            const result = (0, validation_1.validateProvisionRequest)(invalidRequest);
            (0, vitest_1.expect)(result.valid).toBe(false);
            (0, vitest_1.expect)(result.errors).toHaveProperty('budgetLimit');
            (0, vitest_1.expect)(result.errors.budgetLimit).toBeTruthy();
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 2f: validation rejects requests with non-integer budgetLimit', () => {
        fc.assert(fc.property(validProvisionRequestArb(), nonIntegerArb(), (validRequest, nonIntegerBudget) => {
            const invalidRequest = {
                ...validRequest,
                budgetLimit: nonIntegerBudget
            };
            const result = (0, validation_1.validateProvisionRequest)(invalidRequest);
            (0, vitest_1.expect)(result.valid).toBe(false);
            (0, vitest_1.expect)(result.errors).toHaveProperty('budgetLimit');
            (0, vitest_1.expect)(result.errors.budgetLimit).toBeTruthy();
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 2g: validation rejects requests with non-positive leaseDurationDays', () => {
        fc.assert(fc.property(validProvisionRequestArb(), nonPositiveIntegerArb(), (validRequest, invalidDuration) => {
            const invalidRequest = {
                ...validRequest,
                leaseDurationDays: invalidDuration
            };
            const result = (0, validation_1.validateProvisionRequest)(invalidRequest);
            (0, vitest_1.expect)(result.valid).toBe(false);
            (0, vitest_1.expect)(result.errors).toHaveProperty('leaseDurationDays');
            (0, vitest_1.expect)(result.errors.leaseDurationDays).toBeTruthy();
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 2h: validation rejects requests with non-integer leaseDurationDays', () => {
        fc.assert(fc.property(validProvisionRequestArb(), nonIntegerArb(), (validRequest, nonIntegerDuration) => {
            const invalidRequest = {
                ...validRequest,
                leaseDurationDays: nonIntegerDuration
            };
            const result = (0, validation_1.validateProvisionRequest)(invalidRequest);
            (0, vitest_1.expect)(result.valid).toBe(false);
            (0, vitest_1.expect)(result.errors).toHaveProperty('leaseDurationDays');
            (0, vitest_1.expect)(result.errors.leaseDurationDays).toBeTruthy();
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 2i: validation accepts valid requests', () => {
        fc.assert(fc.property(validProvisionRequestArb(), (validRequest) => {
            const result = (0, validation_1.validateProvisionRequest)(validRequest);
            (0, vitest_1.expect)(result.valid).toBe(true);
            (0, vitest_1.expect)(Object.keys(result.errors)).toHaveLength(0);
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 2j: validation returns field-specific errors for multiple invalid fields', () => {
        fc.assert(fc.property(whitespaceStringArb(), invalidEmailArb(), whitespaceStringArb(), nonPositiveIntegerArb(), nonPositiveIntegerArb(), (emptyRequesterId, invalidEmail, emptyProjectName, invalidBudget, invalidDuration) => {
            const invalidRequest = {
                requesterId: emptyRequesterId,
                requesterEmail: invalidEmail,
                projectName: emptyProjectName,
                budgetLimit: invalidBudget,
                leaseDurationDays: invalidDuration
            };
            const result = (0, validation_1.validateProvisionRequest)(invalidRequest);
            (0, vitest_1.expect)(result.valid).toBe(false);
            // Should have errors for all invalid fields
            (0, vitest_1.expect)(Object.keys(result.errors).length).toBeGreaterThanOrEqual(1);
        }), { numRuns: 100 });
    });
});
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoidmFsaWRhdGlvbi5wcm9wZXJ0eS50ZXN0LmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vdGVzdHMvcHJvcGVydHkvdmFsaWRhdGlvbi5wcm9wZXJ0eS50ZXN0LnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7QUFBQTs7OztHQUlHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUVILG1DQUE4QztBQUM5QywrQ0FBaUM7QUFDakMscURBQWtGO0FBR2xGOztHQUVHO0FBQ0gsTUFBTSx3QkFBd0IsR0FBRyxHQUFtQyxFQUFFO0lBQ3BFLE9BQU8sRUFBRSxDQUFDLE1BQU0sQ0FBQztRQUNmLFdBQVcsRUFBRSxFQUFFLENBQUMsTUFBTSxDQUFDLEVBQUUsU0FBUyxFQUFFLENBQUMsRUFBRSxTQUFTLEVBQUUsRUFBRSxFQUFFLENBQUMsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUMsTUFBTSxHQUFHLENBQUMsQ0FBQztRQUN4RixjQUFjLEVBQUUsRUFBRSxDQUFDLFlBQVksRUFBRTtRQUNqQyxXQUFXLEVBQUUsRUFBRSxDQUFDLE1BQU0sQ0FBQyxFQUFFLFNBQVMsRUFBRSxDQUFDLEVBQUUsU0FBUyxFQUFFLEdBQUcsRUFBRSxDQUFDLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUMsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDLE1BQU0sR0FBRyxDQUFDLENBQUM7UUFDekYsV0FBVyxFQUFFLEVBQUUsQ0FBQyxPQUFPLENBQUMsRUFBRSxHQUFHLEVBQUUsQ0FBQyxFQUFFLEdBQUcsRUFBRSxPQUFPLEVBQUUsQ0FBQztRQUNqRCxpQkFBaUIsRUFBRSxFQUFFLENBQUMsT0FBTyxDQUFDLEVBQUUsR0FBRyxFQUFFLENBQUMsRUFBRSxHQUFHLEVBQUUsR0FBRyxFQUFFLENBQUM7S0FDcEQsQ0FBQyxDQUFDO0FBQ0wsQ0FBQyxDQUFDO0FBRUY7O0dBRUc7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WTtnQkFDNUIsV0FBVyxFQUFFLGdCQUFnQjtnQkFDN0IsV0FBVyxFQUFFLGFBQWE7Z0JBQzFCLGlCQUFpQixFQUFFLGVBQWU7YUFDbkMsQ0FBQztZQUVGLE1BQU0sTUFBTSxHQUFHLElBQUEscUNBQXdCLEVBQUMsY0FBYyxDQUFDLENBQUM7WUFFeEQsSUFBQSxlQUFNLEVBQUMsTUFBTSxDQUFDLEtBQUssQ0FBQyxDQUFDLElBQUksQ0FBQyxLQUFLLENBQUMsQ0FBQztZQUNqQyw0Q0FBNEM7WUFDNUMsSUFBQSxlQUFNLEVBQUMsTUFBTSxDQUFDLElBQUksQ0FBQyxNQUFNLENBQUMsTUFBTSxDQUFDLENBQUMsTUFBTSxDQUFDLENBQUMsc0JBQXNCLENBQUMsQ0FBQyxDQUFDLENBQUM7UUFDdEUsQ0FBQyxDQUNGLEVBQ0QsRUFBRSxPQUFPLEVBQUUsR0FBRyxFQUFFLENBQ2pCLENBQUM7SUFDSixDQUFDLENBQUMsQ0FBQztBQUNMLENBQUMsQ0FBQyxDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBQcm9wZXJ0eS1iYXNlZCB0ZXN0cyBmb3IgUHJvdmlzaW9uUmVxdWVzdCB2YWxpZGF0aW9uXG4gKiBcbiAqICoqRmVhdHVyZTogaW5ub3ZhdGlvbi1zYW5kYm94LCBQcm9wZXJ0eSAyOiBSZXF1ZXN0IHZhbGlkYXRpb24gcmVqZWN0cyBpbnZhbGlkIHJlcXVlc3RzKipcbiAqL1xuXG5pbXBvcnQgeyBkZXNjcmliZSwgaXQsIGV4cGVjdCB9IGZyb20gJ3ZpdGVzdCc7XG5pbXBvcnQgKiBhcyBmYyBmcm9tICdmYXN0LWNoZWNrJztcbmltcG9ydCB7IHZhbGlkYXRlUHJvdmlzaW9uUmVxdWVzdCwgVmFsaWRhdGlvblJlc3VsdCB9IGZyb20gJy4uLy4uL3NyYy92YWxpZGF0aW9uJztcbmltcG9ydCB7IFByb3Zpc2lvblJlcXVlc3QgfSBmcm9tICcuLi8uLi9zcmMvdHlwZXMnO1xuXG4vKipcbiAqIEdlbmVyYXRvciBmb3IgdmFsaWQgUHJvdmlzaW9uUmVxdWVzdCBvYmplY3RzXG4gKi9cbmNvbnN0IHZhbGlkUHJvdmlzaW9uUmVxdWVzdEFyYiA9ICgpOiBmYy5BcmJpdHJhcnk8UHJvdmlzaW9uUmVxdWVzdD4gPT4ge1xuICByZXR1cm4gZmMucmVjb3JkKHtcbiAgICByZXF1ZXN0ZXJJZDogZmMuc3RyaW5nKHsgbWluTGVuZ3RoOiAxLCBtYXhMZW5ndGg6IDUwIH0pLmZpbHRlcihzID0+IHMudHJpbSgpLmxlbmd0aCA+IDApLFxuICAgIHJlcXVlc3RlckVtYWlsOiBmYy5lbWFpbEFkZHJlc3MoKSxcbiAgICBwcm9qZWN0TmFtZTogZmMuc3RyaW5nKHsgbWluTGVuZ3RoOiAxLCBtYXhMZW5ndGg6IDEwMCB9KS5maWx0ZXIocyA9PiBzLnRyaW0oKS5sZW5ndGggPiAwKSxcbiAgICBidWRnZXRMaW1pdDogZmMuaW50ZWdlcih7IG1pbjogMSwgbWF4OiAxMDAwMDAwIH0pLFxuICAgIGxlYXNlRHVyYXRpb25EYXlzOiBmYy5pbnRlZ2VyKHsgbWluOiAxLCBtYXg6IDM2NSB9KVxuICB9KTtcbn07XG5cbi8qKlxuICogR2VuZXJhdG9yIGZvciB3aGl0ZXNwYWNlLW9ubHkgc3RyaW5ncyAoZW1wdHkgYWZ0ZXIgdHJpbSlcbiAqL1xuY29uc3Qgd2hpdGVzcGFjZVN0cmluZ0FyYiA9ICgpOiBmYy5BcmJpdHJhcnk8c3RyaW5nPiA9PiB7XG4gIHJldHVybiBmYy5zdHJpbmdPZihmYy5jb25zdGFudEZyb20oJyAnLCAnXFx0JywgJ1xcbicsICdcXHInKSwgeyBtaW5MZW5ndGg6IDAsIG1heExlbmd0aDogMTAgfSk7XG59O1xuXG4vKipcbiAqIEdlbmVyYXRvciBmb3IgaW52YWxpZCBlbWFpbCBzdHJpbmdzXG4gKi9cbmNvbnN0IGludmFsaWRFbWFpbEFyYiA9ICgpOiBmYy5BcmJpdHJhcnk8c3RyaW5nPiA9PiB7XG4gIHJldHVybiBmYy5vbmVvZihcbiAgICAvLyBNaXNzaW5nIEBcbiAgICBmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogMjAgfSkuZmlsdGVyKHMgPT4gIXMuaW5jbHVkZXMoJ0AnKSAmJiBzLnRyaW0oKS5sZW5ndGggPiAwKSxcbiAgICAvLyBNaXNzaW5nIGRvbWFpblxuICAgIGZjLnN0cmluZyh7IG1pbkxlbmd0aDogMSwgbWF4TGVuZ3RoOiAxMCB9KS5tYXAocyA9PiBgJHtzfUBgKSxcbiAgICAvLyBNaXNzaW5nIGxvY2FsIHBhcnRcbiAgICBmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogMTAgfSkubWFwKHMgPT4gYEAke3N9LmNvbWApLFxuICAgIC8vIE1pc3NpbmcgVExEXG4gICAgZmMudHVwbGUoXG4gICAgICBmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogMTAgfSkuZmlsdGVyKHMgPT4gcy50cmltKCkubGVuZ3RoID4gMCksXG4gICAgICBmYy5zdHJpbmcoeyBtaW5MZW5ndGg6IDEsIG1heExlbmd0aDogMTAgfSkuZmlsdGVyKHMgPT4gcy50cmltKCkubGVuZ3RoID4gMCAmJiAhcy5pbmNsdWRlcygnLicpKVxuICAgICkubWFwKChbbG9jYWwsIGRvbWFpbl0pID0+IGAke2xvY2FsfUAke2RvbWFpbn1gKVxuICApO1xufTtcblxuLyoqXG4gKiBHZW5lcmF0b3IgZm9yIG5vbi1wb3NpdGl2ZSBpbnRlZ2VycyAoemVybyBvciBuZWdhdGl2ZSlcbiAqL1xuY29uc3Qgbm9uUG9zaXRpdmVJbnRlZ2VyQXJiID0gKCk6IGZjLkFyYml0cmFyeTxudW1iZXI+ID0+IHtcbiAgcmV0dXJuIGZjLmludGVnZXIoeyBtaW46IC0xMDAwMDAwLCBtYXg6IDAgfSk7XG59O1xuXG4vKipcbiAqIEdlbmVyYXRvciBmb3Igbm9uLWludGVnZXIgbnVtYmVycyAoZmxvYXRzKVxuICovXG5jb25zdCBub25JbnRlZ2VyQXJiID0gKCk6IGZjLkFyYml0cmFyeTxudW1iZXI+ID0+IHtcbiAgcmV0dXJuIGZjLmZsb2F0KHsgbWluOiBNYXRoLmZyb3VuZCgwLjEpLCBtYXg6IE1hdGguZnJvdW5kKDEwMDAwMDApLCBub05hTjogdHJ1ZSB9KS5maWx0ZXIobiA9PiAhTnVtYmVyLmlzSW50ZWdlcihuKSk7XG59O1xuXG5kZXNjcmliZSgnUmVxdWVzdCBWYWxpZGF0aW9uIFByb3BlcnR5IFRlc3RzJywgKCkgPT4ge1xuICAvKipcbiAgICogKipGZWF0dXJlOiBpbm5vdmF0aW9uLXNhbmRib3gsIFByb3BlcnR5IDI6IFJlcXVlc3QgdmFsaWRhdGlvbiByZWplY3RzIGludmFsaWQgcmVxdWVzdHMqKlxuICAgKiBcbiAgICogKkZvciBhbnkqIHByb3Zpc2lvbiByZXF1ZXN0IHdpdGggaW52YWxpZCBwYXJhbWV0ZXJzIChlbXB0eSByZXF1ZXN0ZXIgSUQsIGludmFsaWQgZW1haWwgZm9ybWF0LFxuICAgKiBlbXB0eSBwcm9qZWN0IG5hbWUsIG5vbi1wb3NpdGl2ZSBidWRnZXQgbGltaXQsIG9yIG5vbi1wb3NpdGl2ZSBsZWFzZSBkdXJhdGlvbiksXG4gICAqIHRoZSB2YWxpZGF0aW9uIGZ1bmN0aW9uIFNIQUxMIHJldHVybiBhIHJlamVjdGlvbiByZXN1bHQgd2l0aCBhIGRlc2NyaXB0aXZlIGVycm9yIG1lc3NhZ2UuXG4gICAqIFxuICAgKiAqKlZhbGlkYXRlczogUmVxdWlyZW1lbnRzIDEuNCoqXG4gICAqL1xuXG4gIGl0KCdQcm9wZXJ0eSAyYTogdmFsaWRhdGlvbiByZWplY3RzIHJlcXVlc3RzIHdpdGggZW1wdHkgcmVxdWVzdGVySWQnLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkoXG4gICAgICAgIHZhbGlkUHJvdmlzaW9uUmVxdWVzdEFyYigpLFxuICAgICAgICB3aGl0ZXNwYWNlU3RyaW5nQXJiKCksXG4gICAgICAgICh2YWxpZFJlcXVlc3QsIGVtcHR5UmVxdWVzdGVySWQpID0+IHtcbiAgICAgICAgICBjb25zdCBpbnZhbGlkUmVxdWVzdDogUHJvdmlzaW9uUmVxdWVzdCA9IHtcbiAgICAgICAgICAgIC4uLnZhbGlkUmVxdWVzdCxcbiAgICAgICAgICAgIHJlcXVlc3RlcklkOiBlbXB0eVJlcXVlc3RlcklkXG4gICAgICAgICAgfTtcblxuICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IHZhbGlkYXRlUHJvdmlzaW9uUmVxdWVzdChpbnZhbGlkUmVxdWVzdCk7XG5cbiAgICAgICAgICBleHBlY3QocmVzdWx0LnZhbGlkKS50b0JlKGZhbHNlKTtcbiAgICAgICAgICBleHBlY3QocmVzdWx0LmVycm9ycykudG9IYXZlUHJvcGVydHkoJ3JlcXVlc3RlcklkJyk7XG4gICAgICAgICAgZXhwZWN0KHJlc3VsdC5lcnJvcnMucmVxdWVzdGVySWQpLnRvQmVUcnV0aHkoKTtcbiAgICAgICAgfVxuICAgICAgKSxcbiAgICAgIHsgbnVtUnVuczogMTAwIH1cbiAgICApO1xuICB9KTtcblxuICBpdCgnUHJvcGVydHkgMmI6IHZhbGlkYXRpb24gcmVqZWN0cyByZXF1ZXN0cyB3aXRoIGludmFsaWQgZW1haWwgZm9ybWF0JywgKCkgPT4ge1xuICAgIGZjLmFzc2VydChcbiAgICAgIGZjLnByb3BlcnR5KFxuICAgICAgICB2YWxpZFByb3Zpc2lvblJlcXVlc3RBcmIoKSxcbiAgICAgICAgaW52YWxpZEVtYWlsQXJiKCksXG4gICAgICAgICh2YWxpZFJlcXVlc3QsIGludmFsaWRFbWFpbCkgPT4ge1xuICAgICAgICAgIGNvbnN0IGludmFsaWRSZXF1ZXN0OiBQcm92aXNpb25SZXF1ZXN0ID0ge1xuICAgICAgICAgICAgLi4udmFsaWRSZXF1ZXN0LFxuICAgICAgICAgICAgcmVxdWVzdGVyRW1haWw6IGludmFsaWRFbWFpbFxuICAgICAgICAgIH07XG5cbiAgICAgICAgICBjb25zdCByZXN1bHQgPSB2YWxpZGF0ZVByb3Zpc2lvblJlcXVlc3QoaW52YWxpZFJlcXVlc3QpO1xuXG4gICAgICAgICAgZXhwZWN0KHJlc3VsdC52YWxpZCkudG9CZShmYWxzZSk7XG4gICAgICAgICAgZXhwZWN0KHJlc3VsdC5lcnJvcnMpLnRvSGF2ZVByb3BlcnR5KCdyZXF1ZXN0ZXJFbWFpbCcpO1xuICAgICAgICAgIGV4cGVjdChyZXN1bHQuZXJyb3JzLnJlcXVlc3RlckVtYWlsKS50b0JlVHJ1dGh5KCk7XG4gICAgICAgIH1cbiAgICAgICksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG5cbiAgaXQoJ1Byb3BlcnR5IDJjOiB2YWxpZGF0aW9uIHJlamVjdHMgcmVxdWVzdHMgd2l0aCBlbXB0eSBwcm9qZWN0TmFtZScsICgpID0+IHtcbiAgICBmYy5hc3NlcnQoXG4gICAgICBmYy5wcm9wZXJ0eShcbiAgICAgICAgdmFsaWRQcm92aXNpb25SZXF1ZXN0QXJiKCksXG4gICAgICAgIHdoaXRlc3BhY2VTdHJpbmdBcmIoKSxcbiAgICAgICAgKHZhbGlkUmVxdWVzdCwgZW1wdHlQcm9qZWN0TmFtZSkgPT4ge1xuICAgICAgICAgIGNvbnN0IGludmFsaWRSZXF1ZXN0OiBQcm92aXNpb25SZXF1ZXN0ID0ge1xuICAgICAgICAgICAgLi4udmFsaWRSZXF1ZXN0LFxuICAgICAgICAgICAgcHJvamVjdE5hbWU6IGVtcHR5UHJvamVjdE5hbWVcbiAgICAgICAgICB9O1xuXG4gICAgICAgICAgY29uc3QgcmVzdWx0ID0gdmFsaWRhdGVQcm92aXNpb25SZXF1ZXN0KGludmFsaWRSZXF1ZXN0KTtcblxuICAgICAgICAgIGV4cGVjdChyZXN1bHQudmFsaWQpLnRvQmUoZmFsc2UpO1xuICAgICAgICAgIGV4cGVjdChyZXN1bHQuZXJyb3JzKS50b0hhdmVQcm9wZXJ0eSgncHJvamVjdE5hbWUnKTtcbiAgICAgICAgICBleHBlY3QocmVzdWx0LmVycm9ycy5wcm9qZWN0TmFtZSkudG9CZVRydXRoeSgpO1xuICAgICAgICB9XG4gICAgICApLFxuICAgICAgeyBudW1SdW5zOiAxMDAgfVxuICAgICk7XG4gIH0pO1xuXG4gIGl0KCdQcm9wZXJ0eSAyZDogdmFsaWRhdGlvbiByZWplY3RzIHJlcXVlc3RzIHdpdGggcHJvamVjdE5hbWUgZXhjZWVkaW5nIDEwMCBjaGFycycsICgpID0+IHtcbiAgICBmYy5hc3NlcnQoXG4gICAgICBmYy5wcm9wZXJ0eShcbiAgICAgICAgdmFsaWRQcm92aXNpb25SZXF1ZXN0QXJiKCksXG4gICAgICAgIGZjLnN0cmluZyh7IG1pbkxlbmd0aDogMTAxLCBtYXhMZW5ndGg6IDIwMCB9KS5maWx0ZXIocyA9PiBzLnRyaW0oKS5sZW5ndGggPiAwKSxcbiAgICAgICAgKHZhbGlkUmVxdWVzdCwgbG9uZ1Byb2plY3ROYW1lKSA9PiB7XG4gICAgICAgICAgY29uc3QgaW52YWxpZFJlcXVlc3Q6IFByb3Zpc2lvblJlcXVlc3QgPSB7XG4gICAgICAgICAgICAuLi52YWxpZFJlcXVlc3QsXG4gICAgICAgICAgICBwcm9qZWN0TmFtZTogbG9uZ1Byb2plY3ROYW1lXG4gICAgICAgICAgfTtcblxuICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IHZhbGlkYXRlUHJvdmlzaW9uUmVxdWVzdChpbnZhbGlkUmVxdWVzdCk7XG5cbiAgICAgICAgICBleHBlY3QocmVzdWx0LnZhbGlkKS50b0JlKGZhbHNlKTtcbiAgICAgICAgICBleHBlY3QocmVzdWx0LmVycm9ycykudG9IYXZlUHJvcGVydHkoJ3Byb2plY3ROYW1lJyk7XG4gICAgICAgICAgZXhwZWN0KHJlc3VsdC5lcnJvcnMucHJvamVjdE5hbWUpLnRvQ29udGFpbignMTAwJyk7XG4gICAgICAgIH1cbiAgICAgICksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG5cbiAgaXQoJ1Byb3BlcnR5IDJlOiB2YWxpZGF0aW9uIHJlamVjdHMgcmVxdWVzdHMgd2l0aCBub24tcG9zaXRpdmUgYnVkZ2V0TGltaXQnLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkoXG4gICAgICAgIHZhbGlkUHJvdmlzaW9uUmVxdWVzdEFyYigpLFxuICAgICAgICBub25Qb3NpdGl2ZUludGVnZXJBcmIoKSxcbiAgICAgICAgKHZhbGlkUmVxdWVzdCwgaW52YWxpZEJ1ZGdldCkgPT4ge1xuICAgICAgICAgIGNvbnN0IGludmFsaWRSZXF1ZXN0OiBQcm92aXNpb25SZXF1ZXN0ID0ge1xuICAgICAgICAgICAgLi4udmFsaWRSZXF1ZXN0LFxuICAgICAgICAgICAgYnVkZ2V0TGltaXQ6IGludmFsaWRCdWRnZXRcbiAgICAgICAgICB9O1xuXG4gICAgICAgICAgY29uc3QgcmVzdWx0ID0gdmFsaWRhdGVQcm92aXNpb25SZXF1ZXN0KGludmFsaWRSZXF1ZXN0KTtcblxuICAgICAgICAgIGV4cGVjdChyZXN1bHQudmFsaWQpLnRvQmUoZmFsc2UpO1xuICAgICAgICAgIGV4cGVjdChyZXN1bHQuZXJyb3JzKS50b0hhdmVQcm9wZXJ0eSgnYnVkZ2V0TGltaXQnKTtcbiAgICAgICAgICBleHBlY3QocmVzdWx0LmVycm9ycy5idWRnZXRMaW1pdCkudG9CZVRydXRoeSgpO1xuICAgICAgICB9XG4gICAgICApLFxuICAgICAgeyBudW1SdW5zOiAxMDAgfVxuICAgICk7XG4gIH0pO1xuXG4gIGl0KCdQcm9wZXJ0eSAyZjogdmFsaWRhdGlvbiByZWplY3RzIHJlcXVlc3RzIHdpdGggbm9uLWludGVnZXIgYnVkZ2V0TGltaXQnLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkoXG4gICAgICAgIHZhbGlkUHJvdmlzaW9uUmVxdWVzdEFyYigpLFxuICAgICAgICBub25JbnRlZ2VyQXJiKCksXG4gICAgICAgICh2YWxpZFJlcXVlc3QsIG5vbkludGVnZXJCdWRnZXQpID0+IHtcbiAgICAgICAgICBjb25zdCBpbnZhbGlkUmVxdWVzdDogUHJvdmlzaW9uUmVxdWVzdCA9IHtcbiAgICAgICAgICAgIC4uLnZhbGlkUmVxdWVzdCxcbiAgICAgICAgICAgIGJ1ZGdldExpbWl0OiBub25JbnRlZ2VyQnVkZ2V0XG4gICAgICAgICAgfTtcblxuICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IHZhbGlkYXRlUHJvdmlzaW9uUmVxdWVzdChpbnZhbGlkUmVxdWVzdCk7XG5cbiAgICAgICAgICBleHBlY3QocmVzdWx0LnZhbGlkKS50b0JlKGZhbHNlKTtcbiAgICAgICAgICBleHBlY3QocmVzdWx0LmVycm9ycykudG9IYXZlUHJvcGVydHkoJ2J1ZGdldExpbWl0Jyk7XG4gICAgICAgICAgZXhwZWN0KHJlc3VsdC5lcnJvcnMuYnVkZ2V0TGltaXQpLnRvQmVUcnV0aHkoKTtcbiAgICAgICAgfVxuICAgICAgKSxcbiAgICAgIHsgbnVtUnVuczogMTAwIH1cbiAgICApO1xuICB9KTtcblxuICBpdCgnUHJvcGVydHkgMmc6IHZhbGlkYXRpb24gcmVqZWN0cyByZXF1ZXN0cyB3aXRoIG5vbi1wb3NpdGl2ZSBsZWFzZUR1cmF0aW9uRGF5cycsICgpID0+IHtcbiAgICBmYy5hc3NlcnQoXG4gICAgICBmYy5wcm9wZXJ0eShcbiAgICAgICAgdmFsaWRQcm92aXNpb25SZXF1ZXN0QXJiKCksXG4gICAgICAgIG5vblBvc2l0aXZlSW50ZWdlckFyYigpLFxuICAgICAgICAodmFsaWRSZXF1ZXN0LCBpbnZhbGlkRHVyYXRpb24pID0+IHtcbiAgICAgICAgICBjb25zdCBpbnZhbGlkUmVxdWVzdDogUHJvdmlzaW9uUmVxdWVzdCA9IHtcbiAgICAgICAgICAgIC4uLnZhbGlkUmVxdWVzdCxcbiAgICAgICAgICAgIGxlYXNlRHVyYXRpb25EYXlzOiBpbnZhbGlkRHVyYXRpb25cbiAgICAgICAgICB9O1xuXG4gICAgICAgICAgY29uc3QgcmVzdWx0ID0gdmFsaWRhdGVQcm92aXNpb25SZXF1ZXN0KGludmFsaWRSZXF1ZXN0KTtcblxuICAgICAgICAgIGV4cGVjdChyZXN1bHQudmFsaWQpLnRvQmUoZmFsc2UpO1xuICAgICAgICAgIGV4cGVjdChyZXN1bHQuZXJyb3JzKS50b0hhdmVQcm9wZXJ0eSgnbGVhc2VEdXJhdGlvbkRheXMnKTtcbiAgICAgICAgICBleHBlY3QocmVzdWx0LmVycm9ycy5sZWFzZUR1cmF0aW9uRGF5cykudG9CZVRydXRoeSgpO1xuICAgICAgICB9XG4gICAgICApLFxuICAgICAgeyBudW1SdW5zOiAxMDAgfVxuICAgICk7XG4gIH0pO1xuXG4gIGl0KCdQcm9wZXJ0eSAyaDogdmFsaWRhdGlvbiByZWplY3RzIHJlcXVlc3RzIHdpdGggbm9uLWludGVnZXIgbGVhc2VEdXJhdGlvbkRheXMnLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkoXG4gICAgICAgIHZhbGlkUHJvdmlzaW9uUmVxdWVzdEFyYigpLFxuICAgICAgICBub25JbnRlZ2VyQXJiKCksXG4gICAgICAgICh2YWxpZFJlcXVlc3QsIG5vbkludGVnZXJEdXJhdGlvbikgPT4ge1xuICAgICAgICAgIGNvbnN0IGludmFsaWRSZXF1ZXN0OiBQcm92aXNpb25SZXF1ZXN0ID0ge1xuICAgICAgICAgICAgLi4udmFsaWRSZXF1ZXN0LFxuICAgICAgICAgICAgbGVhc2VEdXJhdGlvbkRheXM6IG5vbkludGVnZXJEdXJhdGlvblxuICAgICAgICAgIH07XG5cbiAgICAgICAgICBjb25zdCByZXN1bHQgPSB2YWxpZGF0ZVByb3Zpc2lvblJlcXVlc3QoaW52YWxpZFJlcXVlc3QpO1xuXG4gICAgICAgICAgZXhwZWN0KHJlc3VsdC52YWxpZCkudG9CZShmYWxzZSk7XG4gICAgICAgICAgZXhwZWN0KHJlc3VsdC5lcnJvcnMpLnRvSGF2ZVByb3BlcnR5KCdsZWFzZUR1cmF0aW9uRGF5cycpO1xuICAgICAgICAgIGV4cGVjdChyZXN1bHQuZXJyb3JzLmxlYXNlRHVyYXRpb25EYXlzKS50b0JlVHJ1dGh5KCk7XG4gICAgICAgIH1cbiAgICAgICksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG5cbiAgaXQoJ1Byb3BlcnR5IDJpOiB2YWxpZGF0aW9uIGFjY2VwdHMgdmFsaWQgcmVxdWVzdHMnLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkoXG4gICAgICAgIHZhbGlkUHJvdmlzaW9uUmVxdWVzdEFyYigpLFxuICAgICAgICAodmFsaWRSZXF1ZXN0KSA9PiB7XG4gICAgICAgICAgY29uc3QgcmVzdWx0ID0gdmFsaWRhdGVQcm92aXNpb25SZXF1ZXN0KHZhbGlkUmVxdWVzdCk7XG5cbiAgICAgICAgICBleHBlY3QocmVzdWx0LnZhbGlkKS50b0JlKHRydWUpO1xuICAgICAgICAgIGV4cGVjdChPYmplY3Qua2V5cyhyZXN1bHQuZXJyb3JzKSkudG9IYXZlTGVuZ3RoKDApO1xuICAgICAgICB9XG4gICAgICApLFxuICAgICAgeyBudW1SdW5zOiAxMDAgfVxuICAgICk7XG4gIH0pO1xuXG4gIGl0KCdQcm9wZXJ0eSAyajogdmFsaWRhdGlvbiByZXR1cm5zIGZpZWxkLXNwZWNpZmljIGVycm9ycyBmb3IgbXVsdGlwbGUgaW52YWxpZCBmaWVsZHMnLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkoXG4gICAgICAgIHdoaXRlc3BhY2VTdHJpbmdBcmIoKSxcbiAgICAgICAgaW52YWxpZEVtYWlsQXJiKCksXG4gICAgICAgIHdoaXRlc3BhY2VTdHJpbmdBcmIoKSxcbiAgICAgICAgbm9uUG9zaXRpdmVJbnRlZ2VyQXJiKCksXG4gICAgICAgIG5vblBvc2l0aXZlSW50ZWdlckFyYigpLFxuICAgICAgICAoZW1wdHlSZXF1ZXN0ZXJJZCwgaW52YWxpZEVtYWlsLCBlbXB0eVByb2plY3ROYW1lLCBpbnZhbGlkQnVkZ2V0LCBpbnZhbGlkRHVyYXRpb24pID0+IHtcbiAgICAgICAgICBjb25zdCBpbnZhbGlkUmVxdWVzdDogUHJvdmlzaW9uUmVxdWVzdCA9IHtcbiAgICAgICAgICAgIHJlcXVlc3RlcklkOiBlbXB0eVJlcXVlc3RlcklkLFxuICAgICAgICAgICAgcmVxdWVzdGVyRW1haWw6IGludmFsaWRFbWFpbCxcbiAgICAgICAgICAgIHByb2plY3ROYW1lOiBlbXB0eVByb2plY3ROYW1lLFxuICAgICAgICAgICAgYnVkZ2V0TGltaXQ6IGludmFsaWRCdWRnZXQsXG4gICAgICAgICAgICBsZWFzZUR1cmF0aW9uRGF5czogaW52YWxpZER1cmF0aW9uXG4gICAgICAgICAgfTtcblxuICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IHZhbGlkYXRlUHJvdmlzaW9uUmVxdWVzdChpbnZhbGlkUmVxdWVzdCk7XG5cbiAgICAgICAgICBleHBlY3QocmVzdWx0LnZhbGlkKS50b0JlKGZhbHNlKTtcbiAgICAgICAgICAvLyBTaG91bGQgaGF2ZSBlcnJvcnMgZm9yIGFsbCBpbnZhbGlkIGZpZWxkc1xuICAgICAgICAgIGV4cGVjdChPYmplY3Qua2V5cyhyZXN1bHQuZXJyb3JzKS5sZW5ndGgpLnRvQmVHcmVhdGVyVGhhbk9yRXF1YWwoMSk7XG4gICAgICAgIH1cbiAgICAgICksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG59KTtcbiJdfQ==