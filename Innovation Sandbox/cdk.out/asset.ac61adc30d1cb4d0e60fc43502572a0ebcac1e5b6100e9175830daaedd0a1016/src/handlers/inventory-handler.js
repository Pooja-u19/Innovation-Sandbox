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
        const isAdminEndpoint = isAdminRequest(event);
        // Admin endpoints require admin authorization
        if (isAdminEndpoint) {
            const authResult = (0, auth_utils_1.requireAdmin)(event);
            if (!authResult.authorized) {
                return errorResponse(403, 'FORBIDDEN', authResult.error || 'Admin access required', requestId);
            }
        }
        // Get auth context for user info
        const authContext = (0, auth_utils_1.getAuthContext)(event);
        const userId = authContext.email || authContext.userId;
        const isAdmin = authContext.isAdmin && isAdminEndpoint;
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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiaW52ZW50b3J5LWhhbmRsZXIuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi9zcmMvaGFuZGxlcnMvaW52ZW50b3J5LWhhbmRsZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7O0dBSUc7O0FBMkhILDBCQXVGQztBQS9NRCxtQ0FBb0M7QUFDcEMsZ0VBQW1FO0FBQ25FLDRDQUE4QztBQUM5QyxvQ0FBd0Y7QUFDeEYsNkNBQXlFO0FBRXpFLG1FQUFtRTtBQUNuRSxNQUFNLFVBQVUsR0FBRyxJQUFJLCtDQUF5QixFQUFFLENBQUM7QUFFbkQ7O0dBRUc7QUFDSCxTQUFTLGVBQWUsQ0FBQyxVQUFrQixFQUFFLElBQWE7SUFDeEQsT0FBTztRQUNMLFVBQVU7UUFDVixPQUFPLEVBQUU7WUFDUCxjQUFjLEVBQUUsa0JBQWtCO1lBQ2xDLDZCQUE2QixFQUFFLEdBQUc7U0FDbkM7UUFDRCxJQUFJLEVBQUUsSUFBSSxDQUFDLFNBQVMsQ0FBQyxJQUFJLENBQUM7S0FDM0IsQ0FBQztBQUNKLENBQUM7QUFFRDs7R0FFRztBQUNILFNBQVMsYUFBYSxDQUNwQixVQUFrQixFQUNsQixJQUFZLEVBQ1osT0FBZSxFQUNmLFNBQWlCLEVBQ2pCLE9BQWdDO0lBRWhDLE1BQU0sS0FBSyxHQUFrQjtRQUMzQixLQUFLLEVBQUU7WUFDTCxJQUFJO1lBQ0osT0FBTztZQUNQLFNBQVM7WUFDVCxHQUFHLENBQUMsT0FBTyxJQUFJLEVBQUUsT0FBTyxFQUFFLENBQUM7U0FDNUI7S0FDRixDQUFDO0lBQ0YsT0FBTztRQUNMLFVBQVU7UUFDVixPQUFPLEVBQUU7WUFDUCxjQUFjLEVBQUUsa0JBQWtCO1lBQ2xDLDZCQUE2QixFQUFFLEdBQUc7U0FDbkM7UUFDRCxJQUFJLEVBQUUsSUFBSSxDQUFDLFNBQVMsQ0FBQyxLQUFLLENBQUM7S0FDNUIsQ0FBQztBQUNKLENBQUM7QUFFRDs7R0FFRztBQUNILFNBQVMsb0JBQW9CLENBQzNCLE1BQWlELEVBQ2pELE9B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QyxJQUFJLEVBQUUsQ0FBQztRQUM3QixDQUFDO1FBRUQscURBQXFEO1FBQ3JELE1BQU0sU0FBUyxHQUFHLElBQUEsMEJBQWMsRUFBQyxTQUFTLEVBQUUsS0FBSyxDQUFDLENBQUM7UUFFbkQsb0NBQW9DO1FBQ3BDLE1BQU0sUUFBUSxHQUFxQjtZQUNqQyxTQUFTLEVBQUUsU0FBUyxDQUFDLFNBQVMsQ0FBQyxHQUFHLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxDQUFDO2dCQUN2QyxHQUFHLENBQUM7Z0JBQ0osbUJBQW1CLEVBQUUsQ0FBQyxDQUFDLG1CQUFtQjtnQkFDMUMsU0FBUyxFQUFFLENBQUMsQ0FBQyxTQUFTO2FBQ3ZCLENBQUMsQ0FBQztZQUNILFVBQVUsRUFBRSxTQUFTLENBQUMsVUFBVTtTQUNqQyxDQUFDO1FBRUYsT0FBTyxlQUFlLENBQUMsR0FBRyxFQUFFLFFBQVEsQ0FBQyxDQUFDO0lBRXhDLENBQUM7SUFBQyxPQUFPLEtBQUssRUFBRSxDQUFDO1FBQ2YsT0FBTyxDQUFDLEtBQUssQ0FBQywwQkFBMEIsRUFBRSxLQUFLLENBQUMsQ0FBQztRQUVqRCxPQUFPLGFBQWEsQ0FDbEIsR0FBRyxFQUNILGdCQUFnQixFQUNoQix1REFBdUQsRUFDdkQsU0FBUyxDQUNWLENBQUM7SUFDSixDQUFDO0FBQ0gsQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogTGFtYmRhIGhhbmRsZXIgZm9yIEdFVCAvc2FuZGJveGVzIGFuZCBHRVQgL2FkbWluL3NhbmRib3hlcyAtIEludmVudG9yeSBTZXJ2aWNlXG4gKiBcbiAqIFJlcXVpcmVtZW50czogNi4xLCA2LjIsIDYuNFxuICovXG5cbmltcG9ydCB7IEFQSUdhdGV3YXlQcm94eUV2ZW50LCBBUElHYXRld2F5UHJveHlSZXN1bHQsIENvbnRleHQgfSBmcm9tICdhd3MtbGFtYmRhJztcbmltcG9ydCB7IHJhbmRvbVVVSUQgfSBmcm9tICdjcnlwdG8nO1xuaW1wb3J0IHsgRHluYW1vREJTYW5kYm94UmVwb3NpdG9yeSB9IGZyb20gJy4uL2R5bmFtb2RiLXJlcG9zaXRvcnknO1xuaW1wb3J0IHsgcXVlcnlTYW5kYm94ZXMgfSBmcm9tICcuLi9pbnZlbnRvcnknO1xuaW1wb3J0IHsgU2FuZGJveFF1ZXJ5LCBTYW5kYm94U3RhdHVzLCBFcnJvclJlc3BvbnNlLCBTYW5kYm94SW52ZW50b3J5IH0gZnJvbSAnLi4vdHlwZXMnO1xuaW1wb3J0IHsgcmVxdWlyZUFkbWluLCByZXF1aXJlQXV0aCwgZ2V0QXV0aENvbnRleHQgfSBmcm9tICcuL2F1dGgtdXRpbHMnO1xuXG4vLyBJbml0aWFsaXplIHJlcG9zaXRvcnkgKHdpbGwgYmUgcmV1c2VkIGFjcm9zcyBMYW1iZGEgaW52b2NhdGlvbnMpXG5jb25zdCByZXBvc2l0b3J5ID0gbmV3IER5bmFtb0RCU2FuZGJveFJlcG9zaXRvcnkoKTtcblxuLyoqXG4gKiBSZXNwb25zZSBoZWxwZXIgZm9yIHN1Y2Nlc3NmdWwgcmVzcG9uc2VzXG4gKi9cbmZ1bmN0aW9uIHN1Y2Nlc3NSZXNwb25zZShzdGF0dXNDb2RlOiBudW1iZXIsIGJvZHk6IHVua25vd24pOiBBUElHYXRld2F5UHJveHlSZXN1bHQge1xuICByZXR1cm4ge1xuICAgIHN0YXR1c0NvZGUsXG4gICAgaGVhZGVyczoge1xuICAgICAgJ0NvbnRlbnQtVHlwZSc6ICdhcHBsaWNhdGlvbi9qc29uJyxcbiAgICAgICdBY2Nlc3MtQ29udHJvbC1BbGxvdy1PcmlnaW4nOiAnKicsXG4gICAgfSxcbiAgICBib2R5OiBKU09OLnN0cmluZ2lmeShib2R5KSxcbiAgfTtcbn1cblxuLyoqXG4gKiBSZXNwb25zZSBoZWxwZXIgZm9yIGVycm9yIHJlc3BvbnNlc1xuICovXG5mdW5jdGlvbiBlcnJvclJlc3BvbnNlKFxuICBzdGF0dXNDb2RlOiBudW1iZXIsXG4gIGNvZGU6IHN0cmluZyxcbiAgbWVzc2FnZTogc3RyaW5nLFxuICByZXF1ZXN0SWQ6IHN0cmluZyxcbiAgZGV0YWlscz86IFJlY29yZDxzdHJpbmcsIHN0cmluZz5cbik6IEFQSUdhdGV3YXlQcm94eVJlc3VsdCB7XG4gIGNvbnN0IGVycm9yOiBFcnJvclJlc3BvbnNlID0ge1xuICAgIGVycm9yOiB7XG4gICAgICBjb2RlLFxuICAgICAgbWVzc2FnZSxcbiAgICAgIHJlcXVlc3RJZCxcbiAgICAgIC4uLihkZXRhaWxzICYmIHsgZGV0YWlscyB9KSxcbiAgICB9LFxuICB9O1xuICByZXR1cm4ge1xuICAgIHN0YXR1c0NvZGUsXG4gICAgaGVhZGVyczoge1xuICAgICAgJ0NvbnRlbnQtVHlwZSc6ICdhcHBsaWNhdGlvbi9qc29uJyxcbiAgICAgICdBY2Nlc3MtQ29udHJvbC1BbGxvdy1PcmlnaW4nOiAnKicsXG4gICAgfSxcbiAgICBib2R5OiBKU09OLnN0cmluZ2lmeShlcnJvciksXG4gIH07XG59XG5cbi8qKlxuICogUGFyc2VzIHF1ZXJ5IHBhcmFtZXRlcnMgaW50byBTYW5kYm94UXVlcnlcbiAqL1xuZnVuY3Rpb24gcGFyc2VRdWVyeVBhcmFtZXRlcnMoXG4gIHBhcmFtczogUmVjb3JkPHN0cmluZywgc3RyaW5nIHwgdW5kZWZpbmVkPiB8IG51bGwsXG4gIGlzQWRtaW46IGJvb2xlYW4sXG4gIHVzZXJJZD86IHN0cmluZ1xuKTogU2FuZGJveFF1ZXJ5IHtcbiAgY29uc3QgcXVlcnk6IFNhbmRib3hRdWVyeSA9IHt9O1xuXG4gIGlmICghcGFyYW1zKSB7XG4gICAgLy8gRm9yIG5vbi1hZG1pbiwgZmlsdGVyIGJ5IHVzZXIncyBvd24gc2FuZGJveGVzXG4gICAgaWYgKCFpc0FkbWluICYmIHVzZXJJZCkge1xuICAgICAgcXVlcnkub3duZXJJZCA9IHVzZXJJZDtcbiAgICB9XG4gICAgcmV0dXJuIHF1ZXJ5O1xuICB9XG5cbiAgLy8gUGFyc2Ugc3RhdHVzIGZpbHRlclxuICBpZiAocGFyYW1zLnN0YXR1cyAmJiBPYmplY3QudmFsdWVzKFNhbmRib3hTdGF0dXMpLmluY2x1ZGVzKHBhcmFtcy5zdGF0dXMgYXMgU2FuZGJveFN0YXR1cykpIHtcbiAgICBxdWVyeS5zdGF0dXMgPSBwYXJhbXMuc3RhdHVzIGFzIFNhbmRib3hTdGF0dXM7XG4gIH1cblxuICAvLyBQYXJzZSBvd25lcklkIGZpbHRlciAoYWRtaW4gb25seSBjYW4gcXVlcnkgb3RoZXIgdXNlcnMpXG4gIGlmIChpc0FkbWluICYmIHBhcmFtcy5vd25lcklkKSB7XG4gICAgcXVlcnkub3duZXJJZCA9IHBhcmFtcy5vd25lcklkO1xuICB9IGVsc2UgaWYgKCFpc0FkbWluICYmIHVzZXJJZCkge1xuICAgIC8vIE5vbi1hZG1pbiB1c2VycyBjYW4gb25seSBzZWUgdGhlaXIgb3duIHNhbmRib3hlc1xuICAgIHF1ZXJ5Lm93bmVySWQgPSB1c2VySWQ7XG4gIH1cblxuICAvLyBQYXJzZSBkYXRlIGZpbHRlcnNcbiAgaWYgKHBhcmFtcy5jcmVhdGVkQWZ0ZXIpIHtcbiAgICBjb25zdCBkYXRlID0gbmV3IERhdGUocGFyYW1zLmNyZWF0ZWRBZnRlcik7XG4gICAgaWYgKCFpc05hTihkYXRlLmdldFRpbWUoKSkpIHtcbiAgICAgIHF1ZXJ5LmNyZWF0ZWRBZnRlciA9IGRhdGU7XG4gICAgfVxuICB9XG5cbiAgaWYgKHBhcmFtcy5jcmVhdGVkQmVmb3JlKSB7XG4gICAgY29uc3QgZGF0ZSA9IG5ldyBEYXRlKHBhcmFtcy5jcmVhdGVkQmVmb3JlKTtcbiAgICBpZiAoIWlzTmFOKGRhdGUuZ2V0VGltZSgpKSkge1xuICAgICAgcXVlcnkuY3JlYXRlZEJlZm9yZSA9IGRhdGU7XG4gICAgfVxuICB9XG5cbiAgcmV0dXJuIHF1ZXJ5O1xufVxuXG4vKipcbiAqIENoZWNrcyBpZiB0aGUgcmVxdWVzdCBpcyBmb3IgYWRtaW4gZW5kcG9pbnRcbiAqL1xuZnVuY3Rpb24gaXNBZG1pblJlcXVlc3QoZXZlbnQ6IEFQSUdhdGV3YXlQcm94eUV2ZW50KTogYm9vbGVhbiB7XG4gIHJldHVybiBldmVudC5wYXRoPy5pbmNsdWRlcygnL2FkbWluLycpID8/IGZhbHNlO1xufVxuXG4vKipcbiAqIExhbWJkYSBoYW5kbGVyIGZvciBpbnZlbnRvcnkgcXVlcmllc1xuICogXG4gKiBTdXBwb3J0czpcbiAqIC0gR0VUIC9zYW5kYm94ZXMgLSBMaXN0IHVzZXIncyBvd24gc2FuZGJveGVzXG4gKiAtIEdFVCAvYWRtaW4vc2FuZGJveGVzIC0gTGlzdCBhbGwgc2FuZGJveGVzIChhZG1pbiBvbmx5KVxuICogXG4gKiBRdWVyeSBwYXJhbWV0ZXJzOlxuICogLSBzdGF0dXM6IEZpbHRlciBieSBzYW5kYm94IHN0YXR1c1xuICogLSBvd25lcklkOiBGaWx0ZXIgYnkgb3duZXIgKGFkbWluIG9ubHkpXG4gKiAtIGNyZWF0ZWRBZnRlcjogRmlsdGVyIGJ5IGNyZWF0aW9uIGRhdGUgKElTTyA4NjAxKVxuICogLSBjcmVhdGVkQmVmb3JlOiBGaWx0ZXIgYnkgY3JlYXRpb24gZGF0ZSAoSVNPIDg2MDEpXG4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBoYW5kbGVyKFxuICBldmVudDogQVBJR2F0ZXdheVByb3h5RXZlbnQsXG4gIGNvbnRleHQ6IENvbnRleHRcbik6IFByb21pc2U8QVBJR2F0ZXdheVByb3h5UmVzdWx0PiB7XG4gIGNvbnN0IHJlcXVlc3RJZCA9IGNvbnRleHQuYXdzUmVxdWVzdElkIHx8IHJhbmRvbVVVSUQoKTtcblxuICB0cnkge1xuICAgIGNvbnN0IGlzQWRtaW5FbmRwb2ludCA9IGlzQWRtaW5SZXF1ZXN0KGV2ZW50KTtcbiAgICBcbiAgICAvLyBBZG1pbiBlbmRwb2ludHMgcmVxdWlyZSBhZG1pbiBhdXRob3JpemF0aW9uXG4gICAgaWYgKGlzQWRtaW5FbmRwb2ludCkge1xuICAgICAgY29uc3QgYXV0aFJlc3VsdCA9IHJlcXVpcmVBZG1pbihldmVudCk7XG4gICAgICBpZiAoIWF1dGhSZXN1bHQuYXV0aG9yaXplZCkge1xuICAgICAgICByZXR1cm4gZXJyb3JSZXNwb25zZShcbiAgICAgICAgICA0MDMsXG4gICAgICAgICAgJ0ZPUkJJRERFTicsXG4gICAgICAgICAgYXV0aFJlc3VsdC5lcnJvciB8fCAnQWRtaW4gYWNjZXNzIHJlcXVpcmVkJyxcbiAgICAgICAgICByZXF1ZXN0SWRcbiAgICAgICAgKTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBHZXQgYXV0aCBjb250ZXh0IGZvciB1c2VyIGluZm9cbiAgICBjb25zdCBhdXRoQ29udGV4dCA9IGdldEF1dGhDb250ZXh0KGV2ZW50KTtcbiAgICBjb25zdCB1c2VySWQgPSBhdXRoQ29udGV4dC5lbWFpbCB8fCBhdXRoQ29udGV4dC51c2VySWQ7XG4gICAgY29uc3QgaXNBZG1pbiA9IGF1dGhDb250ZXh0LmlzQWRtaW4gJiYgaXNBZG1pbkVuZHBvaW50O1xuXG4gICAgLy8gTm9uLWFkbWluIHJlcXVlc3RzIHJlcXVpcmUgdXNlciBpZGVudGlmaWNhdGlvblxuICAgIGlmICghaXNBZG1pbiAmJiAhdXNlcklkKSB7XG4gICAgICByZXR1cm4gZXJyb3JSZXNwb25zZShcbiAgICAgICAgNDAxLFxuICAgICAgICAnVU5BVVRIT1JJWkVEJyxcbiAgICAgICAgJ1VzZXIgaWRlbnRpZmljYXRpb24gcmVxdWlyZWQnLFxuICAgICAgICByZXF1ZXN0SWRcbiAgICAgICk7XG4gICAgfVxuXG4gICAgLy8gUGFyc2UgcXVlcnkgcGFyYW1ldGVyc1xuICAgIGNvbnN0IHF1ZXJ5ID0gcGFyc2VRdWVyeVBhcmFtZXRlcnMoXG4gICAgICBldmVudC5xdWVyeVN0cmluZ1BhcmFtZXRlcnMgPz8gbnVsbCxcbiAgICAgIGlzQWRtaW4sXG4gICAgICB1c2VySWRcbiAgICApO1xuXG4gICAgLy8gRmV0Y2ggc2FuZGJveGVzIGZyb20gcmVwb3NpdG9yeSBiYXNlZCBvbiBxdWVyeVxuICAgIGxldCBzYW5kYm94ZXM7XG4gICAgaWYgKHF1ZXJ5Lm93bmVySWQgJiYgcXVlcnkuc3RhdHVzKSB7XG4gICAgICBzYW5kYm94ZXMgPSBhd2FpdCByZXBvc2l0b3J5LnF1ZXJ5U2FuZGJveGVzQnlPd25lcihxdWVyeS5vd25lcklkLCBxdWVyeS5zdGF0dXMpO1xuICAgIH0gZWxzZSBpZiAocXVlcnkub3duZXJJZCkge1xuICAgICAgc2FuZGJveGVzID0gYXdhaXQgcmVwb3NpdG9yeS5xdWVyeVNhbmRib3hlc0J5T3duZXIocXVlcnkub3duZXJJZCk7XG4gICAgfSBlbHNlIGlmIChxdWVyeS5zdGF0dXMpIHtcbiAgICAgIHNhbmRib3hlcyA9IGF3YWl0IHJlcG9zaXRvcnkucXVlcnlTYW5kYm94ZXNCeVN0YXR1cyhxdWVyeS5zdGF0dXMpO1xuICAgIH0gZWxzZSB7XG4gICAgICAvLyBGb3IgYWRtaW4gd2l0aG91dCBmaWx0ZXJzLCBxdWVyeSBhbGwgc3RhdHVzZXNcbiAgICAgIC8vIEluIHByb2R1Y3Rpb24sIHRoaXMgd291bGQgdXNlIHBhZ2luYXRpb25cbiAgICAgIGNvbnN0IGFsbFN0YXR1c2VzID0gT2JqZWN0LnZhbHVlcyhTYW5kYm94U3RhdHVzKTtcbiAgICAgIGNvbnN0IHJlc3VsdHMgPSBhd2FpdCBQcm9taXNlLmFsbChcbiAgICAgICAgYWxsU3RhdHVzZXMubWFwKHN0YXR1cyA9PiByZXBvc2l0b3J5LnF1ZXJ5U2FuZGJveGVzQnlTdGF0dXMoc3RhdHVzKSlcbiAgICAgICk7XG4gICAgICBzYW5kYm94ZXMgPSByZXN1bHRzLmZsYXQoKTtcbiAgICB9XG5cbiAgICAvLyBBcHBseSBhZGRpdGlvbmFsIGZpbHRlcmluZyB1c2luZyBpbnZlbnRvcnkgc2VydmljZVxuICAgIGNvbnN0IGludmVudG9yeSA9IHF1ZXJ5U2FuZGJveGVzKHNhbmRib3hlcywgcXVlcnkpO1xuXG4gICAgLy8gU2VyaWFsaXplIGRhdGVzIGZvciBKU09OIHJlc3BvbnNlXG4gICAgY29uc3QgcmVzcG9uc2U6IFNhbmRib3hJbnZlbnRvcnkgPSB7XG4gICAgICBzYW5kYm94ZXM6IGludmVudG9yeS5zYW5kYm94ZXMubWFwKHMgPT4gKHtcbiAgICAgICAgLi4ucyxcbiAgICAgICAgbGVhc2VFeHBpcmF0aW9uRGF0ZTogcy5sZWFzZUV4cGlyYXRpb25EYXRlLFxuICAgICAgICBjcmVhdGVkQXQ6IHMuY3JlYXRlZEF0LFxuICAgICAgfSkpLFxuICAgICAgdG90YWxDb3VudDogaW52ZW50b3J5LnRvdGFsQ291bnQsXG4gICAgfTtcblxuICAgIHJldHVybiBzdWNjZXNzUmVzcG9uc2UoMjAwLCByZXNwb25zZSk7XG5cbiAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICBjb25zb2xlLmVycm9yKCdJbnZlbnRvcnkgaGFuZGxlciBlcnJvcjonLCBlcnJvcik7XG4gICAgXG4gICAgcmV0dXJuIGVycm9yUmVzcG9uc2UoXG4gICAgICA1MDAsXG4gICAgICAnSU5URVJOQUxfRVJST1InLFxuICAgICAgJ0FuIHVuZXhwZWN0ZWQgZXJyb3Igb2NjdXJyZWQgd2hpbGUgcXVlcnlpbmcgc2FuZGJveGVzJyxcbiAgICAgIHJlcXVlc3RJZFxuICAgICk7XG4gIH1cbn1cbiJdfQ==