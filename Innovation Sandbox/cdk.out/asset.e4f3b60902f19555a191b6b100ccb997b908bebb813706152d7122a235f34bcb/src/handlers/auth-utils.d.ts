/**
 * Authentication and authorization utilities for Lambda handlers
 */
import { APIGatewayProxyEvent } from 'aws-lambda';
export interface AuthContext {
    userId: string;
    email: string;
    groups: string[];
    isAdmin: boolean;
    isAuthenticated: boolean;
}
/**
 * Extract authentication context from API Gateway event
 * Works with Cognito User Pools authorizer
 */
export declare function getAuthContext(event: APIGatewayProxyEvent): AuthContext;
/**
 * Check if the request is from an admin user
 */
export declare function requireAdmin(event: APIGatewayProxyEvent): {
    authorized: boolean;
    context: AuthContext;
    error?: string;
};
/**
 * Check if the request is authenticated
 */
export declare function requireAuth(event: APIGatewayProxyEvent): {
    authorized: boolean;
    context: AuthContext;
    error?: string;
};
