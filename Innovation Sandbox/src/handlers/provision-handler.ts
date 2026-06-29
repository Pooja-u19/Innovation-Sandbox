/**
 * Lambda handler for POST /sandboxes - Sandbox Provisioning
 * 
 * Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1
 */

import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { randomUUID } from 'crypto';
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { DynamoDBSandboxRepository } from '../dynamodb-repository';
import { provisionSandbox } from '../provisioning';
import { ProvisionRequest, ErrorResponse, SandboxStatus } from '../types';

// Initialize clients (will be reused across Lambda invocations)
const repository = new DynamoDBSandboxRepository();
const lambdaClient = new LambdaClient({});

const ROLE_CREATOR_ARN = process.env.ROLE_CREATOR_ARN || '';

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
 * Parses and validates the request body
 */
function parseRequestBody(body: string | null): ProvisionRequest | null {
  if (!body) return null;
  
  try {
    const parsed = JSON.parse(body);
    return {
      requesterId: parsed.requesterId,
      requesterEmail: parsed.requesterEmail,
      projectName: parsed.projectName,
      budgetLimit: parsed.budgetLimit,
      leaseDurationDays: parsed.leaseDurationDays,
    };
  } catch {
    return null;
  }
}

/**
 * Lambda handler for sandbox provisioning
 * 
 * Workflow:
 * 1. Parse and validate request body
 * 2. Call provisionSandbox service
 * 3. Save to DynamoDB
 * 4. Return ProvisionResult
 * 
 * Note: AWS Organizations integration (create account, move to OU) and
 * AWS Budget configuration are handled asynchronously via Step Functions
 * or EventBridge in production. This handler creates the initial record.
 */
export async function handler(
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> {
  const requestId = context.awsRequestId || randomUUID();

  try {
    // Step 1: Parse request body
    const request = parseRequestBody(event.body);
    if (!request) {
      return errorResponse(
        400,
        'INVALID_REQUEST',
        'Request body is missing or invalid JSON',
        requestId
      );
    }

    // Step 2: Call provisionSandbox service (includes validation)
    const provisioningResult = provisionSandbox(request);

    if (!provisioningResult.success) {
      return errorResponse(
        400,
        'VALIDATION_ERROR',
        'Request validation failed',
        requestId,
        provisioningResult.validation.errors
      );
    }

    const { result } = provisioningResult;

    // Step 3: Create sandbox IAM role
    let accessUrl = result.accessUrl;
    let roleArn = '';
    
    if (ROLE_CREATOR_ARN) {
      try {
        const roleResponse = await lambdaClient.send(new InvokeCommand({
          FunctionName: ROLE_CREATOR_ARN,
          Payload: JSON.stringify({
            action: 'CREATE',
            sandboxId: result.sandboxId,
            ownerEmail: request.requesterEmail,
            accountId: process.env.AWS_ACCOUNT_ID,
          }),
        }));
        
        const roleResult = JSON.parse(new TextDecoder().decode(roleResponse.Payload));
        if (roleResult.success) {
          accessUrl = roleResult.consoleUrl;
          roleArn = roleResult.roleArn;
          // Update configuration with real role info
          result.configuration.accountId = process.env.AWS_ACCOUNT_ID || result.configuration.accountId;
        }
      } catch (roleError) {
        console.error('Failed to create sandbox role:', roleError);
        // Continue without role - sandbox will be in limited mode
      }
    }

    // Step 4: Save to DynamoDB
    await repository.saveSandbox(result.configuration);

    // Step 5: Return ProvisionResult
    return successResponse(201, {
      sandboxId: result.sandboxId,
      accountId: result.configuration.accountId,
      status: result.status,
      accessUrl,
      roleArn,
      message: 'Sandbox provisioned successfully. Click the access URL to switch to your sandbox role.',
    });

  } catch (error) {
    console.error('Provision handler error:', error);
    
    return errorResponse(
      500,
      'INTERNAL_ERROR',
      'An unexpected error occurred while provisioning the sandbox',
      requestId
    );
  }
}
