/**
 * Lambda handler for POST /sandboxes/{id}/extend - Lease Extension
 * 
 * Requirements: 5.1, 5.2, 5.3, 5.4
 */

import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { randomUUID } from 'crypto';
import { DynamoDBSandboxRepository } from '../dynamodb-repository';
import { extendLease } from '../lease';
import { ErrorResponse, SandboxConfiguration } from '../types';
import { getAuthContext } from './auth-utils';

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
 * Extension request body
 */
interface ExtensionRequest {
  extensionDays: number;
}

/**
 * Parses and validates the request body
 */
function parseRequestBody(body: string | null): ExtensionRequest | null {
  if (!body) return null;
  
  try {
    const parsed = JSON.parse(body);
    if (typeof parsed.extensionDays !== 'number' || parsed.extensionDays <= 0) {
      return null;
    }
    return {
      extensionDays: parsed.extensionDays,
    };
  } catch {
    return null;
  }
}

/**
 * Extracts sandbox ID from path parameters
 */
function extractSandboxId(event: APIGatewayProxyEvent): string | undefined {
  return event.pathParameters?.id;
}



/**
 * Logs extension event for audit purposes
 * Requirements: 5.4
 */
function logExtensionEvent(
  sandboxId: string,
  originalExpiration: Date,
  newExpiration: Date,
  extensionDays: number,
  requestId: string
): void {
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
export async function handler(
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> {
  const requestId = context.awsRequestId || randomUUID();

  try {
    // Step 1: Extract sandbox ID
    const sandboxId = extractSandboxId(event);
    if (!sandboxId) {
      return errorResponse(
        400,
        'INVALID_REQUEST',
        'Sandbox ID is required',
        requestId
      );
    }

    // Step 2: Parse request body
    const request = parseRequestBody(event.body);
    if (!request) {
      return errorResponse(
        400,
        'INVALID_REQUEST',
        'Request body must contain extensionDays as a positive number',
        requestId
      );
    }

    // Step 3: Retrieve sandbox from DynamoDB
    const sandbox = await repository.getSandbox(sandboxId);
    if (!sandbox) {
      return errorResponse(
        404,
        'NOT_FOUND',
        `Sandbox not found: ${sandboxId}`,
        requestId
      );
    }

    // Step 4: Verify ownership using Cognito auth context
    const authContext = getAuthContext(event);
    const currentUser = authContext.email || authContext.userId;
    
    // User must be authenticated
    if (!authContext.isAuthenticated || !currentUser) {
      return errorResponse(
        401,
        'UNAUTHORIZED',
        'Authentication required',
        requestId
      );
    }
    
    // User can only extend their own sandbox (check both ownerId and ownerEmail)
    if (sandbox.ownerId !== currentUser && sandbox.ownerEmail !== currentUser) {
      return errorResponse(
        403,
        'FORBIDDEN',
        'You do not have permission to extend this sandbox',
        requestId
      );
    }

    // Step 5: Call extendLease service
    const originalExpiration = sandbox.leaseExpirationDate;
    const extensionResult = extendLease(sandbox, request.extensionDays);

    if (!extensionResult.success) {
      return errorResponse(
        400,
        'EXTENSION_REJECTED',
        extensionResult.error,
        requestId
      );
    }

    const updatedConfig = extensionResult.configuration;

    // Step 6: Update DynamoDB
    await repository.updateSandbox(sandboxId, {
      leaseExpirationDate: updatedConfig.leaseExpirationDate,
      extensionCount: updatedConfig.extensionCount,
      updatedAt: updatedConfig.updatedAt,
    });

    // Step 7: Log extension event (Requirements: 5.4)
    logExtensionEvent(
      sandboxId,
      originalExpiration,
      updatedConfig.leaseExpirationDate,
      request.extensionDays,
      requestId
    );

    // Step 8: Return updated configuration
    return successResponse(200, {
      sandboxId: updatedConfig.sandboxId,
      leaseExpirationDate: updatedConfig.leaseExpirationDate.toISOString(),
      extensionCount: updatedConfig.extensionCount,
      message: `Lease extended by ${request.extensionDays} days`,
    });

  } catch (error) {
    console.error('Extension handler error:', error);
    
    return errorResponse(
      500,
      'INTERNAL_ERROR',
      'An unexpected error occurred while extending the lease',
      requestId
    );
  }
}
