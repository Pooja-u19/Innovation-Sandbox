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
export function getAuthContext(event: APIGatewayProxyEvent): AuthContext {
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
  let groups: string[] = [];
  
  if (typeof groupsClaim === 'string') {
    // Groups come as comma-separated string or JSON array
    try {
      groups = JSON.parse(groupsClaim);
    } catch {
      groups = groupsClaim.split(',').map(g => g.trim());
    }
  } else if (Array.isArray(groupsClaim)) {
    groups = groupsClaim;
  }

  const email = (claims.email as string) || '';
  const userId = (claims.sub as string) || email;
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
export function requireAdmin(event: APIGatewayProxyEvent): { authorized: boolean; context: AuthContext; error?: string } {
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
export function requireAuth(event: APIGatewayProxyEvent): { authorized: boolean; context: AuthContext; error?: string } {
  const context = getAuthContext(event);
  
  if (!context.isAuthenticated) {
    return { authorized: false, context, error: 'Authentication required' };
  }
  
  return { authorized: true, context };
}
