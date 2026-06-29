"use strict";
/**
 * Authentication and authorization utilities for Lambda handlers
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAuthContext = getAuthContext;
exports.requireAdmin = requireAdmin;
exports.requireAuth = requireAuth;
/**
 * Extract authentication context from API Gateway event
 * Works with Cognito User Pools authorizer
 */
function getAuthContext(event) {
    const claims = event.requestContext.authorizer?.claims;
    if (!claims) {
        return {
            userId: '',
            email: '',
            groups: [],
            isAdmin: false,
            isAuthenticated: false,
        };
    }
    // Extract groups from Cognito claims
    const groupsClaim = claims['cognito:groups'];
    let groups = [];
    if (typeof groupsClaim === 'string') {
        // Groups come as comma-separated string or JSON array
        try {
            groups = JSON.parse(groupsClaim);
        }
        catch {
            groups = groupsClaim.split(',').map(g => g.trim());
        }
    }
    else if (Array.isArray(groupsClaim)) {
        groups = groupsClaim;
    }
    const email = claims.email || '';
    const userId = claims.sub || email;
    const isAdmin = groups.includes('admins') || groups.includes('Admins');
    return {
        userId,
        email,
        groups,
        isAdmin,
        isAuthenticated: true,
    };
}
/**
 * Check if the request is from an admin user
 */
function requireAdmin(event) {
    const context = getAuthContext(event);
    if (!context.isAuthenticated) {
        return { authorized: false, context, error: 'Authentication required' };
    }
    if (!context.isAdmin) {
        return { authorized: false, context, error: 'Admin access required' };
    }
    return { authorized: true, context };
}
/**
 * Check if the request is authenticated
 */
function requireAuth(event) {
    const context = getAuthContext(event);
    if (!context.isAuthenticated) {
        return { authorized: false, context, error: 'Authentication required' };
    }
    return { authorized: true, context };
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYXV0aC11dGlscy5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uL3NyYy9oYW5kbGVycy9hdXRoLXV0aWxzLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7QUFBQTs7R0FFRzs7QUFnQkgsd0NBdUNDO0FBS0Qsb0NBWUM7QUFLRCxrQ0FRQztBQXpFRDs7O0dBR0c7QUFDSCxTQUFnQixjQUFjLENBQUMsS0FBMkI7SUFDeEQsTUFBTSxNQUFNLEdBQUcsS0FBSyxDQUFDLGNBQWMsQ0FBQyxVQUFVLEVBQUUsTUFBTSxDQUFDO0lBRXZELElBQUksQ0FBQyxNQUFNLEVBQUUsQ0FBQztRQUNaLE9BQU87WUFDTCxNQUFNLEVBQUUsRUFBRTtZQUNWLEtBQUssRUFBRSxFQUFFO1lBQ1QsTUFBTSxFQUFFLEVBQUU7WUFDVixPQUFPLEVBQUUsS0FBSztZQUNkLGVBQWUsRUFBRSxLQUFLO1NBQ3ZCLENBQUM7SUFDSixDQUFDO0lBRUQscUNBQXFDO0lBQ3JDLE1BQU0sV0FBVyxHQUFHLE1BQU0sQ0FBQyxnQkFBZ0IsQ0FBQyxDQUFDO0lBQzdDLElBQUksTUFBTSxHQUFhLEVBQUUsQ0FBQztJQUUxQixJQUFJLE9BQU8sV0FBVyxLQUFLLFFBQVEsRUFBRSxDQUFDO1FBQ3BDLHNEQUFzRDtRQUN0RCxJQUFJLENBQUM7WUFDSCxNQUFNLEdBQUcsSUFBSSxDQUFDLEtBQUssQ0FBQyxXQUFXLENBQUMsQ0FBQztRQUNuQyxDQUFDO1FBQUMsTUFBTSxDQUFDO1lBQ1AsTUFBTSxHQUFHLFdBQVcsQ0FBQyxLQUFLLENBQUMsR0FBRyxDQUFDLENBQUMsR0FBRyxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUMsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDLENBQUM7UUFDckQsQ0FBQztJQUNILENBQUM7U0FBTSxJQUFJLEtBQUssQ0FBQyxPQUFPLENBQUMsV0FBVyxDQUFDLEVBQUUsQ0FBQztRQUN0QyxNQUFNLEdBQUcsV0FBVyxDQUFDO0lBQ3ZCLENBQUM7SUFFRCxNQUFNLEtBQUssR0FBSSxNQUFNLENBQUMsS0FBZ0IsSUFBSSxFQUFFLENBQUM7SUFDN0MsTUFBTSxNQUFNLEdBQUksTUFBTSxDQUFDLEdBQWMsSUFBSSxLQUFLLENBQUM7SUFDL0MsTUFBTSxPQUFPLEdBQUcsTUFBTSxDQUFDLFFBQVEsQ0FBQyxRQUFRLENBQUMsSUFBSSxNQUFNLENBQUMsUUFBUSxDQUFDLFFBQVEsQ0FBQyxDQUFDO0lBRXZFLE9BQU87UUFDTCxNQUFNO1FBQ04sS0FBSztRQUNMLE1BQU07UUFDTixPQUFPO1FBQ1AsZUFBZSxFQUFFLElBQUk7S0FDdEIsQ0FBQztBQUNKLENBQUM7QUFFRDs7R0FFRztBQUNILFNBQWdCLFlBQVksQ0FBQyxLQUEyQjtJQUN0RCxNQUFNLE9BQU8sR0FBRyxjQUFjLENBQUMsS0FBSyxDQUFDLENBQUM7SUFFdEMsSUFBSSxDQUFDLE9BQU8sQ0FBQyxlQUFlLEVBQUUsQ0FBQztRQUM3QixPQUFPLEVBQUUsVUFBVSxFQUFFLEtBQUssRUFBRSxPQUFPLEVBQUUsS0FBSyxFQUFFLHlCQUF5QixFQUFFLENBQUM7SUFDMUUsQ0FBQztJQUVELElBQUksQ0FBQyxPQUFPLENBQUMsT0FBTyxFQUFFLENBQUM7UUFDckIsT0FBTyxFQUFFLFVBQVUsRUFBRSxLQUFLLEVBQUUsT0FBTyxFQUFFLEtBQUssRUFBRSx1QkFBdUIsRUFBRSxDQUFDO0lBQ3hFLENBQUM7SUFFRCxPQUFPLEVBQUUsVUFBVSxFQUFFLElBQUksRUFBRSxPQUFPLEVBQUUsQ0FBQztBQUN2QyxDQUFDO0FBRUQ7O0dBRUc7QUFDSCxTQUFnQixXQUFXLENBQUMsS0FBMkI7SUFDckQsTUFBTSxPQUFPLEdBQUcsY0FBYyxDQUFDLEtBQUssQ0FBQyxDQUFDO0lBRXRDLElBQUksQ0FBQyxPQUFPLENBQUMsZUFBZSxFQUFFLENBQUM7UUFDN0IsT0FBTyxFQUFFLFVBQVUsRUFBRSxLQUFLLEVBQUUsT0FBTyxFQUFFLEtBQUssRUFBRSx5QkFBeUIsRUFBRSxDQUFDO0lBQzFFLENBQUM7SUFFRCxPQUFPLEVBQUUsVUFBVSxFQUFFLElBQUksRUFBRSxPQUFPLEVBQUUsQ0FBQztBQUN2QyxDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBBdXRoZW50aWNhdGlvbiBhbmQgYXV0aG9yaXphdGlvbiB1dGlsaXRpZXMgZm9yIExhbWJkYSBoYW5kbGVyc1xuICovXG5cbmltcG9ydCB7IEFQSUdhdGV3YXlQcm94eUV2ZW50IH0gZnJvbSAnYXdzLWxhbWJkYSc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgQXV0aENvbnRleHQge1xuICB1c2VySWQ6IHN0cmluZztcbiAgZW1haWw6IHN0cmluZztcbiAgZ3JvdXBzOiBzdHJpbmdbXTtcbiAgaXNBZG1pbjogYm9vbGVhbjtcbiAgaXNBdXRoZW50aWNhdGVkOiBib29sZWFuO1xufVxuXG4vKipcbiAqIEV4dHJhY3QgYXV0aGVudGljYXRpb24gY29udGV4dCBmcm9tIEFQSSBHYXRld2F5IGV2ZW50XG4gKiBXb3JrcyB3aXRoIENvZ25pdG8gVXNlciBQb29scyBhdXRob3JpemVyXG4gKi9cbmV4cG9ydCBmdW5jdGlvbiBnZXRBdXRoQ29udGV4dChldmVudDogQVBJR2F0ZXdheVByb3h5RXZlbnQpOiBBdXRoQ29udGV4dCB7XG4gIGNvbnN0IGNsYWltcyA9IGV2ZW50LnJlcXVlc3RDb250ZXh0LmF1dGhvcml6ZXI/LmNsYWltcztcbiAgXG4gIGlmICghY2xhaW1zKSB7XG4gICAgcmV0dXJuIHtcbiAgICAgIHVzZXJJZDogJycsXG4gICAgICBlbWFpbDogJycsXG4gICAgICBncm91cHM6IFtdLFxuICAgICAgaXNBZG1pbjogZmFsc2UsXG4gICAgICBpc0F1dGhlbnRpY2F0ZWQ6IGZhbHNlLFxuICAgIH07XG4gIH1cblxuICAvLyBFeHRyYWN0IGdyb3VwcyBmcm9tIENvZ25pdG8gY2xhaW1zXG4gIGNvbnN0IGdyb3Vwc0NsYWltID0gY2xhaW1zWydjb2duaXRvOmdyb3VwcyddO1xuICBsZXQgZ3JvdXBzOiBzdHJpbmdbXSA9IFtdO1xuICBcbiAgaWYgKHR5cGVvZiBncm91cHNDbGFpbSA9PT0gJ3N0cmluZycpIHtcbiAgICAvLyBHcm91cHMgY29tZSBhcyBjb21tYS1zZXBhcmF0ZWQgc3RyaW5nIG9yIEpTT04gYXJyYXlcbiAgICB0cnkge1xuICAgICAgZ3JvdXBzID0gSlNPTi5wYXJzZShncm91cHNDbGFpbSk7XG4gICAgfSBjYXRjaCB7XG4gICAgICBncm91cHMgPSBncm91cHNDbGFpbS5zcGxpdCgnLCcpLm1hcChnID0+IGcudHJpbSgpKTtcbiAgICB9XG4gIH0gZWxzZSBpZiAoQXJyYXkuaXNBcnJheShncm91cHNDbGFpbSkpIHtcbiAgICBncm91cHMgPSBncm91cHNDbGFpbTtcbiAgfVxuXG4gIGNvbnN0IGVtYWlsID0gKGNsYWltcy5lbWFpbCBhcyBzdHJpbmcpIHx8ICcnO1xuICBjb25zdCB1c2VySWQgPSAoY2xhaW1zLnN1YiBhcyBzdHJpbmcpIHx8IGVtYWlsO1xuICBjb25zdCBpc0FkbWluID0gZ3JvdXBzLmluY2x1ZGVzKCdhZG1pbnMnKSB8fCBncm91cHMuaW5jbHVkZXMoJ0FkbWlucycpO1xuXG4gIHJldHVybiB7XG4gICAgdXNlcklkLFxuICAgIGVtYWlsLFxuICAgIGdyb3VwcyxcbiAgICBpc0FkbWluLFxuICAgIGlzQXV0aGVudGljYXRlZDogdHJ1ZSxcbiAgfTtcbn1cblxuLyoqXG4gKiBDaGVjayBpZiB0aGUgcmVxdWVzdCBpcyBmcm9tIGFuIGFkbWluIHVzZXJcbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHJlcXVpcmVBZG1pbihldmVudDogQVBJR2F0ZXdheVByb3h5RXZlbnQpOiB7IGF1dGhvcml6ZWQ6IGJvb2xlYW47IGNvbnRleHQ6IEF1dGhDb250ZXh0OyBlcnJvcj86IHN0cmluZyB9IHtcbiAgY29uc3QgY29udGV4dCA9IGdldEF1dGhDb250ZXh0KGV2ZW50KTtcbiAgXG4gIGlmICghY29udGV4dC5pc0F1dGhlbnRpY2F0ZWQpIHtcbiAgICByZXR1cm4geyBhdXRob3JpemVkOiBmYWxzZSwgY29udGV4dCwgZXJyb3I6ICdBdXRoZW50aWNhdGlvbiByZXF1aXJlZCcgfTtcbiAgfVxuICBcbiAgaWYgKCFjb250ZXh0LmlzQWRtaW4pIHtcbiAgICByZXR1cm4geyBhdXRob3JpemVkOiBmYWxzZSwgY29udGV4dCwgZXJyb3I6ICdBZG1pbiBhY2Nlc3MgcmVxdWlyZWQnIH07XG4gIH1cbiAgXG4gIHJldHVybiB7IGF1dGhvcml6ZWQ6IHRydWUsIGNvbnRleHQgfTtcbn1cblxuLyoqXG4gKiBDaGVjayBpZiB0aGUgcmVxdWVzdCBpcyBhdXRoZW50aWNhdGVkXG4gKi9cbmV4cG9ydCBmdW5jdGlvbiByZXF1aXJlQXV0aChldmVudDogQVBJR2F0ZXdheVByb3h5RXZlbnQpOiB7IGF1dGhvcml6ZWQ6IGJvb2xlYW47IGNvbnRleHQ6IEF1dGhDb250ZXh0OyBlcnJvcj86IHN0cmluZyB9IHtcbiAgY29uc3QgY29udGV4dCA9IGdldEF1dGhDb250ZXh0KGV2ZW50KTtcbiAgXG4gIGlmICghY29udGV4dC5pc0F1dGhlbnRpY2F0ZWQpIHtcbiAgICByZXR1cm4geyBhdXRob3JpemVkOiBmYWxzZSwgY29udGV4dCwgZXJyb3I6ICdBdXRoZW50aWNhdGlvbiByZXF1aXJlZCcgfTtcbiAgfVxuICBcbiAgcmV0dXJuIHsgYXV0aG9yaXplZDogdHJ1ZSwgY29udGV4dCB9O1xufVxuIl19