"use strict";
/**
 * Lambda handler for GET /sandboxes and GET /admin/sandboxes - Inventory Service
 *
 * Requirements: 6.1, 6.2, 6.4
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.handler = handler;
const crypto_1 = require("crypto");
const dynamodb_repository_1 = require("../dynamodb-repository");
const inventory_1 = require("../inventory");
const types_1 = require("../types");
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
 * Parses query parameters into SandboxQuery
 */
function parseQueryParameters(params, isAdmin, userId) {
    const query = {};
    if (!params) {
        // For non-admin, filter by user's own sandboxes
        if (!isAdmin && userId) {
            query.ownerId = userId;
        }
        return query;
    }
    // Parse status filter
    if (params.status && Object.values(types_1.SandboxStatus).includes(params.status)) {
        query.status = params.status;
    }
    // Parse ownerId filter (admin only can query other users)
    if (isAdmin && params.ownerId) {
        query.ownerId = params.ownerId;
    }
    else if (!isAdmin && userId) {
        // Non-admin users can only see their own sandboxes
        query.ownerId = userId;
    }
    // Parse date filters
    if (params.createdAfter) {
        const date = new Date(params.createdAfter);
        if (!isNaN(date.getTime())) {
            query.createdAfter = date;
        }
    }
    if (params.createdBefore) {
        const date = new Date(params.createdBefore);
        if (!isNaN(date.getTime())) {
            query.createdBefore = date;
        }
    }
    return query;
}
/**
 * Extracts user ID from the request context (from Cognito/IAM authorizer)
 */
function extractUserId(event) {
    // Try Cognito authorizer claims
    const claims = event.requestContext.authorizer?.claims;
    // Debug logging
    console.log('Authorizer claims:', JSON.stringify(claims));
    // For Cognito, use email as the user ID (matches ownerId in DynamoDB)
    if (claims?.email) {
        console.log('Using email from claims:', claims.email);
        return claims.email;
    }
    // Fallback to sub (Cognito user ID)
    if (claims?.sub) {
        console.log('Using sub from claims:', claims.sub);
        return claims.sub;
    }
    // Try IAM authorizer
    const identity = event.requestContext.identity;
    if (identity?.userArn) {
        return identity.userArn;
    }
    // Fallback to header (for testing)
    if (event.headers['x-user-id']) {
        return event.headers['x-user-id'];
    }
    // Fallback to query parameter ownerId (for unauthenticated access)
    return event.queryStringParameters?.ownerId;
}
/**
 * Checks if the request is for admin endpoint
 */
function isAdminRequest(event) {
    return event.path?.includes('/admin/') ?? false;
}
/**
 * Lambda handler for inventory queries
 *
 * Supports:
 * - GET /sandboxes - List user's own sandboxes
 * - GET /admin/sandboxes - List all sandboxes (admin only)
 *
 * Query parameters:
 * - status: Filter by sandbox status
 * - ownerId: Filter by owner (admin only)
 * - createdAfter: Filter by creation date (ISO 8601)
 * - createdBefore: Filter by creation date (ISO 8601)
 */
async function handler(event, context) {
    const requestId = context.awsRequestId || (0, crypto_1.randomUUID)();
    try {
        const isAdmin = isAdminRequest(event);
        const userId = extractUserId(event);
        // Non-admin requests require user identification
        if (!isAdmin && !userId) {
            return errorResponse(401, 'UNAUTHORIZED', 'User identification required', requestId);
        }
        // Parse query parameters
        const query = parseQueryParameters(event.queryStringParameters ?? null, isAdmin, userId);
        // Fetch sandboxes from repository based on query
        let sandboxes;
        if (query.ownerId && query.status) {
            sandboxes = await repository.querySandboxesByOwner(query.ownerId, query.status);
        }
        else if (query.ownerId) {
            sandboxes = await repository.querySandboxesByOwner(query.ownerId);
        }
        else if (query.status) {
            sandboxes = await repository.querySandboxesByStatus(query.status);
        }
        else {
            // For admin without filters, query all statuses
            // In production, this would use pagination
            const allStatuses = Object.values(types_1.SandboxStatus);
            const results = await Promise.all(allStatuses.map(status => repository.querySandboxesByStatus(status)));
            sandboxes = results.flat();
        }
        // Apply additional filtering using inventory service
        const inventory = (0, inventory_1.querySandboxes)(sandboxes, query);
        // Serialize dates for JSON response
        const response = {
            sandboxes: inventory.sandboxes.map(s => ({
                ...s,
                leaseExpirationDate: s.leaseExpirationDate,
                createdAt: s.createdAt,
            })),
            totalCount: inventory.totalCount,
        };
        return successResponse(200, response);
    }
    catch (error) {
        console.error('Inventory handler error:', error);
        return errorResponse(500, 'INTERNAL_ERROR', 'An unexpected error occurred while querying sandboxes', requestId);
    }
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiaW52ZW50b3J5LWhhbmRsZXIuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi9zcmMvaGFuZGxlcnMvaW52ZW50b3J5LWhhbmRsZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7O0dBSUc7O0FBK0pILDBCQXNFQztBQWxPRCxtQ0FBb0M7QUFDcEMsZ0VBQW1FO0FBQ25FLDRDQUE4QztBQUM5QyxvQ0FBd0Y7QUFFeEYsbUVBQW1FO0FBQ25FLE1BQU0sVUFBVSxHQUFHLElBQUksK0NBQXlCLEVBQUUsQ0FBQztBQUVuRDs7R0FFRztBQUNILFNBQVMsZUFBZSxDQUFDLFVBQWtCLEVBQUUsSUFBYTtJQUN4RCxPQUFPO1FBQ0wsVUFBVTtRQUNWLE9BQU8sRUFBRTtZQUNQLGNBQWMsRUFBRSxrQkFBa0I7WUFDbEMsNkJBQTZCLEVBQUUsR0FBRztTQUNuQztRQUNELElBQUksRUFBRSxJQUFJLENBQUMsU0FBUyxDQUFDLElBQUksQ0FBQztLQUMzQixDQUFDO0FBQ0osQ0FBQztBQUVEOztHQUVHO0FBQ0gsU0FBUyxhQUFhLENBQ3BCLFVBQWtCLEVBQ2xCLElBQVksRUFDWixPQUFlLEVBQ2YsU0FBaUIsRUFDakIsT0FBZ0M7SUFFaEMsTUFBTSxLQUFLLEdBQWtCO1FBQzNCLEtBQUssRUFBRTtZQUNMLElBQUk7WUFDSixPQUFPO1lBQ1AsU0FBUztZQUNULEdBQUcsQ0FBQyxPQUFPLElBQUksRUFBRSxPQUFPLEVBQUUsQ0FBQztTQUM1QjtLQUNGLENBQUM7SUFDRixPQUFPO1FBQ0wsVUFBVTtRQUNWLE9BQU8sRUFBRTtZQUNQLGNBQWMsRUFBRSxrQkFBa0I7WUFDbEMsNkJBQTZCLEVBQUUsR0FBRztTQUNuQztRQUNELElBQUksRUFBRSxJQUFJLENBQUMsU0FBUyxDQUFDLEtBQUssQ0FBQztLQUM1QixDQUFDO0FBQ0osQ0FBQztBQUVEOztHQUVHO0FBQ0gsU0FBUyxvQkFBb0IsQ0FDM0IsTUFBaUQsRUFDakQsT0FBZ0IsRUFDaEIsTUFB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Q0FBQywwQkFBMEIsRUFBRSxLQUFLLENBQUMsQ0FBQztRQUVqRCxPQUFPLGFBQWEsQ0FDbEIsR0FBRyxFQUNILGdCQUFnQixFQUNoQix1REFBdUQsRUFDdkQsU0FBUyxDQUNWLENBQUM7SUFDSixDQUFDO0FBQ0gsQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogTGFtYmRhIGhhbmRsZXIgZm9yIEdFVCAvc2FuZGJveGVzIGFuZCBHRVQgL2FkbWluL3NhbmRib3hlcyAtIEludmVudG9yeSBTZXJ2aWNlXG4gKiBcbiAqIFJlcXVpcmVtZW50czogNi4xLCA2LjIsIDYuNFxuICovXG5cbmltcG9ydCB7IEFQSUdhdGV3YXlQcm94eUV2ZW50LCBBUElHYXRld2F5UHJveHlSZXN1bHQsIENvbnRleHQgfSBmcm9tICdhd3MtbGFtYmRhJztcbmltcG9ydCB7IHJhbmRvbVVVSUQgfSBmcm9tICdjcnlwdG8nO1xuaW1wb3J0IHsgRHluYW1vREJTYW5kYm94UmVwb3NpdG9yeSB9IGZyb20gJy4uL2R5bmFtb2RiLXJlcG9zaXRvcnknO1xuaW1wb3J0IHsgcXVlcnlTYW5kYm94ZXMgfSBmcm9tICcuLi9pbnZlbnRvcnknO1xuaW1wb3J0IHsgU2FuZGJveFF1ZXJ5LCBTYW5kYm94U3RhdHVzLCBFcnJvclJlc3BvbnNlLCBTYW5kYm94SW52ZW50b3J5IH0gZnJvbSAnLi4vdHlwZXMnO1xuXG4vLyBJbml0aWFsaXplIHJlcG9zaXRvcnkgKHdpbGwgYmUgcmV1c2VkIGFjcm9zcyBMYW1iZGEgaW52b2NhdGlvbnMpXG5jb25zdCByZXBvc2l0b3J5ID0gbmV3IER5bmFtb0RCU2FuZGJveFJlcG9zaXRvcnkoKTtcblxuLyoqXG4gKiBSZXNwb25zZSBoZWxwZXIgZm9yIHN1Y2Nlc3NmdWwgcmVzcG9uc2VzXG4gKi9cbmZ1bmN0aW9uIHN1Y2Nlc3NSZXNwb25zZShzdGF0dXNDb2RlOiBudW1iZXIsIGJvZHk6IHVua25vd24pOiBBUElHYXRld2F5UHJveHlSZXN1bHQge1xuICByZXR1cm4ge1xuICAgIHN0YXR1c0NvZGUsXG4gICAgaGVhZGVyczoge1xuICAgICAgJ0NvbnRlbnQtVHlwZSc6ICdhcHBsaWNhdGlvbi9qc29uJyxcbiAgICAgICdBY2Nlc3MtQ29udHJvbC1BbGxvdy1PcmlnaW4nOiAnKicsXG4gICAgfSxcbiAgICBib2R5OiBKU09OLnN0cmluZ2lmeShib2R5KSxcbiAgfTtcbn1cblxuLyoqXG4gKiBSZXNwb25zZSBoZWxwZXIgZm9yIGVycm9yIHJlc3BvbnNlc1xuICovXG5mdW5jdGlvbiBlcnJvclJlc3BvbnNlKFxuICBzdGF0dXNDb2RlOiBudW1iZXIsXG4gIGNvZGU6IHN0cmluZyxcbiAgbWVzc2FnZTogc3RyaW5nLFxuICByZXF1ZXN0SWQ6IHN0cmluZyxcbiAgZGV0YWlscz86IFJlY29yZDxzdHJpbmcsIHN0cmluZz5cbik6IEFQSUdhdGV3YXlQcm94eVJlc3VsdCB7XG4gIGNvbnN0IGVycm9yOiBFcnJvclJlc3BvbnNlID0ge1xuICAgIGVycm9yOiB7XG4gICAgICBjb2RlLFxuICAgICAgbWVzc2FnZSxcbiAgICAgIHJlcXVlc3RJZCxcbiAgICAgIC4uLihkZXRhaWxzICYmIHsgZGV0YWlscyB9KSxcbiAgICB9LFxuICB9O1xuICByZXR1cm4ge1xuICAgIHN0YXR1c0NvZGUsXG4gICAgaGVhZGVyczoge1xuICAgICAgJ0NvbnRlbnQtVHlwZSc6ICdhcHBsaWNhdGlvbi9qc29uJyxcbiAgICAgICdBY2Nlc3MtQ29udHJvbC1BbGxvdy1PcmlnaW4nOiAnKicsXG4gICAgfSxcbiAgICBib2R5OiBKU09OLnN0cmluZ2lmeShlcnJvciksXG4gIH07XG59XG5cbi8qKlxuICogUGFyc2VzIHF1ZXJ5IHBhcmFtZXRlcnMgaW50byBTYW5kYm94UXVlcnlcbiAqL1xuZnVuY3Rpb24gcGFyc2VRdWVyeVBhcmFtZXRlcnMoXG4gIHBhcmFtczogUmVjb3JkPHN0cmluZywgc3RyaW5nIHwgdW5kZWZpbmVkPiB8IG51bGwsXG4gIGlzQWRtaW46IGJvb2xlYW4sXG4gIHVzZXJJZD86IHN0cmluZ1xuKTogU2FuZGJveFF1ZXJ5IHtcbiAgY29uc3QgcXVlcnk6IFNhbmRib3hRdWVyeSA9IHt9O1xuXG4gIGlmICghcGFyYW1zKSB7XG4gICAgLy8gRm9yIG5vbi1hZG1pbiwgZmlsdGVyIGJ5IHVzZXIncyBvd24gc2FuZGJveGVzXG4gICAgaWYgKCFpc0FkbWluICYmIHVzZXJJZCkge1xuICAgICAgcXVlcnkub3duZXJJZCA9IHVzZXJJZDtcbiAgICB9XG4gICAgcmV0dXJuIHF1ZXJ5O1xuICB9XG5cbiAgLy8gUGFyc2Ugc3RhdHVzIGZpbHRlclxuICBpZiAocGFyYW1zLnN0YXR1cyAmJiBPYmplY3QudmFsdWVzKFNhbmRib3hTdGF0dXMpLmluY2x1ZGVzKHBhcmFtcy5zdGF0dXMgYXMgU2FuZGJveFN0YXR1cykpIHtcbiAgICBxdWVyeS5zdGF0dXMgPSBwYXJhbXMuc3RhdHVzIGFzIFNhbmRib3hTdGF0dXM7XG4gIH1cblxuICAvLyBQYXJzZSBvd25lcklkIGZpbHRlciAoYWRtaW4gb25seSBjYW4gcXVlcnkgb3RoZXIgdXNlcnMpXG4gIGlmIChpc0FkbWluICYmIHBhcmFtcy5vd25lcklkKSB7XG4gICAgcXVlcnkub3duZXJJZCA9IHBhcmFtcy5vd25lcklkO1xuICB9IGVsc2UgaWYgKCFpc0FkbWluICYmIHVzZXJJZCkge1xuICAgIC8vIE5vbi1hZG1pbiB1c2VycyBjYW4gb25seSBzZWUgdGhlaXIgb3duIHNhbmRib3hlc1xuICAgIHF1ZXJ5Lm93bmVySWQgPSB1c2VySWQ7XG4gIH1cblxuICAvLyBQYXJzZSBkYXRlIGZpbHRlcnNcbiAgaWYgKHBhcmFtcy5jcmVhdGVkQWZ0ZXIpIHtcbiAgICBjb25zdCBkYXRlID0gbmV3IERhdGUocGFyYW1zLmNyZWF0ZWRBZnRlcik7XG4gICAgaWYgKCFpc05hTihkYXRlLmdldFRpbWUoKSkpIHtcbiAgICAgIHF1ZXJ5LmNyZWF0ZWRBZnRlciA9IGRhdGU7XG4gICAgfVxuICB9XG5cbiAgaWYgKHBhcmFtcy5jcmVhdGVkQmVmb3JlKSB7XG4gICAgY29uc3QgZGF0ZSA9IG5ldyBEYXRlKHBhcmFtcy5jcmVhdGVkQmVmb3JlKTtcbiAgICBpZiAoIWlzTmFOKGRhdGUuZ2V0VGltZSgpKSkge1xuICAgICAgcXVlcnkuY3JlYXRlZEJlZm9yZSA9IGRhdGU7XG4gICAgfVxuICB9XG5cbiAgcmV0dXJuIHF1ZXJ5O1xufVxuXG4vKipcbiAqIEV4dHJhY3RzIHVzZXIgSUQgZnJvbSB0aGUgcmVxdWVzdCBjb250ZXh0IChmcm9tIENvZ25pdG8vSUFNIGF1dGhvcml6ZXIpXG4gKi9cbmZ1bmN0aW9uIGV4dHJhY3RVc2VySWQoZXZlbnQ6IEFQSUdhdGV3YXlQcm94eUV2ZW50KTogc3RyaW5nIHwgdW5kZWZpbmVkIHtcbiAgLy8gVHJ5IENvZ25pdG8gYXV0aG9yaXplciBjbGFpbXNcbiAgY29uc3QgY2xhaW1zID0gZXZlbnQucmVxdWVzdENvbnRleHQuYXV0aG9yaXplcj8uY2xhaW1zO1xuICBcbiAgLy8gRGVidWcgbG9nZ2luZ1xuICBjb25zb2xlLmxvZygnQXV0aG9yaXplciBjbGFpbXM6JywgSlNPTi5zdHJpbmdpZnkoY2xhaW1zKSk7XG4gIFxuICAvLyBGb3IgQ29nbml0bywgdXNlIGVtYWlsIGFzIHRoZSB1c2VyIElEIChtYXRjaGVzIG93bmVySWQgaW4gRHluYW1vREIpXG4gIGlmIChjbGFpbXM/LmVtYWlsKSB7XG4gICAgY29uc29sZS5sb2coJ1VzaW5nIGVtYWlsIGZyb20gY2xhaW1zOicsIGNsYWltcy5lbWFpbCk7XG4gICAgcmV0dXJuIGNsYWltcy5lbWFpbCBhcyBzdHJpbmc7XG4gIH1cbiAgXG4gIC8vIEZhbGxiYWNrIHRvIHN1YiAoQ29nbml0byB1c2VyIElEKVxuICBpZiAoY2xhaW1zPy5zdWIpIHtcbiAgICBjb25zb2xlLmxvZygnVXNpbmcgc3ViIGZyb20gY2xhaW1zOicsIGNsYWltcy5zdWIpO1xuICAgIHJldHVybiBjbGFpbXMuc3ViIGFzIHN0cmluZztcbiAgfVxuXG4gIC8vIFRyeSBJQU0gYXV0aG9yaXplclxuICBjb25zdCBpZGVudGl0eSA9IGV2ZW50LnJlcXVlc3RDb250ZXh0LmlkZW50aXR5O1xuICBpZiAoaWRlbnRpdHk/LnVzZXJBcm4pIHtcbiAgICByZXR1cm4gaWRlbnRpdHkudXNlckFybjtcbiAgfVxuXG4gIC8vIEZhbGxiYWNrIHRvIGhlYWRlciAoZm9yIHRlc3RpbmcpXG4gIGlmIChldmVudC5oZWFkZXJzWyd4LXVzZXItaWQnXSkge1xuICAgIHJldHVybiBldmVudC5oZWFkZXJzWyd4LXVzZXItaWQnXTtcbiAgfVxuXG4gIC8vIEZhbGxiYWNrIHRvIHF1ZXJ5IHBhcmFtZXRlciBvd25lcklkIChmb3IgdW5hdXRoZW50aWNhdGVkIGFjY2VzcylcbiAgcmV0dXJuIGV2ZW50LnF1ZXJ5U3RyaW5nUGFyYW1ldGVycz8ub3duZXJJZDtcbn1cblxuLyoqXG4gKiBDaGVja3MgaWYgdGhlIHJlcXVlc3QgaXMgZm9yIGFkbWluIGVuZHBvaW50XG4gKi9cbmZ1bmN0aW9uIGlzQWRtaW5SZXF1ZXN0KGV2ZW50OiBBUElHYXRld2F5UHJveHlFdmVudCk6IGJvb2xlYW4ge1xuICByZXR1cm4gZXZlbnQucGF0aD8uaW5jbHVkZXMoJy9hZG1pbi8nKSA/PyBmYWxzZTtcbn1cblxuLyoqXG4gKiBMYW1iZGEgaGFuZGxlciBmb3IgaW52ZW50b3J5IHF1ZXJpZXNcbiAqIFxuICogU3VwcG9ydHM6XG4gKiAtIEdFVCAvc2FuZGJveGVzIC0gTGlzdCB1c2VyJ3Mgb3duIHNhbmRib3hlc1xuICogLSBHRVQgL2FkbWluL3NhbmRib3hlcyAtIExpc3QgYWxsIHNhbmRib3hlcyAoYWRtaW4gb25seSlcbiAqIFxuICogUXVlcnkgcGFyYW1ldGVyczpcbiAqIC0gc3RhdHVzOiBGaWx0ZXIgYnkgc2FuZGJveCBzdGF0dXNcbiAqIC0gb3duZXJJZDogRmlsdGVyIGJ5IG93bmVyIChhZG1pbiBvbmx5KVxuICogLSBjcmVhdGVkQWZ0ZXI6IEZpbHRlciBieSBjcmVhdGlvbiBkYXRlIChJU08gODYwMSlcbiAqIC0gY3JlYXRlZEJlZm9yZTogRmlsdGVyIGJ5IGNyZWF0aW9uIGRhdGUgKElTTyA4NjAxKVxuICovXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gaGFuZGxlcihcbiAgZXZlbnQ6IEFQSUdhdGV3YXlQcm94eUV2ZW50LFxuICBjb250ZXh0OiBDb250ZXh0XG4pOiBQcm9taXNlPEFQSUdhdGV3YXlQcm94eVJlc3VsdD4ge1xuICBjb25zdCByZXF1ZXN0SWQgPSBjb250ZXh0LmF3c1JlcXVlc3RJZCB8fCByYW5kb21VVUlEKCk7XG5cbiAgdHJ5IHtcbiAgICBjb25zdCBpc0FkbWluID0gaXNBZG1pblJlcXVlc3QoZXZlbnQpO1xuICAgIGNvbnN0IHVzZXJJZCA9IGV4dHJhY3RVc2VySWQoZXZlbnQpO1xuXG4gICAgLy8gTm9uLWFkbWluIHJlcXVlc3RzIHJlcXVpcmUgdXNlciBpZGVudGlmaWNhdGlvblxuICAgIGlmICghaXNBZG1pbiAmJiAhdXNlcklkKSB7XG4gICAgICByZXR1cm4gZXJyb3JSZXNwb25zZShcbiAgICAgICAgNDAxLFxuICAgICAgICAnVU5BVVRIT1JJWkVEJyxcbiAgICAgICAgJ1VzZXIgaWRlbnRpZmljYXRpb24gcmVxdWlyZWQnLFxuICAgICAgICByZXF1ZXN0SWRcbiAgICAgICk7XG4gICAgfVxuXG4gICAgLy8gUGFyc2UgcXVlcnkgcGFyYW1ldGVyc1xuICAgIGNvbnN0IHF1ZXJ5ID0gcGFyc2VRdWVyeVBhcmFtZXRlcnMoXG4gICAgICBldmVudC5xdWVyeVN0cmluZ1BhcmFtZXRlcnMgPz8gbnVsbCxcbiAgICAgIGlzQWRtaW4sXG4gICAgICB1c2VySWRcbiAgICApO1xuXG4gICAgLy8gRmV0Y2ggc2FuZGJveGVzIGZyb20gcmVwb3NpdG9yeSBiYXNlZCBvbiBxdWVyeVxuICAgIGxldCBzYW5kYm94ZXM7XG4gICAgaWYgKHF1ZXJ5Lm93bmVySWQgJiYgcXVlcnkuc3RhdHVzKSB7XG4gICAgICBzYW5kYm94ZXMgPSBhd2FpdCByZXBvc2l0b3J5LnF1ZXJ5U2FuZGJveGVzQnlPd25lcihxdWVyeS5vd25lcklkLCBxdWVyeS5zdGF0dXMpO1xuICAgIH0gZWxzZSBpZiAocXVlcnkub3duZXJJZCkge1xuICAgICAgc2FuZGJveGVzID0gYXdhaXQgcmVwb3NpdG9yeS5xdWVyeVNhbmRib3hlc0J5T3duZXIocXVlcnkub3duZXJJZCk7XG4gICAgfSBlbHNlIGlmIChxdWVyeS5zdGF0dXMpIHtcbiAgICAgIHNhbmRib3hlcyA9IGF3YWl0IHJlcG9zaXRvcnkucXVlcnlTYW5kYm94ZXNCeVN0YXR1cyhxdWVyeS5zdGF0dXMpO1xuICAgIH0gZWxzZSB7XG4gICAgICAvLyBGb3IgYWRtaW4gd2l0aG91dCBmaWx0ZXJzLCBxdWVyeSBhbGwgc3RhdHVzZXNcbiAgICAgIC8vIEluIHByb2R1Y3Rpb24sIHRoaXMgd291bGQgdXNlIHBhZ2luYXRpb25cbiAgICAgIGNvbnN0IGFsbFN0YXR1c2VzID0gT2JqZWN0LnZhbHVlcyhTYW5kYm94U3RhdHVzKTtcbiAgICAgIGNvbnN0IHJlc3VsdHMgPSBhd2FpdCBQcm9taXNlLmFsbChcbiAgICAgICAgYWxsU3RhdHVzZXMubWFwKHN0YXR1cyA9PiByZXBvc2l0b3J5LnF1ZXJ5U2FuZGJveGVzQnlTdGF0dXMoc3RhdHVzKSlcbiAgICAgICk7XG4gICAgICBzYW5kYm94ZXMgPSByZXN1bHRzLmZsYXQoKTtcbiAgICB9XG5cbiAgICAvLyBBcHBseSBhZGRpdGlvbmFsIGZpbHRlcmluZyB1c2luZyBpbnZlbnRvcnkgc2VydmljZVxuICAgIGNvbnN0IGludmVudG9yeSA9IHF1ZXJ5U2FuZGJveGVzKHNhbmRib3hlcywgcXVlcnkpO1xuXG4gICAgLy8gU2VyaWFsaXplIGRhdGVzIGZvciBKU09OIHJlc3BvbnNlXG4gICAgY29uc3QgcmVzcG9uc2U6IFNhbmRib3hJbnZlbnRvcnkgPSB7XG4gICAgICBzYW5kYm94ZXM6IGludmVudG9yeS5zYW5kYm94ZXMubWFwKHMgPT4gKHtcbiAgICAgICAgLi4ucyxcbiAgICAgICAgbGVhc2VFeHBpcmF0aW9uRGF0ZTogcy5sZWFzZUV4cGlyYXRpb25EYXRlLFxuICAgICAgICBjcmVhdGVkQXQ6IHMuY3JlYXRlZEF0LFxuICAgICAgfSkpLFxuICAgICAgdG90YWxDb3VudDogaW52ZW50b3J5LnRvdGFsQ291bnQsXG4gICAgfTtcblxuICAgIHJldHVybiBzdWNjZXNzUmVzcG9uc2UoMjAwLCByZXNwb25zZSk7XG5cbiAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICBjb25zb2xlLmVycm9yKCdJbnZlbnRvcnkgaGFuZGxlciBlcnJvcjonLCBlcnJvcik7XG4gICAgXG4gICAgcmV0dXJuIGVycm9yUmVzcG9uc2UoXG4gICAgICA1MDAsXG4gICAgICAnSU5URVJOQUxfRVJST1InLFxuICAgICAgJ0FuIHVuZXhwZWN0ZWQgZXJyb3Igb2NjdXJyZWQgd2hpbGUgcXVlcnlpbmcgc2FuZGJveGVzJyxcbiAgICAgIHJlcXVlc3RJZFxuICAgICk7XG4gIH1cbn1cbiJdfQ==