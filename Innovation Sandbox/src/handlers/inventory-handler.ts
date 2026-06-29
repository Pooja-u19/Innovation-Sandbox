/**
 * Lambda handler for GET /sandboxes and GET /admin/sandboxes - Inventory Service
 * 
 * Requirements: 6.1, 6.2, 6.4
 */

import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { randomUUID } from 'crypto';
import { DynamoDBSandboxRepository } from '../dynamodb-repository';
import { querySandboxes } from '../inventory';
import { SandboxQuery, SandboxStatus, ErrorResponse, SandboxInventory } from '../types';
import { requireAdmin, requireAuth, getAuthContext } from './auth-utils';

// Initialize repository (will be reused across Lambda invocations)
const repository = new DynamoDBSandboxRepository();

/**
 * Response helper for successful responses
 */
function successResponse(statusCode: number, body: unknown): APIGatewayProxyResult {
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
function errorResponse(
  statusCode: number,
  code: string,
  message: string,
  requestId: string,
  details?: Record<string, string>
): APIGatewayProxyResult {
  const error: ErrorResponse = {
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
function parseQueryParameters(
  params: Record<string, string | undefined> | null,
  isAdmin: boolean,
  userId?: string
): SandboxQuery {
  const query: SandboxQuery = {};

  if (!params) {
    // For non-admin, filter by user's own sandboxes
    if (!isAdmin && userId) {
      query.ownerId = userId;
    }
    return query;
  }

  // Parse status filter
  if (params.status && Object.values(SandboxStatus).includes(params.status as SandboxStatus)) {
    query.status = params.status as SandboxStatus;
  }

  // Parse ownerId filter (admin only can query other users)
  if (isAdmin && params.ownerId) {
    query.ownerId = params.ownerId;
  } else if (!isAdmin && userId) {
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
function isAdminRequest(event: APIGatewayProxyEvent): boolean {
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
export async function handler(
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> {
  const requestId = context.awsRequestId || randomUUID();

  try {
    const isAdminEndpoint = isAdminRequest(event);
    
    // Admin endpoints require admin authorization
    if (isAdminEndpoint) {
      const authResult = requireAdmin(event);
      if (!authResult.authorized) {
        return errorResponse(
          403,
          'FORBIDDEN',
          authResult.error || 'Admin access required',
          requestId
        );
      }
    }

    // Get auth context for user info
    const authContext = getAuthContext(event);
    const userId = authContext.email || authContext.userId;
    const isAdmin = authContext.isAdmin && isAdminEndpoint;

    // Non-admin requests require user identification
    if (!isAdmin && !userId) {
      return errorResponse(
        401,
        'UNAUTHORIZED',
        'User identification required',
        requestId
      );
    }

    // Parse query parameters
    const query = parseQueryParameters(
      event.queryStringParameters ?? null,
      isAdmin,
      userId
    );

    // Fetch sandboxes from repository based on query
    let sandboxes;
    if (query.ownerId && query.status) {
      sandboxes = await repository.querySandboxesByOwner(query.ownerId, query.status);
    } else if (query.ownerId) {
      sandboxes = await repository.querySandboxesByOwner(query.ownerId);
    } else if (query.status) {
      sandboxes = await repository.querySandboxesByStatus(query.status);
    } else {
      // For admin without filters, query all statuses
      // In production, this would use pagination
      const allStatuses = Object.values(SandboxStatus);
      const results = await Promise.all(
        allStatuses.map(status => repository.querySandboxesByStatus(status))
      );
      sandboxes = results.flat();
    }

    // Apply additional filtering using inventory service
    const inventory = querySandboxes(sandboxes, query);

    // Serialize dates for JSON response
    const response: SandboxInventory = {
      sandboxes: inventory.sandboxes.map(s => ({
        ...s,
        leaseExpirationDate: s.leaseExpirationDate,
        createdAt: s.createdAt,
      })),
      totalCount: inventory.totalCount,
    };

    return successResponse(200, response);

  } catch (error) {
    console.error('Inventory handler error:', error);
    
    return errorResponse(
      500,
      'INTERNAL_ERROR',
      'An unexpected error occurred while querying sandboxes',
      requestId
    );
  }
}
