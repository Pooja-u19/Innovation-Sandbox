"use strict";
/**
 * Lambda handler for POST /sandboxes/{id}/extend - Lease Extension
 *
 * Requirements: 5.1, 5.2, 5.3, 5.4
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.handler = handler;
const crypto_1 = require("crypto");
const dynamodb_repository_1 = require("../dynamodb-repository");
const lease_1 = require("../lease");
const auth_utils_1 = require("./auth-utils");
// Initialize repository (will be reused across Lambda invocations)
const repository = new dynamodb_repository_1.DynamoDBSandboxRepository();
/**
 * Response helper for successful responses
 */
function successResponse(statusCode, body) {
    return {
        statusCode,
        headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
        },
        body: JSON.stringify(body),
    };
}
/**
 * Response helper for error responses
 */
function errorResponse(statusCode, code, message, requestId, details) {
    const error = {
        error: {
            code,
            message,
            requestId,
            ...(details && { details }),
        },
    };
    return {
        statusCode,
        headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
        },
        body: JSON.stringify(error),
    };
}
/**
 * Parses and validates the request body
 */
function parseRequestBody(body) {
    if (!body)
        return null;
    try {
        const parsed = JSON.parse(body);
        if (typeof parsed.extensionDays !== 'number' || parsed.extensionDays <= 0) {
            return null;
        }
        return {
            extensionDays: parsed.extensionDays,
        };
    }
    catch {
        return null;
    }
}
/**
 * Extracts sandbox ID from path parameters
 */
function extractSandboxId(event) {
    return event.pathParameters?.id;
}
/**
 * Logs extension event for audit purposes
 * Requirements: 5.4
 */
function logExtensionEvent(sandboxId, originalExpiration, newExpiration, extensionDays, requestId) {
    console.log(JSON.stringify({
        event: 'LEASE_EXTENSION',
        sandboxId,
        originalExpiration: originalExpiration.toISOString(),
        newExpiration: newExpiration.toISOString(),
        extensionDays,
        requestId,
        timestamp: new Date().toISOString(),
    }));
}
/**
 * Lambda handler for lease extension
 *
 * Workflow:
 * 1. Extract sandbox ID from path
 * 2. Parse and validate request body
 * 3. Retrieve sandbox from DynamoDB
 * 4. Verify ownership
 * 5. Call extendLease service
 * 6. Update DynamoDB
 * 7. Log extension event
 * 8. Return updated configuration
 */
async function handler(event, context) {
    const requestId = context.awsRequestId || (0, crypto_1.randomUUID)();
    try {
        // Step 1: Extract sandbox ID
        const sandboxId = extractSandboxId(event);
        if (!sandboxId) {
            return errorResponse(400, 'INVALID_REQUEST', 'Sandbox ID is required', requestId);
        }
        // Step 2: Parse request body
        const request = parseRequestBody(event.body);
        if (!request) {
            return errorResponse(400, 'INVALID_REQUEST', 'Request body must contain extensionDays as a positive number', requestId);
        }
        // Step 3: Retrieve sandbox from DynamoDB
        const sandbox = await repository.getSandbox(sandboxId);
        if (!sandbox) {
            return errorResponse(404, 'NOT_FOUND', `Sandbox not found: ${sandboxId}`, requestId);
        }
        // Step 4: Verify ownership using Cognito auth context
        const authContext = (0, auth_utils_1.getAuthContext)(event);
        const currentUser = authContext.email || authContext.userId;
        // User must be authenticated
        if (!authContext.isAuthenticated || !currentUser) {
            return errorResponse(401, 'UNAUTHORIZED', 'Authentication required', requestId);
        }
        // User can only extend their own sandbox (check both ownerId and ownerEmail)
        if (sandbox.ownerId !== currentUser && sandbox.ownerEmail !== currentUser) {
            return errorResponse(403, 'FORBIDDEN', 'You do not have permission to extend this sandbox', requestId);
        }
        // Step 5: Call extendLease service
        const originalExpiration = sandbox.leaseExpirationDate;
        const extensionResult = (0, lease_1.extendLease)(sandbox, request.extensionDays);
        if (!extensionResult.success) {
            return errorResponse(400, 'EXTENSION_REJECTED', extensionResult.error, requestId);
        }
        const updatedConfig = extensionResult.configuration;
        // Step 6: Update DynamoDB
        await repository.updateSandbox(sandboxId, {
            leaseExpirationDate: updatedConfig.leaseExpirationDate,
            extensionCount: updatedConfig.extensionCount,
            updatedAt: updatedConfig.updatedAt,
        });
        // Step 7: Log extension event (Requirements: 5.4)
        logExtensionEvent(sandboxId, originalExpiration, updatedConfig.leaseExpirationDate, request.extensionDays, requestId);
        // Step 8: Return updated configuration
        return successResponse(200, {
            sandboxId: updatedConfig.sandboxId,
            leaseExpirationDate: updatedConfig.leaseExpirationDate.toISOString(),
            extensionCount: updatedConfig.extensionCount,
            message: `Lease extended by ${request.extensionDays} days`,
        });
    }
    catch (error) {
        console.error('Extension handler error:', error);
        return errorResponse(500, 'INTERNAL_ERROR', 'An unexpected error occurred while extending the lease', requestId);
    }
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiZXh0ZW5zaW9uLWhhbmRsZXIuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi9zcmMvaGFuZGxlcnMvZXh0ZW5zaW9uLWhhbmRsZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7O0dBSUc7O0FBNEhILDBCQWlIQztBQTFPRCxtQ0FBb0M7QUFDcEMsZ0VBQW1FO0FBQ25FLG9DQUF1QztBQUV2Qyw2Q0FBOEM7QUFFOUMsbUVBQW1FO0FBQ25FLE1BQU0sVUFBVSxHQUFHLElBQUksK0NBQXlCLEVBQUUsQ0FBQztBQUVuRDs7R0FFRztBQUNILFNBQVMsZUFBZSxDQUFDLFVBQWtCLEVBQUUsSUFBYTtJQUN4RCxPQUFPO1FBQ0wsVUFBVTtRQUNWLE9BQU8sRUFBRTtZQUNQLGNBQWMsRUFBRSxrQkFBa0I7WUFDbEMsNkJBQTZCLEVBQUUsR0FBRztTQUNuQztRQUNELElBQUksRUFBRSxJQUFJLENBQUMsU0FBUyxDQUFDLElBQUksQ0FBQztLQUMzQixDQUFDO0FBQ0osQ0FBQztBQUVEOztHQUVHO0FBQ0gsU0FBUyxhQUFhLENBQ3BCLFVBQWtCLEVBQ2xCLElBQVksRUFDWixPQUFlLEVBQ2YsU0FBaUIsRUFDakIsT0FBZ0M7SUFFaEMsTUFBTSxLQUFLLEdBQWtCO1FBQzNCLEtBQUssRUFBRTtZQUNMLElBQUk7WUFDSixPQUFPO1lBQ1AsU0FBUztZQUNULEdBQUcsQ0FBQyxPQUFPLElBQUksRUFBRSxPQUFPLEVBQUUsQ0FBQztTQUM1QjtLQUNGLENBQUM7SUFDRixPQUFPO1FBQ0wsVUFBVTtRQUNWLE9BQU8sRUFBRTtZQUNQLGNBQWMsRUFBRSxrQkFBa0I7WUFDbEMsNkJBQTZCLEVBQUUsR0FBRztTQUNuQztRQUNELElBQUksRUFBRSxJQUFJLENBQUMsU0FBUyxDQUFDLEtBQUssQ0FBQztLQUM1QixDQUFDO0FBQ0osQ0FBQztBQVNEOztHQUVHO0FBQ0gsU0FBUyxnQkFBZ0IsQ0FBQyxJQUFtQjtJQUMzQyxJQUFJLENBQUMsSUFBSTtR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QUFLLEVBQUUsQ0FBQztRQUNmLE9BQU8sQ0FBQyxLQUFLLENBQUMsMEJBQTBCLEVBQUUsS0FBSyxDQUFDLENBQUM7UUFFakQsT0FBTyxhQUFhLENBQ2xCLEdBQUcsRUFDSCxnQkFBZ0IsRUFDaEIsd0RBQXdELEVBQ3hELFNBQVMsQ0FDVixDQUFDO0lBQ0osQ0FBQztBQUNILENBQUMiLCJzb3VyY2VzQ29udGVudCI6WyIvKipcbiAqIExhbWJkYSBoYW5kbGVyIGZvciBQT1NUIC9zYW5kYm94ZXMve2lkfS9leHRlbmQgLSBMZWFzZSBFeHRlbnNpb25cbiAqIFxuICogUmVxdWlyZW1lbnRzOiA1LjEsIDUuMiwgNS4zLCA1LjRcbiAqL1xuXG5pbXBvcnQgeyBBUElHYXRld2F5UHJveHlFdmVudCwgQVBJR2F0ZXdheVByb3h5UmVzdWx0LCBDb250ZXh0IH0gZnJvbSAnYXdzLWxhbWJkYSc7XG5pbXBvcnQgeyByYW5kb21VVUlEIH0gZnJvbSAnY3J5cHRvJztcbmltcG9ydCB7IER5bmFtb0RCU2FuZGJveFJlcG9zaXRvcnkgfSBmcm9tICcuLi9keW5hbW9kYi1yZXBvc2l0b3J5JztcbmltcG9ydCB7IGV4dGVuZExlYXNlIH0gZnJvbSAnLi4vbGVhc2UnO1xuaW1wb3J0IHsgRXJyb3JSZXNwb25zZSwgU2FuZGJveENvbmZpZ3VyYXRpb24gfSBmcm9tICcuLi90eXBlcyc7XG5pbXBvcnQgeyBnZXRBdXRoQ29udGV4dCB9IGZyb20gJy4vYXV0aC11dGlscyc7XG5cbi8vIEluaXRpYWxpemUgcmVwb3NpdG9yeSAod2lsbCBiZSByZXVzZWQgYWNyb3NzIExhbWJkYSBpbnZvY2F0aW9ucylcbmNvbnN0IHJlcG9zaXRvcnkgPSBuZXcgRHluYW1vREJTYW5kYm94UmVwb3NpdG9yeSgpO1xuXG4vKipcbiAqIFJlc3BvbnNlIGhlbHBlciBmb3Igc3VjY2Vzc2Z1bCByZXNwb25zZXNcbiAqL1xuZnVuY3Rpb24gc3VjY2Vzc1Jlc3BvbnNlKHN0YXR1c0NvZGU6IG51bWJlciwgYm9keTogdW5rbm93bik6IEFQSUdhdGV3YXlQcm94eVJlc3VsdCB7XG4gIHJldHVybiB7XG4gICAgc3RhdHVzQ29kZSxcbiAgICBoZWFkZXJzOiB7XG4gICAgICAnQ29udGVudC1UeXBlJzogJ2FwcGxpY2F0aW9uL2pzb24nLFxuICAgICAgJ0FjY2Vzcy1Db250cm9sLUFsbG93LU9yaWdpbic6ICcqJyxcbiAgICB9LFxuICAgIGJvZHk6IEpTT04uc3RyaW5naWZ5KGJvZHkpLFxuICB9O1xufVxuXG4vKipcbiAqIFJlc3BvbnNlIGhlbHBlciBmb3IgZXJyb3IgcmVzcG9uc2VzXG4gKi9cbmZ1bmN0aW9uIGVycm9yUmVzcG9uc2UoXG4gIHN0YXR1c0NvZGU6IG51bWJlcixcbiAgY29kZTogc3RyaW5nLFxuICBtZXNzYWdlOiBzdHJpbmcsXG4gIHJlcXVlc3RJZDogc3RyaW5nLFxuICBkZXRhaWxzPzogUmVjb3JkPHN0cmluZywgc3RyaW5nPlxuKTogQVBJR2F0ZXdheVByb3h5UmVzdWx0IHtcbiAgY29uc3QgZXJyb3I6IEVycm9yUmVzcG9uc2UgPSB7XG4gICAgZXJyb3I6IHtcbiAgICAgIGNvZGUsXG4gICAgICBtZXNzYWdlLFxuICAgICAgcmVxdWVzdElkLFxuICAgICAgLi4uKGRldGFpbHMgJiYgeyBkZXRhaWxzIH0pLFxuICAgIH0sXG4gIH07XG4gIHJldHVybiB7XG4gICAgc3RhdHVzQ29kZSxcbiAgICBoZWFkZXJzOiB7XG4gICAgICAnQ29udGVudC1UeXBlJzogJ2FwcGxpY2F0aW9uL2pzb24nLFxuICAgICAgJ0FjY2Vzcy1Db250cm9sLUFsbG93LU9yaWdpbic6ICcqJyxcbiAgICB9LFxuICAgIGJvZHk6IEpTT04uc3RyaW5naWZ5KGVycm9yKSxcbiAgfTtcbn1cblxuLyoqXG4gKiBFeHRlbnNpb24gcmVxdWVzdCBib2R5XG4gKi9cbmludGVyZmFjZSBFeHRlbnNpb25SZXF1ZXN0IHtcbiAgZXh0ZW5zaW9uRGF5czogbnVtYmVyO1xufVxuXG4vKipcbiAqIFBhcnNlcyBhbmQgdmFsaWRhdGVzIHRoZSByZXF1ZXN0IGJvZHlcbiAqL1xuZnVuY3Rpb24gcGFyc2VSZXF1ZXN0Qm9keShib2R5OiBzdHJpbmcgfCBudWxsKTogRXh0ZW5zaW9uUmVxdWVzdCB8IG51bGwge1xuICBpZiAoIWJvZHkpIHJldHVybiBudWxsO1xuICBcbiAgdHJ5IHtcbiAgICBjb25zdCBwYXJzZWQgPSBKU09OLnBhcnNlKGJvZHkpO1xuICAgIGlmICh0eXBlb2YgcGFyc2VkLmV4dGVuc2lvbkRheXMgIT09ICdudW1iZXInIHx8IHBhcnNlZC5leHRlbnNpb25EYXlzIDw9IDApIHtcbiAgICAgIHJldHVybiBudWxsO1xuICAgIH1cbiAgICByZXR1cm4ge1xuICAgICAgZXh0ZW5zaW9uRGF5czogcGFyc2VkLmV4dGVuc2lvbkRheXMsXG4gICAgfTtcbiAgfSBjYXRjaCB7XG4gICAgcmV0dXJuIG51bGw7XG4gIH1cbn1cblxuLyoqXG4gKiBFeHRyYWN0cyBzYW5kYm94IElEIGZyb20gcGF0aCBwYXJhbWV0ZXJzXG4gKi9cbmZ1bmN0aW9uIGV4dHJhY3RTYW5kYm94SWQoZXZlbnQ6IEFQSUdhdGV3YXlQcm94eUV2ZW50KTogc3RyaW5nIHwgdW5kZWZpbmVkIHtcbiAgcmV0dXJuIGV2ZW50LnBhdGhQYXJhbWV0ZXJzPy5pZDtcbn1cblxuXG5cbi8qKlxuICogTG9ncyBleHRlbnNpb24gZXZlbnQgZm9yIGF1ZGl0IHB1cnBvc2VzXG4gKiBSZXF1aXJlbWVudHM6IDUuNFxuICovXG5mdW5jdGlvbiBsb2dFeHRlbnNpb25FdmVudChcbiAgc2FuZGJveElkOiBzdHJpbmcsXG4gIG9yaWdpbmFsRXhwaXJhdGlvbjogRGF0ZSxcbiAgbmV3RXhwaXJhdGlvbjogRGF0ZSxcbiAgZXh0ZW5zaW9uRGF5czogbnVtYmVyLFxuICByZXF1ZXN0SWQ6IHN0cmluZ1xuKTogdm9pZCB7XG4gIGNvbnNvbGUubG9nKEpTT04uc3RyaW5naWZ5KHtcbiAgICBldmVudDogJ0xFQVNFX0VYVEVOU0lPTicsXG4gICAgc2FuZGJveElkLFxuICAgIG9yaWdpbmFsRXhwaXJhdGlvbjogb3JpZ2luYWxFeHBpcmF0aW9uLnRvSVNPU3RyaW5nKCksXG4gICAgbmV3RXhwaXJhdGlvbjogbmV3RXhwaXJhdGlvbi50b0lTT1N0cmluZygpLFxuICAgIGV4dGVuc2lvbkRheXMsXG4gICAgcmVxdWVzdElkLFxuICAgIHRpbWVzdGFtcDogbmV3IERhdGUoKS50b0lTT1N0cmluZygpLFxuICB9KSk7XG59XG5cbi8qKlxuICogTGFtYmRhIGhhbmRsZXIgZm9yIGxlYXNlIGV4dGVuc2lvblxuICogXG4gKiBXb3JrZmxvdzpcbiAqIDEuIEV4dHJhY3Qgc2FuZGJveCBJRCBmcm9tIHBhdGhcbiAqIDIuIFBhcnNlIGFuZCB2YWxpZGF0ZSByZXF1ZXN0IGJvZHlcbiAqIDMuIFJldHJpZXZlIHNhbmRib3ggZnJvbSBEeW5hbW9EQlxuICogNC4gVmVyaWZ5IG93bmVyc2hpcFxuICogNS4gQ2FsbCBleHRlbmRMZWFzZSBzZXJ2aWNlXG4gKiA2LiBVcGRhdGUgRHluYW1vREJcbiAqIDcuIExvZyBleHRlbnNpb24gZXZlbnRcbiAqIDguIFJldHVybiB1cGRhdGVkIGNvbmZpZ3VyYXRpb25cbiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGhhbmRsZXIoXG4gIGV2ZW50OiBBUElHYXRld2F5UHJveHlFdmVudCxcbiAgY29udGV4dDogQ29udGV4dFxuKTogUHJvbWlzZTxBUElHYXRld2F5UHJveHlSZXN1bHQ+IHtcbiAgY29uc3QgcmVxdWVzdElkID0gY29udGV4dC5hd3NSZXF1ZXN0SWQgfHwgcmFuZG9tVVVJRCgpO1xuXG4gIHRyeSB7XG4gICAgLy8gU3RlcCAxOiBFeHRyYWN0IHNhbmRib3ggSURcbiAgICBjb25zdCBzYW5kYm94SWQgPSBleHRyYWN0U2FuZGJveElkKGV2ZW50KTtcbiAgICBpZiAoIXNhbmRib3hJZCkge1xuICAgICAgcmV0dXJuIGVycm9yUmVzcG9uc2UoXG4gICAgICAgIDQwMCxcbiAgICAgICAgJ0lOVkFMSURfUkVRVUVTVCcsXG4gICAgICAgICdTYW5kYm94IElEIGlzIHJlcXVpcmVkJyxcbiAgICAgICAgcmVxdWVzdElkXG4gICAgICApO1xuICAgIH1cblxuICAgIC8vIFN0ZXAgMjogUGFyc2UgcmVxdWVzdCBib2R5XG4gICAgY29uc3QgcmVxdWVzdCA9IHBhcnNlUmVxdWVzdEJvZHkoZXZlbnQuYm9keSk7XG4gICAgaWYgKCFyZXF1ZXN0KSB7XG4gICAgICByZXR1cm4gZXJyb3JSZXNwb25zZShcbiAgICAgICAgNDAwLFxuICAgICAgICAnSU5WQUxJRF9SRVFVRVNUJyxcbiAgICAgICAgJ1JlcXVlc3QgYm9keSBtdXN0IGNvbnRhaW4gZXh0ZW5zaW9uRGF5cyBhcyBhIHBvc2l0aXZlIG51bWJlcicsXG4gICAgICAgIHJlcXVlc3RJZFxuICAgICAgKTtcbiAgICB9XG5cbiAgICAvLyBTdGVwIDM6IFJldHJpZXZlIHNhbmRib3ggZnJvbSBEeW5hbW9EQlxuICAgIGNvbnN0IHNhbmRib3ggPSBhd2FpdCByZXBvc2l0b3J5LmdldFNhbmRib3goc2FuZGJveElkKTtcbiAgICBpZiAoIXNhbmRib3gpIHtcbiAgICAgIHJldHVybiBlcnJvclJlc3BvbnNlKFxuICAgICAgICA0MDQsXG4gICAgICAgICdOT1RfRk9VTkQnLFxuICAgICAgICBgU2FuZGJveCBub3QgZm91bmQ6ICR7c2FuZGJveElkfWAsXG4gICAgICAgIHJlcXVlc3RJZFxuICAgICAgKTtcbiAgICB9XG5cbiAgICAvLyBTdGVwIDQ6IFZlcmlmeSBvd25lcnNoaXAgdXNpbmcgQ29nbml0byBhdXRoIGNvbnRleHRcbiAgICBjb25zdCBhdXRoQ29udGV4dCA9IGdldEF1dGhDb250ZXh0KGV2ZW50KTtcbiAgICBjb25zdCBjdXJyZW50VXNlciA9IGF1dGhDb250ZXh0LmVtYWlsIHx8IGF1dGhDb250ZXh0LnVzZXJJZDtcbiAgICBcbiAgICAvLyBVc2VyIG11c3QgYmUgYXV0aGVudGljYXRlZFxuICAgIGlmICghYXV0aENvbnRleHQuaXNBdXRoZW50aWNhdGVkIHx8ICFjdXJyZW50VXNlcikge1xuICAgICAgcmV0dXJuIGVycm9yUmVzcG9uc2UoXG4gICAgICAgIDQwMSxcbiAgICAgICAgJ1VOQVVUSE9SSVpFRCcsXG4gICAgICAgICdBdXRoZW50aWNhdGlvbiByZXF1aXJlZCcsXG4gICAgICAgIHJlcXVlc3RJZFxuICAgICAgKTtcbiAgICB9XG4gICAgXG4gICAgLy8gVXNlciBjYW4gb25seSBleHRlbmQgdGhlaXIgb3duIHNhbmRib3ggKGNoZWNrIGJvdGggb3duZXJJZCBhbmQgb3duZXJFbWFpbClcbiAgICBpZiAoc2FuZGJveC5vd25lcklkICE9PSBjdXJyZW50VXNlciAmJiBzYW5kYm94Lm93bmVyRW1haWwgIT09IGN1cnJlbnRVc2VyKSB7XG4gICAgICByZXR1cm4gZXJyb3JSZXNwb25zZShcbiAgICAgICAgNDAzLFxuICAgICAgICAnRk9SQklEREVOJyxcbiAgICAgICAgJ1lvdSBkbyBub3QgaGF2ZSBwZXJtaXNzaW9uIHRvIGV4dGVuZCB0aGlzIHNhbmRib3gnLFxuICAgICAgICByZXF1ZXN0SWRcbiAgICAgICk7XG4gICAgfVxuXG4gICAgLy8gU3RlcCA1OiBDYWxsIGV4dGVuZExlYXNlIHNlcnZpY2VcbiAgICBjb25zdCBvcmlnaW5hbEV4cGlyYXRpb24gPSBzYW5kYm94LmxlYXNlRXhwaXJhdGlvbkRhdGU7XG4gICAgY29uc3QgZXh0ZW5zaW9uUmVzdWx0ID0gZXh0ZW5kTGVhc2Uoc2FuZGJveCwgcmVxdWVzdC5leHRlbnNpb25EYXlzKTtcblxuICAgIGlmICghZXh0ZW5zaW9uUmVzdWx0LnN1Y2Nlc3MpIHtcbiAgICAgIHJldHVybiBlcnJvclJlc3BvbnNlKFxuICAgICAgICA0MDAsXG4gICAgICAgICdFWFRFTlNJT05fUkVKRUNURUQnLFxuICAgICAgICBleHRlbnNpb25SZXN1bHQuZXJyb3IsXG4gICAgICAgIHJlcXVlc3RJZFxuICAgICAgKTtcbiAgICB9XG5cbiAgICBjb25zdCB1cGRhdGVkQ29uZmlnID0gZXh0ZW5zaW9uUmVzdWx0LmNvbmZpZ3VyYXRpb247XG5cbiAgICAvLyBTdGVwIDY6IFVwZGF0ZSBEeW5hbW9EQlxuICAgIGF3YWl0IHJlcG9zaXRvcnkudXBkYXRlU2FuZGJveChzYW5kYm94SWQsIHtcbiAgICAgIGxlYXNlRXhwaXJhdGlvbkRhdGU6IHVwZGF0ZWRDb25maWcubGVhc2VFeHBpcmF0aW9uRGF0ZSxcbiAgICAgIGV4dGVuc2lvbkNvdW50OiB1cGRhdGVkQ29uZmlnLmV4dGVuc2lvbkNvdW50LFxuICAgICAgdXBkYXRlZEF0OiB1cGRhdGVkQ29uZmlnLnVwZGF0ZWRBdCxcbiAgICB9KTtcblxuICAgIC8vIFN0ZXAgNzogTG9nIGV4dGVuc2lvbiBldmVudCAoUmVxdWlyZW1lbnRzOiA1LjQpXG4gICAgbG9nRXh0ZW5zaW9uRXZlbnQoXG4gICAgICBzYW5kYm94SWQsXG4gICAgICBvcmlnaW5hbEV4cGlyYXRpb24sXG4gICAgICB1cGRhdGVkQ29uZmlnLmxlYXNlRXhwaXJhdGlvbkRhdGUsXG4gICAgICByZXF1ZXN0LmV4dGVuc2lvbkRheXMsXG4gICAgICByZXF1ZXN0SWRcbiAgICApO1xuXG4gICAgLy8gU3RlcCA4OiBSZXR1cm4gdXBkYXRlZCBjb25maWd1cmF0aW9uXG4gICAgcmV0dXJuIHN1Y2Nlc3NSZXNwb25zZSgyMDAsIHtcbiAgICAgIHNhbmRib3hJZDogdXBkYXRlZENvbmZpZy5zYW5kYm94SWQsXG4gICAgICBsZWFzZUV4cGlyYXRpb25EYXRlOiB1cGRhdGVkQ29uZmlnLmxlYXNlRXhwaXJhdGlvbkRhdGUudG9JU09TdHJpbmcoKSxcbiAgICAgIGV4dGVuc2lvbkNvdW50OiB1cGRhdGVkQ29uZmlnLmV4dGVuc2lvbkNvdW50LFxuICAgICAgbWVzc2FnZTogYExlYXNlIGV4dGVuZGVkIGJ5ICR7cmVxdWVzdC5leHRlbnNpb25EYXlzfSBkYXlzYCxcbiAgICB9KTtcblxuICB9IGNhdGNoIChlcnJvcikge1xuICAgIGNvbnNvbGUuZXJyb3IoJ0V4dGVuc2lvbiBoYW5kbGVyIGVycm9yOicsIGVycm9yKTtcbiAgICBcbiAgICByZXR1cm4gZXJyb3JSZXNwb25zZShcbiAgICAgIDUwMCxcbiAgICAgICdJTlRFUk5BTF9FUlJPUicsXG4gICAgICAnQW4gdW5leHBlY3RlZCBlcnJvciBvY2N1cnJlZCB3aGlsZSBleHRlbmRpbmcgdGhlIGxlYXNlJyxcbiAgICAgIHJlcXVlc3RJZFxuICAgICk7XG4gIH1cbn1cbiJdfQ==