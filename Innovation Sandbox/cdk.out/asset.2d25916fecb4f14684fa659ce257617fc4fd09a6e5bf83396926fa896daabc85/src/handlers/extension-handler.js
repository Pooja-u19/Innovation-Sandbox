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
 * Extracts user ID from the request context
 */
function extractUserId(event) {
    const claims = event.requestContext.authorizer?.claims;
    if (claims?.sub) {
        return claims.sub;
    }
    const identity = event.requestContext.identity;
    if (identity?.userArn) {
        return identity.userArn;
    }
    return event.headers['x-user-id'];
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
        // Step 4: Verify ownership
        const userId = extractUserId(event);
        if (userId && sandbox.ownerId !== userId) {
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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiZXh0ZW5zaW9uLWhhbmRsZXIuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi9zcmMvaGFuZGxlcnMvZXh0ZW5zaW9uLWhhbmRsZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7O0dBSUc7O0FBd0lILDBCQW9HQztBQXpPRCxtQ0FBb0M7QUFDcEMsZ0VBQW1FO0FBQ25FLG9DQUF1QztBQUd2QyxtRUFBbUU7QUFDbkUsTUFBTSxVQUFVLEdBQUcsSUFBSSwrQ0FBeUIsRUFBRSxDQUFDO0FBRW5EOztHQUVHO0FBQ0gsU0FBUyxlQUFlLENBQUMsVUFBa0IsRUFBRSxJQUFhO0lBQ3hELE9BQU87UUFDTCxVQUFVO1FBQ1YsT0FBTyxFQUFFO1lBQ1AsY0FBYyxFQUFFLGtCQUFrQjtZQUNsQyw2QkFBNkIsRUFBRSxHQUFHO1NBQ25DO1FBQ0QsSUFBSSxFQUFFLElBQUksQ0FBQyxTQUFTLENBQUMsSUFBSSxDQUFDO0tBQzNCLENBQUM7QUFDSixDQUFDO0FBRUQ7O0dBRUc7QUFDSCxTQUFTLGFBQWEsQ0FDcEIsVUFBa0IsRUFDbEIsSUFBWSxFQUNaLE9BQWUsRUFDZixTQUFpQixFQUNqQixPQUFnQztJQUVoQyxNQUFNLEtBQUssR0FBa0I7UUFDM0IsS0FBSyxFQUFFO1lBQ0wsSUFBSTtZQUNKLE9BQU87WUFDUCxTQUFTO1lBQ1QsR0FBRyxDQUFDLE9BQU8sSUFBSSxFQUFFLE9BQU8sRUFBRSxDQUFDO1NBQzVCO0tBQ0YsQ0FBQztJQUNGLE9BQU87UUFDTCxVQUFVO1FBQ1YsT0FBTyxFQUFFO1lBQ1AsY0FBYyxFQUFFLGtCQUFrQjtZQUNsQyw2QkFBNkIsRUFBRSxHQUFHO1NBQ25DO1FBQ0QsSUFBSSxFQUFFLElBQUksQ0FBQyxTQUFTLENBQUMsS0FBSyxDQUFDO0tBQzVCLENBQUM7QUFDSixDQUFDO0FBU0Q7O0dBRUc7QUFDSCxTQUFTLGdCQUFnQixDQUFDLElBQW1CO0lBQzNDLElBQUksQ0FBQyxJQUFJO1FBQUUsT0FBTyxJQUFJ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QUFFLGFBQWEsQ0FBQyxjQUFjO1lBQzVDLE9BQU8sRUFBRSxxQkFBcUIsT0FBTyxDQUFDLGFBQWEsT0FBTztTQUMzRCxDQUFDLENBQUM7SUFFTCxDQUFDO0lBQUMsT0FBTyxLQUFLLEVBQUUsQ0FBQztRQUNmLE9BQU8sQ0FBQyxLQUFLLENBQUMsMEJBQTBCLEVBQUUsS0FBSyxDQUFDLENBQUM7UUFFakQsT0FBTyxhQUFhLENBQ2xCLEdBQUcsRUFDSCxnQkFBZ0IsRUFDaEIsd0RBQXdELEVBQ3hELFNBQVMsQ0FDVixDQUFDO0lBQ0osQ0FBQztBQUNILENBQUMiLCJzb3VyY2VzQ29udGVudCI6WyIvKipcbiAqIExhbWJkYSBoYW5kbGVyIGZvciBQT1NUIC9zYW5kYm94ZXMve2lkfS9leHRlbmQgLSBMZWFzZSBFeHRlbnNpb25cbiAqIFxuICogUmVxdWlyZW1lbnRzOiA1LjEsIDUuMiwgNS4zLCA1LjRcbiAqL1xuXG5pbXBvcnQgeyBBUElHYXRld2F5UHJveHlFdmVudCwgQVBJR2F0ZXdheVByb3h5UmVzdWx0LCBDb250ZXh0IH0gZnJvbSAnYXdzLWxhbWJkYSc7XG5pbXBvcnQgeyByYW5kb21VVUlEIH0gZnJvbSAnY3J5cHRvJztcbmltcG9ydCB7IER5bmFtb0RCU2FuZGJveFJlcG9zaXRvcnkgfSBmcm9tICcuLi9keW5hbW9kYi1yZXBvc2l0b3J5JztcbmltcG9ydCB7IGV4dGVuZExlYXNlIH0gZnJvbSAnLi4vbGVhc2UnO1xuaW1wb3J0IHsgRXJyb3JSZXNwb25zZSwgU2FuZGJveENvbmZpZ3VyYXRpb24gfSBmcm9tICcuLi90eXBlcyc7XG5cbi8vIEluaXRpYWxpemUgcmVwb3NpdG9yeSAod2lsbCBiZSByZXVzZWQgYWNyb3NzIExhbWJkYSBpbnZvY2F0aW9ucylcbmNvbnN0IHJlcG9zaXRvcnkgPSBuZXcgRHluYW1vREJTYW5kYm94UmVwb3NpdG9yeSgpO1xuXG4vKipcbiAqIFJlc3BvbnNlIGhlbHBlciBmb3Igc3VjY2Vzc2Z1bCByZXNwb25zZXNcbiAqL1xuZnVuY3Rpb24gc3VjY2Vzc1Jlc3BvbnNlKHN0YXR1c0NvZGU6IG51bWJlciwgYm9keTogdW5rbm93bik6IEFQSUdhdGV3YXlQcm94eVJlc3VsdCB7XG4gIHJldHVybiB7XG4gICAgc3RhdHVzQ29kZSxcbiAgICBoZWFkZXJzOiB7XG4gICAgICAnQ29udGVudC1UeXBlJzogJ2FwcGxpY2F0aW9uL2pzb24nLFxuICAgICAgJ0FjY2Vzcy1Db250cm9sLUFsbG93LU9yaWdpbic6ICcqJyxcbiAgICB9LFxuICAgIGJvZHk6IEpTT04uc3RyaW5naWZ5KGJvZHkpLFxuICB9O1xufVxuXG4vKipcbiAqIFJlc3BvbnNlIGhlbHBlciBmb3IgZXJyb3IgcmVzcG9uc2VzXG4gKi9cbmZ1bmN0aW9uIGVycm9yUmVzcG9uc2UoXG4gIHN0YXR1c0NvZGU6IG51bWJlcixcbiAgY29kZTogc3RyaW5nLFxuICBtZXNzYWdlOiBzdHJpbmcsXG4gIHJlcXVlc3RJZDogc3RyaW5nLFxuICBkZXRhaWxzPzogUmVjb3JkPHN0cmluZywgc3RyaW5nPlxuKTogQVBJR2F0ZXdheVByb3h5UmVzdWx0IHtcbiAgY29uc3QgZXJyb3I6IEVycm9yUmVzcG9uc2UgPSB7XG4gICAgZXJyb3I6IHtcbiAgICAgIGNvZGUsXG4gICAgICBtZXNzYWdlLFxuICAgICAgcmVxdWVzdElkLFxuICAgICAgLi4uKGRldGFpbHMgJiYgeyBkZXRhaWxzIH0pLFxuICAgIH0sXG4gIH07XG4gIHJldHVybiB7XG4gICAgc3RhdHVzQ29kZSxcbiAgICBoZWFkZXJzOiB7XG4gICAgICAnQ29udGVudC1UeXBlJzogJ2FwcGxpY2F0aW9uL2pzb24nLFxuICAgICAgJ0FjY2Vzcy1Db250cm9sLUFsbG93LU9yaWdpbic6ICcqJyxcbiAgICB9LFxuICAgIGJvZHk6IEpTT04uc3RyaW5naWZ5KGVycm9yKSxcbiAgfTtcbn1cblxuLyoqXG4gKiBFeHRlbnNpb24gcmVxdWVzdCBib2R5XG4gKi9cbmludGVyZmFjZSBFeHRlbnNpb25SZXF1ZXN0IHtcbiAgZXh0ZW5zaW9uRGF5czogbnVtYmVyO1xufVxuXG4vKipcbiAqIFBhcnNlcyBhbmQgdmFsaWRhdGVzIHRoZSByZXF1ZXN0IGJvZHlcbiAqL1xuZnVuY3Rpb24gcGFyc2VSZXF1ZXN0Qm9keShib2R5OiBzdHJpbmcgfCBudWxsKTogRXh0ZW5zaW9uUmVxdWVzdCB8IG51bGwge1xuICBpZiAoIWJvZHkpIHJldHVybiBudWxsO1xuICBcbiAgdHJ5IHtcbiAgICBjb25zdCBwYXJzZWQgPSBKU09OLnBhcnNlKGJvZHkpO1xuICAgIGlmICh0eXBlb2YgcGFyc2VkLmV4dGVuc2lvbkRheXMgIT09ICdudW1iZXInIHx8IHBhcnNlZC5leHRlbnNpb25EYXlzIDw9IDApIHtcbiAgICAgIHJldHVybiBudWxsO1xuICAgIH1cbiAgICByZXR1cm4ge1xuICAgICAgZXh0ZW5zaW9uRGF5czogcGFyc2VkLmV4dGVuc2lvbkRheXMsXG4gICAgfTtcbiAgfSBjYXRjaCB7XG4gICAgcmV0dXJuIG51bGw7XG4gIH1cbn1cblxuLyoqXG4gKiBFeHRyYWN0cyBzYW5kYm94IElEIGZyb20gcGF0aCBwYXJhbWV0ZXJzXG4gKi9cbmZ1bmN0aW9uIGV4dHJhY3RTYW5kYm94SWQoZXZlbnQ6IEFQSUdhdGV3YXlQcm94eUV2ZW50KTogc3RyaW5nIHwgdW5kZWZpbmVkIHtcbiAgcmV0dXJuIGV2ZW50LnBhdGhQYXJhbWV0ZXJzPy5pZDtcbn1cblxuLyoqXG4gKiBFeHRyYWN0cyB1c2VyIElEIGZyb20gdGhlIHJlcXVlc3QgY29udGV4dFxuICovXG5mdW5jdGlvbiBleHRyYWN0VXNlcklkKGV2ZW50OiBBUElHYXRld2F5UHJveHlFdmVudCk6IHN0cmluZyB8IHVuZGVmaW5lZCB7XG4gIGNvbnN0IGNsYWltcyA9IGV2ZW50LnJlcXVlc3RDb250ZXh0LmF1dGhvcml6ZXI/LmNsYWltcztcbiAgaWYgKGNsYWltcz8uc3ViKSB7XG4gICAgcmV0dXJuIGNsYWltcy5zdWIgYXMgc3RyaW5nO1xuICB9XG4gIGNvbnN0IGlkZW50aXR5ID0gZXZlbnQucmVxdWVzdENvbnRleHQuaWRlbnRpdHk7XG4gIGlmIChpZGVudGl0eT8udXNlckFybikge1xuICAgIHJldHVybiBpZGVudGl0eS51c2VyQXJuO1xuICB9XG4gIHJldHVybiBldmVudC5oZWFkZXJzWyd4LXVzZXItaWQnXTtcbn1cblxuLyoqXG4gKiBMb2dzIGV4dGVuc2lvbiBldmVudCBmb3IgYXVkaXQgcHVycG9zZXNcbiAqIFJlcXVpcmVtZW50czogNS40XG4gKi9cbmZ1bmN0aW9uIGxvZ0V4dGVuc2lvbkV2ZW50KFxuICBzYW5kYm94SWQ6IHN0cmluZyxcbiAgb3JpZ2luYWxFeHBpcmF0aW9uOiBEYXRlLFxuICBuZXdFeHBpcmF0aW9uOiBEYXRlLFxuICBleHRlbnNpb25EYXlzOiBudW1iZXIsXG4gIHJlcXVlc3RJZDogc3RyaW5nXG4pOiB2b2lkIHtcbiAgY29uc29sZS5sb2coSlNPTi5zdHJpbmdpZnkoe1xuICAgIGV2ZW50OiAnTEVBU0VfRVhURU5TSU9OJyxcbiAgICBzYW5kYm94SWQsXG4gICAgb3JpZ2luYWxFeHBpcmF0aW9uOiBvcmlnaW5hbEV4cGlyYXRpb24udG9JU09TdHJpbmcoKSxcbiAgICBuZXdFeHBpcmF0aW9uOiBuZXdFeHBpcmF0aW9uLnRvSVNPU3RyaW5nKCksXG4gICAgZXh0ZW5zaW9uRGF5cyxcbiAgICByZXF1ZXN0SWQsXG4gICAgdGltZXN0YW1wOiBuZXcgRGF0ZSgpLnRvSVNPU3RyaW5nKCksXG4gIH0pKTtcbn1cblxuLyoqXG4gKiBMYW1iZGEgaGFuZGxlciBmb3IgbGVhc2UgZXh0ZW5zaW9uXG4gKiBcbiAqIFdvcmtmbG93OlxuICogMS4gRXh0cmFjdCBzYW5kYm94IElEIGZyb20gcGF0aFxuICogMi4gUGFyc2UgYW5kIHZhbGlkYXRlIHJlcXVlc3QgYm9keVxuICogMy4gUmV0cmlldmUgc2FuZGJveCBmcm9tIER5bmFtb0RCXG4gKiA0LiBWZXJpZnkgb3duZXJzaGlwXG4gKiA1LiBDYWxsIGV4dGVuZExlYXNlIHNlcnZpY2VcbiAqIDYuIFVwZGF0ZSBEeW5hbW9EQlxuICogNy4gTG9nIGV4dGVuc2lvbiBldmVudFxuICogOC4gUmV0dXJuIHVwZGF0ZWQgY29uZmlndXJhdGlvblxuICovXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gaGFuZGxlcihcbiAgZXZlbnQ6IEFQSUdhdGV3YXlQcm94eUV2ZW50LFxuICBjb250ZXh0OiBDb250ZXh0XG4pOiBQcm9taXNlPEFQSUdhdGV3YXlQcm94eVJlc3VsdD4ge1xuICBjb25zdCByZXF1ZXN0SWQgPSBjb250ZXh0LmF3c1JlcXVlc3RJZCB8fCByYW5kb21VVUlEKCk7XG5cbiAgdHJ5IHtcbiAgICAvLyBTdGVwIDE6IEV4dHJhY3Qgc2FuZGJveCBJRFxuICAgIGNvbnN0IHNhbmRib3hJZCA9IGV4dHJhY3RTYW5kYm94SWQoZXZlbnQpO1xuICAgIGlmICghc2FuZGJveElkKSB7XG4gICAgICByZXR1cm4gZXJyb3JSZXNwb25zZShcbiAgICAgICAgNDAwLFxuICAgICAgICAnSU5WQUxJRF9SRVFVRVNUJyxcbiAgICAgICAgJ1NhbmRib3ggSUQgaXMgcmVxdWlyZWQnLFxuICAgICAgICByZXF1ZXN0SWRcbiAgICAgICk7XG4gICAgfVxuXG4gICAgLy8gU3RlcCAyOiBQYXJzZSByZXF1ZXN0IGJvZHlcbiAgICBjb25zdCByZXF1ZXN0ID0gcGFyc2VSZXF1ZXN0Qm9keShldmVudC5ib2R5KTtcbiAgICBpZiAoIXJlcXVlc3QpIHtcbiAgICAgIHJldHVybiBlcnJvclJlc3BvbnNlKFxuICAgICAgICA0MDAsXG4gICAgICAgICdJTlZBTElEX1JFUVVFU1QnLFxuICAgICAgICAnUmVxdWVzdCBib2R5IG11c3QgY29udGFpbiBleHRlbnNpb25EYXlzIGFzIGEgcG9zaXRpdmUgbnVtYmVyJyxcbiAgICAgICAgcmVxdWVzdElkXG4gICAgICApO1xuICAgIH1cblxuICAgIC8vIFN0ZXAgMzogUmV0cmlldmUgc2FuZGJveCBmcm9tIER5bmFtb0RCXG4gICAgY29uc3Qgc2FuZGJveCA9IGF3YWl0IHJlcG9zaXRvcnkuZ2V0U2FuZGJveChzYW5kYm94SWQpO1xuICAgIGlmICghc2FuZGJveCkge1xuICAgICAgcmV0dXJuIGVycm9yUmVzcG9uc2UoXG4gICAgICAgIDQwNCxcbiAgICAgICAgJ05PVF9GT1VORCcsXG4gICAgICAgIGBTYW5kYm94IG5vdCBmb3VuZDogJHtzYW5kYm94SWR9YCxcbiAgICAgICAgcmVxdWVzdElkXG4gICAgICApO1xuICAgIH1cblxuICAgIC8vIFN0ZXAgNDogVmVyaWZ5IG93bmVyc2hpcFxuICAgIGNvbnN0IHVzZXJJZCA9IGV4dHJhY3RVc2VySWQoZXZlbnQpO1xuICAgIGlmICh1c2VySWQgJiYgc2FuZGJveC5vd25lcklkICE9PSB1c2VySWQpIHtcbiAgICAgIHJldHVybiBlcnJvclJlc3BvbnNlKFxuICAgICAgICA0MDMsXG4gICAgICAgICdGT1JCSURERU4nLFxuICAgICAgICAnWW91IGRvIG5vdCBoYXZlIHBlcm1pc3Npb24gdG8gZXh0ZW5kIHRoaXMgc2FuZGJveCcsXG4gICAgICAgIHJlcXVlc3RJZFxuICAgICAgKTtcbiAgICB9XG5cbiAgICAvLyBTdGVwIDU6IENhbGwgZXh0ZW5kTGVhc2Ugc2VydmljZVxuICAgIGNvbnN0IG9yaWdpbmFsRXhwaXJhdGlvbiA9IHNhbmRib3gubGVhc2VFeHBpcmF0aW9uRGF0ZTtcbiAgICBjb25zdCBleHRlbnNpb25SZXN1bHQgPSBleHRlbmRMZWFzZShzYW5kYm94LCByZXF1ZXN0LmV4dGVuc2lvbkRheXMpO1xuXG4gICAgaWYgKCFleHRlbnNpb25SZXN1bHQuc3VjY2Vzcykge1xuICAgICAgcmV0dXJuIGVycm9yUmVzcG9uc2UoXG4gICAgICAgIDQwMCxcbiAgICAgICAgJ0VYVEVOU0lPTl9SRUpFQ1RFRCcsXG4gICAgICAgIGV4dGVuc2lvblJlc3VsdC5lcnJvcixcbiAgICAgICAgcmVxdWVzdElkXG4gICAgICApO1xuICAgIH1cblxuICAgIGNvbnN0IHVwZGF0ZWRDb25maWcgPSBleHRlbnNpb25SZXN1bHQuY29uZmlndXJhdGlvbjtcblxuICAgIC8vIFN0ZXAgNjogVXBkYXRlIER5bmFtb0RCXG4gICAgYXdhaXQgcmVwb3NpdG9yeS51cGRhdGVTYW5kYm94KHNhbmRib3hJZCwge1xuICAgICAgbGVhc2VFeHBpcmF0aW9uRGF0ZTogdXBkYXRlZENvbmZpZy5sZWFzZUV4cGlyYXRpb25EYXRlLFxuICAgICAgZXh0ZW5zaW9uQ291bnQ6IHVwZGF0ZWRDb25maWcuZXh0ZW5zaW9uQ291bnQsXG4gICAgICB1cGRhdGVkQXQ6IHVwZGF0ZWRDb25maWcudXBkYXRlZEF0LFxuICAgIH0pO1xuXG4gICAgLy8gU3RlcCA3OiBMb2cgZXh0ZW5zaW9uIGV2ZW50IChSZXF1aXJlbWVudHM6IDUuNClcbiAgICBsb2dFeHRlbnNpb25FdmVudChcbiAgICAgIHNhbmRib3hJZCxcbiAgICAgIG9yaWdpbmFsRXhwaXJhdGlvbixcbiAgICAgIHVwZGF0ZWRDb25maWcubGVhc2VFeHBpcmF0aW9uRGF0ZSxcbiAgICAgIHJlcXVlc3QuZXh0ZW5zaW9uRGF5cyxcbiAgICAgIHJlcXVlc3RJZFxuICAgICk7XG5cbiAgICAvLyBTdGVwIDg6IFJldHVybiB1cGRhdGVkIGNvbmZpZ3VyYXRpb25cbiAgICByZXR1cm4gc3VjY2Vzc1Jlc3BvbnNlKDIwMCwge1xuICAgICAgc2FuZGJveElkOiB1cGRhdGVkQ29uZmlnLnNhbmRib3hJZCxcbiAgICAgIGxlYXNlRXhwaXJhdGlvbkRhdGU6IHVwZGF0ZWRDb25maWcubGVhc2VFeHBpcmF0aW9uRGF0ZS50b0lTT1N0cmluZygpLFxuICAgICAgZXh0ZW5zaW9uQ291bnQ6IHVwZGF0ZWRDb25maWcuZXh0ZW5zaW9uQ291bnQsXG4gICAgICBtZXNzYWdlOiBgTGVhc2UgZXh0ZW5kZWQgYnkgJHtyZXF1ZXN0LmV4dGVuc2lvbkRheXN9IGRheXNgLFxuICAgIH0pO1xuXG4gIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgY29uc29sZS5lcnJvcignRXh0ZW5zaW9uIGhhbmRsZXIgZXJyb3I6JywgZXJyb3IpO1xuICAgIFxuICAgIHJldHVybiBlcnJvclJlc3BvbnNlKFxuICAgICAgNTAwLFxuICAgICAgJ0lOVEVSTkFMX0VSUk9SJyxcbiAgICAgICdBbiB1bmV4cGVjdGVkIGVycm9yIG9jY3VycmVkIHdoaWxlIGV4dGVuZGluZyB0aGUgbGVhc2UnLFxuICAgICAgcmVxdWVzdElkXG4gICAgKTtcbiAgfVxufVxuIl19