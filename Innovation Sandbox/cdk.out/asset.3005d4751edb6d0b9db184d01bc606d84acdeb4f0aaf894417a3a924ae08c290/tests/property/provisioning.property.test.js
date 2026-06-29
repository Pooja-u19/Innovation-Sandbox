"use strict";
/**
 * Property-based tests for Sandbox Provisioning
 *
 * **Feature: innovation-sandbox, Property 1: Valid provisioning produces complete sandbox record**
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
const types_1 = require("../../src/types");
const provisioning_1 = require("../../src/provisioning");
/**
 * UUID v4 regex pattern for validation
 */
const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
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
 * Generator for a fixed current time for deterministic testing
 */
const currentTimeArb = () => {
    return fc.date({
        min: new Date('2020-01-01'),
        max: new Date('2030-12-31')
    });
};
(0, vitest_1.describe)('Provisioning Property Tests', () => {
    /**
     * **Feature: innovation-sandbox, Property 1: Valid provisioning produces complete sandbox record**
     *
     * *For any* valid provision request (with valid requester ID, email, project name, positive budget limit,
     * and positive lease duration), the provisioning function SHALL produce a sandbox configuration containing:
     * a valid UUID sandboxId, the requester as owner, the specified budget limit, a lease expiration date
     * equal to current time plus lease duration, PENDING or ACTIVE status, and non-empty guardrail policy IDs.
     *
     * **Validates: Requirements 1.1, 1.2, 1.3, 1.5**
     */
    (0, vitest_1.it)('Property 1a: provisioning produces a valid UUID sandboxId', () => {
        fc.assert(fc.property(validProvisionRequestArb(), currentTimeArb(), (request, currentTime) => {
            const result = (0, provisioning_1.provisionSandbox)(request, currentTime);
            (0, vitest_1.expect)(result.success).toBe(true);
            if (result.success) {
                (0, vitest_1.expect)(result.result.sandboxId).toMatch(UUID_V4_REGEX);
                (0, vitest_1.expect)(result.result.configuration.sandboxId).toMatch(UUID_V4_REGEX);
                (0, vitest_1.expect)(result.result.sandboxId).toBe(result.result.configuration.sandboxId);
            }
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 1b: provisioning sets requester as owner', () => {
        fc.assert(fc.property(validProvisionRequestArb(), currentTimeArb(), (request, currentTime) => {
            const result = (0, provisioning_1.provisionSandbox)(request, currentTime);
            (0, vitest_1.expect)(result.success).toBe(true);
            if (result.success) {
                (0, vitest_1.expect)(result.result.configuration.ownerId).toBe(request.requesterId);
                (0, vitest_1.expect)(result.result.configuration.ownerEmail).toBe(request.requesterEmail);
            }
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 1c: provisioning sets correct budget limit', () => {
        fc.assert(fc.property(validProvisionRequestArb(), currentTimeArb(), (request, currentTime) => {
            const result = (0, provisioning_1.provisionSandbox)(request, currentTime);
            (0, vitest_1.expect)(result.success).toBe(true);
            if (result.success) {
                (0, vitest_1.expect)(result.result.configuration.budgetLimit).toBe(request.budgetLimit);
                (0, vitest_1.expect)(result.result.configuration.currentSpend).toBe(0);
            }
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 1d: provisioning calculates correct lease expiration date', () => {
        fc.assert(fc.property(validProvisionRequestArb(), currentTimeArb(), (request, currentTime) => {
            const result = (0, provisioning_1.provisionSandbox)(request, currentTime);
            (0, vitest_1.expect)(result.success).toBe(true);
            if (result.success) {
                const expectedExpiration = new Date(currentTime);
                expectedExpiration.setDate(expectedExpiration.getDate() + request.leaseDurationDays);
                (0, vitest_1.expect)(result.result.configuration.leaseExpirationDate.getTime())
                    .toBe(expectedExpiration.getTime());
            }
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 1e: provisioning sets initial status to PENDING', () => {
        fc.assert(fc.property(validProvisionRequestArb(), currentTimeArb(), (request, currentTime) => {
            const result = (0, provisioning_1.provisionSandbox)(request, currentTime);
            (0, vitest_1.expect)(result.success).toBe(true);
            if (result.success) {
                (0, vitest_1.expect)(result.result.status).toBe(types_1.SandboxStatus.PENDING);
                (0, vitest_1.expect)(result.result.configuration.status).toBe(types_1.SandboxStatus.PENDING);
            }
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 1f: provisioning assigns non-empty guardrail policy IDs', () => {
        fc.assert(fc.property(validProvisionRequestArb(), currentTimeArb(), (request, currentTime) => {
            const result = (0, provisioning_1.provisionSandbox)(request, currentTime);
            (0, vitest_1.expect)(result.success).toBe(true);
            if (result.success) {
                (0, vitest_1.expect)(result.result.configuration.guardrailPolicyIds).toBeInstanceOf(Array);
                (0, vitest_1.expect)(result.result.configuration.guardrailPolicyIds.length).toBeGreaterThan(0);
                // Verify all policy IDs are non-empty strings
                result.result.configuration.guardrailPolicyIds.forEach(policyId => {
                    (0, vitest_1.expect)(typeof policyId).toBe('string');
                    (0, vitest_1.expect)(policyId.length).toBeGreaterThan(0);
                });
                // Verify default guardrails are applied
                const defaultPolicies = (0, provisioning_1.getDefaultGuardrailPolicyIds)();
                (0, vitest_1.expect)(result.result.configuration.guardrailPolicyIds).toEqual(defaultPolicies);
            }
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 1g: provisioning sets correct project name', () => {
        fc.assert(fc.property(validProvisionRequestArb(), currentTimeArb(), (request, currentTime) => {
            const result = (0, provisioning_1.provisionSandbox)(request, currentTime);
            (0, vitest_1.expect)(result.success).toBe(true);
            if (result.success) {
                (0, vitest_1.expect)(result.result.configuration.projectName).toBe(request.projectName);
            }
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 1h: provisioning generates valid 12-digit account ID', () => {
        fc.assert(fc.property(validProvisionRequestArb(), currentTimeArb(), (request, currentTime) => {
            const result = (0, provisioning_1.provisionSandbox)(request, currentTime);
            (0, vitest_1.expect)(result.success).toBe(true);
            if (result.success) {
                (0, vitest_1.expect)(result.result.accountId).toMatch(/^[0-9]{12}$/);
                (0, vitest_1.expect)(result.result.configuration.accountId).toMatch(/^[0-9]{12}$/);
                (0, vitest_1.expect)(result.result.accountId).toBe(result.result.configuration.accountId);
            }
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 1i: provisioning initializes extension count to zero', () => {
        fc.assert(fc.property(validProvisionRequestArb(), currentTimeArb(), (request, currentTime) => {
            const result = (0, provisioning_1.provisionSandbox)(request, currentTime);
            (0, vitest_1.expect)(result.success).toBe(true);
            if (result.success) {
                (0, vitest_1.expect)(result.result.configuration.extensionCount).toBe(0);
            }
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 1j: provisioning sets createdAt and updatedAt to current time', () => {
        fc.assert(fc.property(validProvisionRequestArb(), currentTimeArb(), (request, currentTime) => {
            const result = (0, provisioning_1.provisionSandbox)(request, currentTime);
            (0, vitest_1.expect)(result.success).toBe(true);
            if (result.success) {
                (0, vitest_1.expect)(result.result.configuration.createdAt.getTime()).toBe(currentTime.getTime());
                (0, vitest_1.expect)(result.result.configuration.updatedAt.getTime()).toBe(currentTime.getTime());
            }
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 1k: provisioning generates access URL with account ID', () => {
        fc.assert(fc.property(validProvisionRequestArb(), currentTimeArb(), (request, currentTime) => {
            const result = (0, provisioning_1.provisionSandbox)(request, currentTime);
            (0, vitest_1.expect)(result.success).toBe(true);
            if (result.success) {
                (0, vitest_1.expect)(result.result.accessUrl).toContain(result.result.accountId);
                (0, vitest_1.expect)(result.result.accessUrl).toContain('signin.aws.amazon.com');
            }
        }), { numRuns: 100 });
    });
    (0, vitest_1.it)('Property 1l: provisioning returns complete ProvisionResult', () => {
        fc.assert(fc.property(validProvisionRequestArb(), currentTimeArb(), (request, currentTime) => {
            const result = (0, provisioning_1.provisionSandbox)(request, currentTime);
            (0, vitest_1.expect)(result.success).toBe(true);
            if (result.success) {
                // Verify all required fields in ProvisionResult
                (0, vitest_1.expect)(result.result).toHaveProperty('sandboxId');
                (0, vitest_1.expect)(result.result).toHaveProperty('accountId');
                (0, vitest_1.expect)(result.result).toHaveProperty('status');
                (0, vitest_1.expect)(result.result).toHaveProperty('accessUrl');
                (0, vitest_1.expect)(result.result).toHaveProperty('configuration');
                // Verify all required fields in SandboxConfiguration
                const config = result.result.configuration;
                (0, vitest_1.expect)(config).toHaveProperty('sandboxId');
                (0, vitest_1.expect)(config).toHaveProperty('accountId');
                (0, vitest_1.expect)(config).toHaveProperty('ownerId');
                (0, vitest_1.expect)(config).toHaveProperty('ownerEmail');
                (0, vitest_1.expect)(config).toHaveProperty('projectName');
                (0, vitest_1.expect)(config).toHaveProperty('budgetLimit');
                (0, vitest_1.expect)(config).toHaveProperty('currentSpend');
                (0, vitest_1.expect)(config).toHaveProperty('leaseExpirationDate');
                (0, vitest_1.expect)(config).toHaveProperty('status');
                (0, vitest_1.expect)(config).toHaveProperty('guardrailPolicyIds');
                (0, vitest_1.expect)(config).toHaveProperty('extensionCount');
                (0, vitest_1.expect)(config).toHaveProperty('createdAt');
                (0, vitest_1.expect)(config).toHaveProperty('updatedAt');
            }
        }), { numRuns: 100 });
    });
});
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicHJvdmlzaW9uaW5nLnByb3BlcnR5LnRlc3QuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi90ZXN0cy9wcm9wZXJ0eS9wcm92aXNpb25pbmcucHJvcGVydHkudGVzdC50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUE7Ozs7R0FJRzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFFSCxtQ0FBOEM7QUFDOUMsK0NBQWlDO0FBQ2pDLDJDQUFrRTtBQUNsRSx5REFBd0Y7QUFFeEY7O0dBRUc7QUFDSCxNQUFNLGFBQWEsR0FBRyx3RUFBd0UsQ0FBQztBQUUvRjs7R0FFRztBQUNILE1BQU0sd0JBQXdCLEdBQUcsR0FBbUMsRUFBRTtJQUNwRSxPQUFPLEVBQUUsQ0FBQyxNQUFNLENBQUM7UUFDZixXQUFXLEVBQUUsRUFBRSxDQUFDLE1BQU0sQ0FBQyxFQUFFLFNBQVMsRUFBRSxDQUFDLEVBQUUsU0FBUyxFQUFFLEVBQUUsRUFBRSxDQUFDLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUMsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDLE1BQU0sR0FBRyxDQUFDLENBQUM7UUFDeEYsY0FBYyxFQUFFLEVBQUUsQ0FBQyxZQUFZLEVBQUU7UUFDakMsV0FBVyxFQUFFLEVBQUUsQ0FBQyxNQUFNLENBQUMsRUFBRSxTQUFTLEVBQUUsQ0FBQyxFQUFFLFNBQVMsRUFBRSxHQUFHLEVBQUUsQ0FBQyxDQUFDLE1BQU0sQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDLENBQUMsQ0FBQyxJQUFJLEVBQUUsQ0FBQyxNQUFNLEdBQUcsQ0FBQyxDQUFDO1FBQ3pGLFdBQVcsRUFBRSxFQUFFLENBQUMsT0FBTyxDQUFDLEVBQUUsR0FBRyxFQUFFLENBQUMsRUFBRSxHQUFHLEVBQUUsT0FBTyxFQUFFLENBQUM7UUFDakQsaUJBQWlCLEVBQUUsRUFBRSxDQUFDLE9BQU8sQ0FBQyxFQUFFLEdBQUcsRUFBRSxDQUFDLEVBQUUsR0FBRyxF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QWMsQ0FBQyxXQUFXLENBQUMsQ0FBQztZQUM3QyxDQUFDO1FBQ0gsQ0FBQyxDQUNGLEVBQ0QsRUFBRSxPQUFPLEVBQUUsR0FBRyxFQUFFLENBQ2pCLENBQUM7SUFDSixDQUFDLENBQUMsQ0FBQztBQUNMLENBQUMsQ0FBQyxDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBQcm9wZXJ0eS1iYXNlZCB0ZXN0cyBmb3IgU2FuZGJveCBQcm92aXNpb25pbmdcbiAqIFxuICogKipGZWF0dXJlOiBpbm5vdmF0aW9uLXNhbmRib3gsIFByb3BlcnR5IDE6IFZhbGlkIHByb3Zpc2lvbmluZyBwcm9kdWNlcyBjb21wbGV0ZSBzYW5kYm94IHJlY29yZCoqXG4gKi9cblxuaW1wb3J0IHsgZGVzY3JpYmUsIGl0LCBleHBlY3QgfSBmcm9tICd2aXRlc3QnO1xuaW1wb3J0ICogYXMgZmMgZnJvbSAnZmFzdC1jaGVjayc7XG5pbXBvcnQgeyBQcm92aXNpb25SZXF1ZXN0LCBTYW5kYm94U3RhdHVzIH0gZnJvbSAnLi4vLi4vc3JjL3R5cGVzJztcbmltcG9ydCB7IHByb3Zpc2lvblNhbmRib3gsIGdldERlZmF1bHRHdWFyZHJhaWxQb2xpY3lJZHMgfSBmcm9tICcuLi8uLi9zcmMvcHJvdmlzaW9uaW5nJztcblxuLyoqXG4gKiBVVUlEIHY0IHJlZ2V4IHBhdHRlcm4gZm9yIHZhbGlkYXRpb25cbiAqL1xuY29uc3QgVVVJRF9WNF9SRUdFWCA9IC9eWzAtOWEtZl17OH0tWzAtOWEtZl17NH0tNFswLTlhLWZdezN9LVs4OWFiXVswLTlhLWZdezN9LVswLTlhLWZdezEyfSQvaTtcblxuLyoqXG4gKiBHZW5lcmF0b3IgZm9yIHZhbGlkIFByb3Zpc2lvblJlcXVlc3Qgb2JqZWN0c1xuICovXG5jb25zdCB2YWxpZFByb3Zpc2lvblJlcXVlc3RBcmIgPSAoKTogZmMuQXJiaXRyYXJ5PFByb3Zpc2lvblJlcXVlc3Q+ID0+IHtcbiAgcmV0dXJuIGZjLnJlY29yZCh7XG4gICAgcmVxdWVzdGVySWQ6IGZjLnN0cmluZyh7IG1pbkxlbmd0aDogMSwgbWF4TGVuZ3RoOiA1MCB9KS5maWx0ZXIocyA9PiBzLnRyaW0oKS5sZW5ndGggPiAwKSxcbiAgICByZXF1ZXN0ZXJFbWFpbDogZmMuZW1haWxBZGRyZXNzKCksXG4gICAgcHJvamVjdE5hbWU6IGZjLnN0cmluZyh7IG1pbkxlbmd0aDogMSwgbWF4TGVuZ3RoOiAxMDAgfSkuZmlsdGVyKHMgPT4gcy50cmltKCkubGVuZ3RoID4gMCksXG4gICAgYnVkZ2V0TGltaXQ6IGZjLmludGVnZXIoeyBtaW46IDEsIG1heDogMTAwMDAwMCB9KSxcbiAgICBsZWFzZUR1cmF0aW9uRGF5czogZmMuaW50ZWdlcih7IG1pbjogMSwgbWF4OiAzNjUgfSlcbiAgfSk7XG59O1xuXG4vKipcbiAqIEdlbmVyYXRvciBmb3IgYSBmaXhlZCBjdXJyZW50IHRpbWUgZm9yIGRldGVybWluaXN0aWMgdGVzdGluZ1xuICovXG5jb25zdCBjdXJyZW50VGltZUFyYiA9ICgpOiBmYy5BcmJpdHJhcnk8RGF0ZT4gPT4ge1xuICByZXR1cm4gZmMuZGF0ZSh7XG4gICAgbWluOiBuZXcgRGF0ZSgnMjAyMC0wMS0wMScpLFxuICAgIG1heDogbmV3IERhdGUoJzIwMzAtMTItMzEnKVxuICB9KTtcbn07XG5cbmRlc2NyaWJlKCdQcm92aXNpb25pbmcgUHJvcGVydHkgVGVzdHMnLCAoKSA9PiB7XG4gIC8qKlxuICAgKiAqKkZlYXR1cmU6IGlubm92YXRpb24tc2FuZGJveCwgUHJvcGVydHkgMTogVmFsaWQgcHJvdmlzaW9uaW5nIHByb2R1Y2VzIGNvbXBsZXRlIHNhbmRib3ggcmVjb3JkKipcbiAgICogXG4gICAqICpGb3IgYW55KiB2YWxpZCBwcm92aXNpb24gcmVxdWVzdCAod2l0aCB2YWxpZCByZXF1ZXN0ZXIgSUQsIGVtYWlsLCBwcm9qZWN0IG5hbWUsIHBvc2l0aXZlIGJ1ZGdldCBsaW1pdCxcbiAgICogYW5kIHBvc2l0aXZlIGxlYXNlIGR1cmF0aW9uKSwgdGhlIHByb3Zpc2lvbmluZyBmdW5jdGlvbiBTSEFMTCBwcm9kdWNlIGEgc2FuZGJveCBjb25maWd1cmF0aW9uIGNvbnRhaW5pbmc6XG4gICAqIGEgdmFsaWQgVVVJRCBzYW5kYm94SWQsIHRoZSByZXF1ZXN0ZXIgYXMgb3duZXIsIHRoZSBzcGVjaWZpZWQgYnVkZ2V0IGxpbWl0LCBhIGxlYXNlIGV4cGlyYXRpb24gZGF0ZVxuICAgKiBlcXVhbCB0byBjdXJyZW50IHRpbWUgcGx1cyBsZWFzZSBkdXJhdGlvbiwgUEVORElORyBvciBBQ1RJVkUgc3RhdHVzLCBhbmQgbm9uLWVtcHR5IGd1YXJkcmFpbCBwb2xpY3kgSURzLlxuICAgKiBcbiAgICogKipWYWxpZGF0ZXM6IFJlcXVpcmVtZW50cyAxLjEsIDEuMiwgMS4zLCAxLjUqKlxuICAgKi9cblxuICBpdCgnUHJvcGVydHkgMWE6IHByb3Zpc2lvbmluZyBwcm9kdWNlcyBhIHZhbGlkIFVVSUQgc2FuZGJveElkJywgKCkgPT4ge1xuICAgIGZjLmFzc2VydChcbiAgICAgIGZjLnByb3BlcnR5KFxuICAgICAgICB2YWxpZFByb3Zpc2lvblJlcXVlc3RBcmIoKSxcbiAgICAgICAgY3VycmVudFRpbWVBcmIoKSxcbiAgICAgICAgKHJlcXVlc3QsIGN1cnJlbnRUaW1lKSA9PiB7XG4gICAgICAgICAgY29uc3QgcmVzdWx0ID0gcHJvdmlzaW9uU2FuZGJveChyZXF1ZXN0LCBjdXJyZW50VGltZSk7XG5cbiAgICAgICAgICBleHBlY3QocmVzdWx0LnN1Y2Nlc3MpLnRvQmUodHJ1ZSk7XG4gICAgICAgICAgaWYgKHJlc3VsdC5zdWNjZXNzKSB7XG4gICAgICAgICAgICBleHBlY3QocmVzdWx0LnJlc3VsdC5zYW5kYm94SWQpLnRvTWF0Y2goVVVJRF9WNF9SRUdFWCk7XG4gICAgICAgICAgICBleHBlY3QocmVzdWx0LnJlc3VsdC5jb25maWd1cmF0aW9uLnNhbmRib3hJZCkudG9NYXRjaChVVUlEX1Y0X1JFR0VYKTtcbiAgICAgICAgICAgIGV4cGVjdChyZXN1bHQucmVzdWx0LnNhbmRib3hJZCkudG9CZShyZXN1bHQucmVzdWx0LmNvbmZpZ3VyYXRpb24uc2FuZGJveElkKTtcbiAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgICksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG5cbiAgaXQoJ1Byb3BlcnR5IDFiOiBwcm92aXNpb25pbmcgc2V0cyByZXF1ZXN0ZXIgYXMgb3duZXInLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkoXG4gICAgICAgIHZhbGlkUHJvdmlzaW9uUmVxdWVzdEFyYigpLFxuICAgICAgICBjdXJyZW50VGltZUFyYigpLFxuICAgICAgICAocmVxdWVzdCwgY3VycmVudFRpbWUpID0+IHtcbiAgICAgICAgICBjb25zdCByZXN1bHQgPSBwcm92aXNpb25TYW5kYm94KHJlcXVlc3QsIGN1cnJlbnRUaW1lKTtcblxuICAgICAgICAgIGV4cGVjdChyZXN1bHQuc3VjY2VzcykudG9CZSh0cnVlKTtcbiAgICAgICAgICBpZiAocmVzdWx0LnN1Y2Nlc3MpIHtcbiAgICAgICAgICAgIGV4cGVjdChyZXN1bHQucmVzdWx0LmNvbmZpZ3VyYXRpb24ub3duZXJJZCkudG9CZShyZXF1ZXN0LnJlcXVlc3RlcklkKTtcbiAgICAgICAgICAgIGV4cGVjdChyZXN1bHQucmVzdWx0LmNvbmZpZ3VyYXRpb24ub3duZXJFbWFpbCkudG9CZShyZXF1ZXN0LnJlcXVlc3RlckVtYWlsKTtcbiAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgICksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG5cbiAgaXQoJ1Byb3BlcnR5IDFjOiBwcm92aXNpb25pbmcgc2V0cyBjb3JyZWN0IGJ1ZGdldCBsaW1pdCcsICgpID0+IHtcbiAgICBmYy5hc3NlcnQoXG4gICAgICBmYy5wcm9wZXJ0eShcbiAgICAgICAgdmFsaWRQcm92aXNpb25SZXF1ZXN0QXJiKCksXG4gICAgICAgIGN1cnJlbnRUaW1lQXJiKCksXG4gICAgICAgIChyZXF1ZXN0LCBjdXJyZW50VGltZSkgPT4ge1xuICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IHByb3Zpc2lvblNhbmRib3gocmVxdWVzdCwgY3VycmVudFRpbWUpO1xuXG4gICAgICAgICAgZXhwZWN0KHJlc3VsdC5zdWNjZXNzKS50b0JlKHRydWUpO1xuICAgICAgICAgIGlmIChyZXN1bHQuc3VjY2Vzcykge1xuICAgICAgICAgICAgZXhwZWN0KHJlc3VsdC5yZXN1bHQuY29uZmlndXJhdGlvbi5idWRnZXRMaW1pdCkudG9CZShyZXF1ZXN0LmJ1ZGdldExpbWl0KTtcbiAgICAgICAgICAgIGV4cGVjdChyZXN1bHQucmVzdWx0LmNvbmZpZ3VyYXRpb24uY3VycmVudFNwZW5kKS50b0JlKDApO1xuICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgKSxcbiAgICAgIHsgbnVtUnVuczogMTAwIH1cbiAgICApO1xuICB9KTtcblxuICBpdCgnUHJvcGVydHkgMWQ6IHByb3Zpc2lvbmluZyBjYWxjdWxhdGVzIGNvcnJlY3QgbGVhc2UgZXhwaXJhdGlvbiBkYXRlJywgKCkgPT4ge1xuICAgIGZjLmFzc2VydChcbiAgICAgIGZjLnByb3BlcnR5KFxuICAgICAgICB2YWxpZFByb3Zpc2lvblJlcXVlc3RBcmIoKSxcbiAgICAgICAgY3VycmVudFRpbWVBcmIoKSxcbiAgICAgICAgKHJlcXVlc3QsIGN1cnJlbnRUaW1lKSA9PiB7XG4gICAgICAgICAgY29uc3QgcmVzdWx0ID0gcHJvdmlzaW9uU2FuZGJveChyZXF1ZXN0LCBjdXJyZW50VGltZSk7XG5cbiAgICAgICAgICBleHBlY3QocmVzdWx0LnN1Y2Nlc3MpLnRvQmUodHJ1ZSk7XG4gICAgICAgICAgaWYgKHJlc3VsdC5zdWNjZXNzKSB7XG4gICAgICAgICAgICBjb25zdCBleHBlY3RlZEV4cGlyYXRpb24gPSBuZXcgRGF0ZShjdXJyZW50VGltZSk7XG4gICAgICAgICAgICBleHBlY3RlZEV4cGlyYXRpb24uc2V0RGF0ZShleHBlY3RlZEV4cGlyYXRpb24uZ2V0RGF0ZSgpICsgcmVxdWVzdC5sZWFzZUR1cmF0aW9uRGF5cyk7XG5cbiAgICAgICAgICAgIGV4cGVjdChyZXN1bHQucmVzdWx0LmNvbmZpZ3VyYXRpb24ubGVhc2VFeHBpcmF0aW9uRGF0ZS5nZXRUaW1lKCkpXG4gICAgICAgICAgICAgIC50b0JlKGV4cGVjdGVkRXhwaXJhdGlvbi5nZXRUaW1lKCkpO1xuICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgKSxcbiAgICAgIHsgbnVtUnVuczogMTAwIH1cbiAgICApO1xuICB9KTtcblxuICBpdCgnUHJvcGVydHkgMWU6IHByb3Zpc2lvbmluZyBzZXRzIGluaXRpYWwgc3RhdHVzIHRvIFBFTkRJTkcnLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkoXG4gICAgICAgIHZhbGlkUHJvdmlzaW9uUmVxdWVzdEFyYigpLFxuICAgICAgICBjdXJyZW50VGltZUFyYigpLFxuICAgICAgICAocmVxdWVzdCwgY3VycmVudFRpbWUpID0+IHtcbiAgICAgICAgICBjb25zdCByZXN1bHQgPSBwcm92aXNpb25TYW5kYm94KHJlcXVlc3QsIGN1cnJlbnRUaW1lKTtcblxuICAgICAgICAgIGV4cGVjdChyZXN1bHQuc3VjY2VzcykudG9CZSh0cnVlKTtcbiAgICAgICAgICBpZiAocmVzdWx0LnN1Y2Nlc3MpIHtcbiAgICAgICAgICAgIGV4cGVjdChyZXN1bHQucmVzdWx0LnN0YXR1cykudG9CZShTYW5kYm94U3RhdHVzLlBFTkRJTkcpO1xuICAgICAgICAgICAgZXhwZWN0KHJlc3VsdC5yZXN1bHQuY29uZmlndXJhdGlvbi5zdGF0dXMpLnRvQmUoU2FuZGJveFN0YXR1cy5QRU5ESU5HKTtcbiAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgICksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG5cbiAgaXQoJ1Byb3BlcnR5IDFmOiBwcm92aXNpb25pbmcgYXNzaWducyBub24tZW1wdHkgZ3VhcmRyYWlsIHBvbGljeSBJRHMnLCAoKSA9PiB7XG4gICAgZmMuYXNzZXJ0KFxuICAgICAgZmMucHJvcGVydHkoXG4gICAgICAgIHZhbGlkUHJvdmlzaW9uUmVxdWVzdEFyYigpLFxuICAgICAgICBjdXJyZW50VGltZUFyYigpLFxuICAgICAgICAocmVxdWVzdCwgY3VycmVudFRpbWUpID0+IHtcbiAgICAgICAgICBjb25zdCByZXN1bHQgPSBwcm92aXNpb25TYW5kYm94KHJlcXVlc3QsIGN1cnJlbnRUaW1lKTtcblxuICAgICAgICAgIGV4cGVjdChyZXN1bHQuc3VjY2VzcykudG9CZSh0cnVlKTtcbiAgICAgICAgICBpZiAocmVzdWx0LnN1Y2Nlc3MpIHtcbiAgICAgICAgICAgIGV4cGVjdChyZXN1bHQucmVzdWx0LmNvbmZpZ3VyYXRpb24uZ3VhcmRyYWlsUG9saWN5SWRzKS50b0JlSW5zdGFuY2VPZihBcnJheSk7XG4gICAgICAgICAgICBleHBlY3QocmVzdWx0LnJlc3VsdC5jb25maWd1cmF0aW9uLmd1YXJkcmFpbFBvbGljeUlkcy5sZW5ndGgpLnRvQmVHcmVhdGVyVGhhbigwKTtcbiAgICAgICAgICAgIFxuICAgICAgICAgICAgLy8gVmVyaWZ5IGFsbCBwb2xpY3kgSURzIGFyZSBub24tZW1wdHkgc3RyaW5nc1xuICAgICAgICAgICAgcmVzdWx0LnJlc3VsdC5jb25maWd1cmF0aW9uLmd1YXJkcmFpbFBvbGljeUlkcy5mb3JFYWNoKHBvbGljeUlkID0+IHtcbiAgICAgICAgICAgICAgZXhwZWN0KHR5cGVvZiBwb2xpY3lJZCkudG9CZSgnc3RyaW5nJyk7XG4gICAgICAgICAgICAgIGV4cGVjdChwb2xpY3lJZC5sZW5ndGgpLnRvQmVHcmVhdGVyVGhhbigwKTtcbiAgICAgICAgICAgIH0pO1xuXG4gICAgICAgICAgICAvLyBWZXJpZnkgZGVmYXVsdCBndWFyZHJhaWxzIGFyZSBhcHBsaWVkXG4gICAgICAgICAgICBjb25zdCBkZWZhdWx0UG9saWNpZXMgPSBnZXREZWZhdWx0R3VhcmRyYWlsUG9saWN5SWRzKCk7XG4gICAgICAgICAgICBleHBlY3QocmVzdWx0LnJlc3VsdC5jb25maWd1cmF0aW9uLmd1YXJkcmFpbFBvbGljeUlkcykudG9FcXVhbChkZWZhdWx0UG9saWNpZXMpO1xuICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgKSxcbiAgICAgIHsgbnVtUnVuczogMTAwIH1cbiAgICApO1xuICB9KTtcblxuICBpdCgnUHJvcGVydHkgMWc6IHByb3Zpc2lvbmluZyBzZXRzIGNvcnJlY3QgcHJvamVjdCBuYW1lJywgKCkgPT4ge1xuICAgIGZjLmFzc2VydChcbiAgICAgIGZjLnByb3BlcnR5KFxuICAgICAgICB2YWxpZFByb3Zpc2lvblJlcXVlc3RBcmIoKSxcbiAgICAgICAgY3VycmVudFRpbWVBcmIoKSxcbiAgICAgICAgKHJlcXVlc3QsIGN1cnJlbnRUaW1lKSA9PiB7XG4gICAgICAgICAgY29uc3QgcmVzdWx0ID0gcHJvdmlzaW9uU2FuZGJveChyZXF1ZXN0LCBjdXJyZW50VGltZSk7XG5cbiAgICAgICAgICBleHBlY3QocmVzdWx0LnN1Y2Nlc3MpLnRvQmUodHJ1ZSk7XG4gICAgICAgICAgaWYgKHJlc3VsdC5zdWNjZXNzKSB7XG4gICAgICAgICAgICBleHBlY3QocmVzdWx0LnJlc3VsdC5jb25maWd1cmF0aW9uLnByb2plY3ROYW1lKS50b0JlKHJlcXVlc3QucHJvamVjdE5hbWUpO1xuICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgKSxcbiAgICAgIHsgbnVtUnVuczogMTAwIH1cbiAgICApO1xuICB9KTtcblxuICBpdCgnUHJvcGVydHkgMWg6IHByb3Zpc2lvbmluZyBnZW5lcmF0ZXMgdmFsaWQgMTItZGlnaXQgYWNjb3VudCBJRCcsICgpID0+IHtcbiAgICBmYy5hc3NlcnQoXG4gICAgICBmYy5wcm9wZXJ0eShcbiAgICAgICAgdmFsaWRQcm92aXNpb25SZXF1ZXN0QXJiKCksXG4gICAgICAgIGN1cnJlbnRUaW1lQXJiKCksXG4gICAgICAgIChyZXF1ZXN0LCBjdXJyZW50VGltZSkgPT4ge1xuICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IHByb3Zpc2lvblNhbmRib3gocmVxdWVzdCwgY3VycmVudFRpbWUpO1xuXG4gICAgICAgICAgZXhwZWN0KHJlc3VsdC5zdWNjZXNzKS50b0JlKHRydWUpO1xuICAgICAgICAgIGlmIChyZXN1bHQuc3VjY2Vzcykge1xuICAgICAgICAgICAgZXhwZWN0KHJlc3VsdC5yZXN1bHQuYWNjb3VudElkKS50b01hdGNoKC9eWzAtOV17MTJ9JC8pO1xuICAgICAgICAgICAgZXhwZWN0KHJlc3VsdC5yZXN1bHQuY29uZmlndXJhdGlvbi5hY2NvdW50SWQpLnRvTWF0Y2goL15bMC05XXsxMn0kLyk7XG4gICAgICAgICAgICBleHBlY3QocmVzdWx0LnJlc3VsdC5hY2NvdW50SWQpLnRvQmUocmVzdWx0LnJlc3VsdC5jb25maWd1cmF0aW9uLmFjY291bnRJZCk7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICApLFxuICAgICAgeyBudW1SdW5zOiAxMDAgfVxuICAgICk7XG4gIH0pO1xuXG4gIGl0KCdQcm9wZXJ0eSAxaTogcHJvdmlzaW9uaW5nIGluaXRpYWxpemVzIGV4dGVuc2lvbiBjb3VudCB0byB6ZXJvJywgKCkgPT4ge1xuICAgIGZjLmFzc2VydChcbiAgICAgIGZjLnByb3BlcnR5KFxuICAgICAgICB2YWxpZFByb3Zpc2lvblJlcXVlc3RBcmIoKSxcbiAgICAgICAgY3VycmVudFRpbWVBcmIoKSxcbiAgICAgICAgKHJlcXVlc3QsIGN1cnJlbnRUaW1lKSA9PiB7XG4gICAgICAgICAgY29uc3QgcmVzdWx0ID0gcHJvdmlzaW9uU2FuZGJveChyZXF1ZXN0LCBjdXJyZW50VGltZSk7XG5cbiAgICAgICAgICBleHBlY3QocmVzdWx0LnN1Y2Nlc3MpLnRvQmUodHJ1ZSk7XG4gICAgICAgICAgaWYgKHJlc3VsdC5zdWNjZXNzKSB7XG4gICAgICAgICAgICBleHBlY3QocmVzdWx0LnJlc3VsdC5jb25maWd1cmF0aW9uLmV4dGVuc2lvbkNvdW50KS50b0JlKDApO1xuICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgKSxcbiAgICAgIHsgbnVtUnVuczogMTAwIH1cbiAgICApO1xuICB9KTtcblxuICBpdCgnUHJvcGVydHkgMWo6IHByb3Zpc2lvbmluZyBzZXRzIGNyZWF0ZWRBdCBhbmQgdXBkYXRlZEF0IHRvIGN1cnJlbnQgdGltZScsICgpID0+IHtcbiAgICBmYy5hc3NlcnQoXG4gICAgICBmYy5wcm9wZXJ0eShcbiAgICAgICAgdmFsaWRQcm92aXNpb25SZXF1ZXN0QXJiKCksXG4gICAgICAgIGN1cnJlbnRUaW1lQXJiKCksXG4gICAgICAgIChyZXF1ZXN0LCBjdXJyZW50VGltZSkgPT4ge1xuICAgICAgICAgIGNvbnN0IHJlc3VsdCA9IHByb3Zpc2lvblNhbmRib3gocmVxdWVzdCwgY3VycmVudFRpbWUpO1xuXG4gICAgICAgICAgZXhwZWN0KHJlc3VsdC5zdWNjZXNzKS50b0JlKHRydWUpO1xuICAgICAgICAgIGlmIChyZXN1bHQuc3VjY2Vzcykge1xuICAgICAgICAgICAgZXhwZWN0KHJlc3VsdC5yZXN1bHQuY29uZmlndXJhdGlvbi5jcmVhdGVkQXQuZ2V0VGltZSgpKS50b0JlKGN1cnJlbnRUaW1lLmdldFRpbWUoKSk7XG4gICAgICAgICAgICBleHBlY3QocmVzdWx0LnJlc3VsdC5jb25maWd1cmF0aW9uLnVwZGF0ZWRBdC5nZXRUaW1lKCkpLnRvQmUoY3VycmVudFRpbWUuZ2V0VGltZSgpKTtcbiAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgICksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG5cbiAgaXQoJ1Byb3BlcnR5IDFrOiBwcm92aXNpb25pbmcgZ2VuZXJhdGVzIGFjY2VzcyBVUkwgd2l0aCBhY2NvdW50IElEJywgKCkgPT4ge1xuICAgIGZjLmFzc2VydChcbiAgICAgIGZjLnByb3BlcnR5KFxuICAgICAgICB2YWxpZFByb3Zpc2lvblJlcXVlc3RBcmIoKSxcbiAgICAgICAgY3VycmVudFRpbWVBcmIoKSxcbiAgICAgICAgKHJlcXVlc3QsIGN1cnJlbnRUaW1lKSA9PiB7XG4gICAgICAgICAgY29uc3QgcmVzdWx0ID0gcHJvdmlzaW9uU2FuZGJveChyZXF1ZXN0LCBjdXJyZW50VGltZSk7XG5cbiAgICAgICAgICBleHBlY3QocmVzdWx0LnN1Y2Nlc3MpLnRvQmUodHJ1ZSk7XG4gICAgICAgICAgaWYgKHJlc3VsdC5zdWNjZXNzKSB7XG4gICAgICAgICAgICBleHBlY3QocmVzdWx0LnJlc3VsdC5hY2Nlc3NVcmwpLnRvQ29udGFpbihyZXN1bHQucmVzdWx0LmFjY291bnRJZCk7XG4gICAgICAgICAgICBleHBlY3QocmVzdWx0LnJlc3VsdC5hY2Nlc3NVcmwpLnRvQ29udGFpbignc2lnbmluLmF3cy5hbWF6b24uY29tJyk7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICApLFxuICAgICAgeyBudW1SdW5zOiAxMDAgfVxuICAgICk7XG4gIH0pO1xuXG4gIGl0KCdQcm9wZXJ0eSAxbDogcHJvdmlzaW9uaW5nIHJldHVybnMgY29tcGxldGUgUHJvdmlzaW9uUmVzdWx0JywgKCkgPT4ge1xuICAgIGZjLmFzc2VydChcbiAgICAgIGZjLnByb3BlcnR5KFxuICAgICAgICB2YWxpZFByb3Zpc2lvblJlcXVlc3RBcmIoKSxcbiAgICAgICAgY3VycmVudFRpbWVBcmIoKSxcbiAgICAgICAgKHJlcXVlc3QsIGN1cnJlbnRUaW1lKSA9PiB7XG4gICAgICAgICAgY29uc3QgcmVzdWx0ID0gcHJvdmlzaW9uU2FuZGJveChyZXF1ZXN0LCBjdXJyZW50VGltZSk7XG5cbiAgICAgICAgICBleHBlY3QocmVzdWx0LnN1Y2Nlc3MpLnRvQmUodHJ1ZSk7XG4gICAgICAgICAgaWYgKHJlc3VsdC5zdWNjZXNzKSB7XG4gICAgICAgICAgICAvLyBWZXJpZnkgYWxsIHJlcXVpcmVkIGZpZWxkcyBpbiBQcm92aXNpb25SZXN1bHRcbiAgICAgICAgICAgIGV4cGVjdChyZXN1bHQucmVzdWx0KS50b0hhdmVQcm9wZXJ0eSgnc2FuZGJveElkJyk7XG4gICAgICAgICAgICBleHBlY3QocmVzdWx0LnJlc3VsdCkudG9IYXZlUHJvcGVydHkoJ2FjY291bnRJZCcpO1xuICAgICAgICAgICAgZXhwZWN0KHJlc3VsdC5yZXN1bHQpLnRvSGF2ZVByb3BlcnR5KCdzdGF0dXMnKTtcbiAgICAgICAgICAgIGV4cGVjdChyZXN1bHQucmVzdWx0KS50b0hhdmVQcm9wZXJ0eSgnYWNjZXNzVXJsJyk7XG4gICAgICAgICAgICBleHBlY3QocmVzdWx0LnJlc3VsdCkudG9IYXZlUHJvcGVydHkoJ2NvbmZpZ3VyYXRpb24nKTtcblxuICAgICAgICAgICAgLy8gVmVyaWZ5IGFsbCByZXF1aXJlZCBmaWVsZHMgaW4gU2FuZGJveENvbmZpZ3VyYXRpb25cbiAgICAgICAgICAgIGNvbnN0IGNvbmZpZyA9IHJlc3VsdC5yZXN1bHQuY29uZmlndXJhdGlvbjtcbiAgICAgICAgICAgIGV4cGVjdChjb25maWcpLnRvSGF2ZVByb3BlcnR5KCdzYW5kYm94SWQnKTtcbiAgICAgICAgICAgIGV4cGVjdChjb25maWcpLnRvSGF2ZVByb3BlcnR5KCdhY2NvdW50SWQnKTtcbiAgICAgICAgICAgIGV4cGVjdChjb25maWcpLnRvSGF2ZVByb3BlcnR5KCdvd25lcklkJyk7XG4gICAgICAgICAgICBleHBlY3QoY29uZmlnKS50b0hhdmVQcm9wZXJ0eSgnb3duZXJFbWFpbCcpO1xuICAgICAgICAgICAgZXhwZWN0KGNvbmZpZykudG9IYXZlUHJvcGVydHkoJ3Byb2plY3ROYW1lJyk7XG4gICAgICAgICAgICBleHBlY3QoY29uZmlnKS50b0hhdmVQcm9wZXJ0eSgnYnVkZ2V0TGltaXQnKTtcbiAgICAgICAgICAgIGV4cGVjdChjb25maWcpLnRvSGF2ZVByb3BlcnR5KCdjdXJyZW50U3BlbmQnKTtcbiAgICAgICAgICAgIGV4cGVjdChjb25maWcpLnRvSGF2ZVByb3BlcnR5KCdsZWFzZUV4cGlyYXRpb25EYXRlJyk7XG4gICAgICAgICAgICBleHBlY3QoY29uZmlnKS50b0hhdmVQcm9wZXJ0eSgnc3RhdHVzJyk7XG4gICAgICAgICAgICBleHBlY3QoY29uZmlnKS50b0hhdmVQcm9wZXJ0eSgnZ3VhcmRyYWlsUG9saWN5SWRzJyk7XG4gICAgICAgICAgICBleHBlY3QoY29uZmlnKS50b0hhdmVQcm9wZXJ0eSgnZXh0ZW5zaW9uQ291bnQnKTtcbiAgICAgICAgICAgIGV4cGVjdChjb25maWcpLnRvSGF2ZVByb3BlcnR5KCdjcmVhdGVkQXQnKTtcbiAgICAgICAgICAgIGV4cGVjdChjb25maWcpLnRvSGF2ZVByb3BlcnR5KCd1cGRhdGVkQXQnKTtcbiAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgICksXG4gICAgICB7IG51bVJ1bnM6IDEwMCB9XG4gICAgKTtcbiAgfSk7XG59KTtcbiJdfQ==