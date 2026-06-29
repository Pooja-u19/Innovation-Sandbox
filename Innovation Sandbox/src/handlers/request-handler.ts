/**
 * Lambda handler for sandbox request workflow
 * 
 * Endpoints:
 * - POST /requests - Submit new sandbox request
 * - GET /requests - List user's requests
 * - GET /admin/requests - List all pending requests (admin)
 * - POST /admin/requests/{id}/approve - Approve request (admin)
 * - POST /admin/requests/{id}/reject - Reject request (admin)
 * - POST /admin/requests/bulk-approve - Bulk approve (admin)
 */

import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { randomUUID } from 'crypto';
import { DynamoDBClient, PutItemCommand, QueryCommand, GetItemCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb';
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { RequestStatus, SandboxStatus } from '../types';
import { requireAdmin, requireAuth, getAuthContext } from './auth-utils';

const dynamodb = new DynamoDBClient({});
const lambdaClient = new LambdaClient({});

const REQUESTS_TABLE = process.env.REQUESTS_TABLE_NAME || 'SandboxRequests';
const SANDBOX_TABLE = process.env.SANDBOX_TABLE_NAME || 'SandboxState';
const ROLE_CREATOR_ARN = process.env.ROLE_CREATOR_ARN || '';
const AWS_ACCOUNT_ID = process.env.AWS_ACCOUNT_ID || '';

function response(statusCode: number, body: unknown): APIGatewayProxyResult {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
    body: JSON.stringify(body),
  };
}

function forbiddenResponse(message: string): APIGatewayProxyResult {
  return response(403, { error: message });
}

async function createRequest(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const body = JSON.parse(event.body || '{}');
  const requestId = randomUUID();
  const now = new Date().toISOString();

  const request = {
    requestId: { S: requestId },
    requesterId: { S: body.requesterId },
    requesterEmail: { S: body.requesterEmail },
    requesterName: { S: body.requesterName || body.requesterId },
    projectName: { S: body.projectName },
    projectDescription: { S: body.projectDescription || '' },
    budgetLimit: { N: String(body.budgetLimit) },
    leaseDurationDays: { N: String(body.leaseDurationDays) },
    justification: { S: body.justification || '' },
    status: { S: RequestStatus.PENDING },
    createdAt: { S: now },
    updatedAt: { S: now },
  };

  await dynamodb.send(new PutItemCommand({
    TableName: REQUESTS_TABLE,
    Item: request,
  }));

  return response(201, {
    requestId,
    status: RequestStatus.PENDING,
    message: 'Sandbox request submitted. An admin will review your request.',
  });
}

async function listUserRequests(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const requesterId = event.queryStringParameters?.requesterId;
  if (!requesterId) {
    return response(400, { error: 'requesterId is required' });
  }

  const result = await dynamodb.send(new QueryCommand({
    TableName: REQUESTS_TABLE,
    IndexName: 'RequesterIndex',
    KeyConditionExpression: 'requesterId = :rid',
    ExpressionAttributeValues: {
      ':rid': { S: requesterId },
    },
  }));

  const requests = (result.Items || []).map(item => ({
    requestId: item.requestId.S,
    projectName: item.projectName.S,
    budgetLimit: parseInt(item.budgetLimit.N || '0'),
    leaseDurationDays: parseInt(item.leaseDurationDays.N || '0'),
    status: item.status.S,
    sandboxId: item.sandboxId?.S,
    rejectionReason: item.rejectionReason?.S,
    createdAt: item.createdAt.S,
  }));

  return response(200, { requests });
}

async function listPendingRequests(): Promise<APIGatewayProxyResult> {
  const result = await dynamodb.send(new QueryCommand({
    TableName: REQUESTS_TABLE,
    IndexName: 'StatusIndex',
    KeyConditionExpression: '#status = :status',
    ExpressionAttributeNames: { '#status': 'status' },
    ExpressionAttributeValues: {
      ':status': { S: RequestStatus.PENDING },
    },
  }));

  const requests = (result.Items || []).map(item => ({
    requestId: item.requestId.S,
    requesterId: item.requesterId.S,
    requesterEmail: item.requesterEmail.S,
    requesterName: item.requesterName?.S,
    projectName: item.projectName.S,
    projectDescription: item.projectDescription?.S,
    budgetLimit: parseInt(item.budgetLimit.N || '0'),
    leaseDurationDays: parseInt(item.leaseDurationDays.N || '0'),
    justification: item.justification?.S,
    status: item.status.S,
    createdAt: item.createdAt.S,
  }));

  return response(200, { requests, totalCount: requests.length });
}

async function approveRequest(
  requestId: string, 
  adminEmail: string,
  budgetOverride?: number,
  durationOverride?: number
): Promise<{ success: boolean; sandboxId?: string; error?: string }> {
  // Get the request
  const getResult = await dynamodb.send(new GetItemCommand({
    TableName: REQUESTS_TABLE,
    Key: { requestId: { S: requestId } },
  }));

  if (!getResult.Item) {
    return { success: false, error: 'Request not found' };
  }

  if (getResult.Item.status.S !== RequestStatus.PENDING) {
    return { success: false, error: 'Request already processed' };
  }

  const now = new Date();
  const sandboxId = randomUUID();
  const requesterEmail = getResult.Item.requesterEmail.S || '';
  const projectName = getResult.Item.projectName.S || '';
  // Use overrides if provided, otherwise use original request values
  const budgetLimit = budgetOverride ?? parseInt(getResult.Item.budgetLimit.N || '100');
  const leaseDurationDays = durationOverride ?? parseInt(getResult.Item.leaseDurationDays.N || '30');
  
  // Calculate lease expiration
  const leaseExpiration = new Date(now);
  leaseExpiration.setDate(leaseExpiration.getDate() + leaseDurationDays);

  // Create sandbox IAM role
  let accessUrl = '';
  if (ROLE_CREATOR_ARN) {
    try {
      const roleResponse = await lambdaClient.send(new InvokeCommand({
        FunctionName: ROLE_CREATOR_ARN,
        Payload: JSON.stringify({
          action: 'CREATE',
          sandboxId,
          ownerEmail: requesterEmail,
          accountId: AWS_ACCOUNT_ID,
        }),
      }));
      const roleResult = JSON.parse(new TextDecoder().decode(roleResponse.Payload));
      if (roleResult.success) {
        accessUrl = roleResult.consoleUrl || '';
      }
    } catch (err) {
      console.error('Failed to create sandbox role:', err);
    }
  }

  // Create sandbox record
  await dynamodb.send(new PutItemCommand({
    TableName: SANDBOX_TABLE,
    Item: {
      sandboxId: { S: sandboxId },
      accountId: { S: AWS_ACCOUNT_ID },
      ownerId: { S: requesterEmail },
      ownerEmail: { S: requesterEmail },
      projectName: { S: projectName },
      budgetLimit: { N: String(budgetLimit) },
      currentSpend: { N: '0' },
      leaseExpirationDate: { S: leaseExpiration.toISOString() },
      status: { S: SandboxStatus.ACTIVE },
      guardrailPolicyIds: { L: [] },
      extensionCount: { N: '0' },
      createdAt: { S: now.toISOString() },
      updatedAt: { S: now.toISOString() },
    },
  }));

  // Update request status
  await dynamodb.send(new UpdateItemCommand({
    TableName: REQUESTS_TABLE,
    Key: { requestId: { S: requestId } },
    UpdateExpression: 'SET #status = :status, reviewedBy = :reviewer, reviewedAt = :reviewedAt, sandboxId = :sandboxId, updatedAt = :updatedAt',
    ExpressionAttributeNames: { '#status': 'status' },
    ExpressionAttributeValues: {
      ':status': { S: RequestStatus.APPROVED },
      ':reviewer': { S: adminEmail },
      ':reviewedAt': { S: now.toISOString() },
      ':sandboxId': { S: sandboxId },
      ':updatedAt': { S: now.toISOString() },
    },
  }));

  return { success: true, sandboxId };
}

async function rejectRequest(requestId: string, adminEmail: string, reason: string): Promise<{ success: boolean; error?: string }> {
  const getResult = await dynamodb.send(new GetItemCommand({
    TableName: REQUESTS_TABLE,
    Key: { requestId: { S: requestId } },
  }));

  if (!getResult.Item) {
    return { success: false, error: 'Request not found' };
  }

  if (getResult.Item.status.S !== RequestStatus.PENDING) {
    return { success: false, error: 'Request already processed' };
  }

  const now = new Date().toISOString();
  await dynamodb.send(new UpdateItemCommand({
    TableName: REQUESTS_TABLE,
    Key: { requestId: { S: requestId } },
    UpdateExpression: 'SET #status = :status, reviewedBy = :reviewer, reviewedAt = :reviewedAt, rejectionReason = :reason, updatedAt = :updatedAt',
    ExpressionAttributeNames: { '#status': 'status' },
    ExpressionAttributeValues: {
      ':status': { S: RequestStatus.REJECTED },
      ':reviewer': { S: adminEmail },
      ':reviewedAt': { S: now },
      ':reason': { S: reason },
      ':updatedAt': { S: now },
    },
  }));

  return { success: true };
}

export async function handler(
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> {
  const path = event.path;
  const method = event.httpMethod;

  try {
    // Check if this is an admin endpoint
    const isAdminEndpoint = path.startsWith('/admin/');
    
    if (isAdminEndpoint) {
      // Admin endpoints require admin authorization
      const authResult = requireAdmin(event);
      if (!authResult.authorized) {
        return forbiddenResponse(authResult.error || 'Admin access required');
      }
    }

    // Get auth context for user info
    const authContext = getAuthContext(event);

    // POST /requests - Submit new request
    if (method === 'POST' && path === '/requests') {
      return await createRequest(event);
    }

    // GET /requests - List user's requests
    if (method === 'GET' && path === '/requests') {
      return await listUserRequests(event);
    }

    // GET /admin/requests - List pending requests (admin only)
    if (method === 'GET' && path === '/admin/requests') {
      return await listPendingRequests();
    }

    // POST /admin/requests/{id}/approve (admin only)
    if (method === 'POST' && path.match(/\/admin\/requests\/[^/]+\/approve/)) {
      const requestId = event.pathParameters?.id || '';
      // Use authenticated admin's email instead of query param
      const adminEmail = authContext.email || 'admin';
      const body = JSON.parse(event.body || '{}');
      const budgetOverride = body.budgetLimit ? Number(body.budgetLimit) : undefined;
      const durationOverride = body.leaseDurationDays ? Number(body.leaseDurationDays) : undefined;
      const result = await approveRequest(requestId, adminEmail, budgetOverride, durationOverride);
      if (!result.success) {
        return response(400, { error: result.error });
      }
      return response(200, { message: 'Request approved', sandboxId: result.sandboxId });
    }

    // POST /admin/requests/{id}/reject (admin only)
    if (method === 'POST' && path.match(/\/admin\/requests\/[^/]+\/reject/)) {
      const requestId = event.pathParameters?.id || '';
      const body = JSON.parse(event.body || '{}');
      // Use authenticated admin's email instead of query param
      const adminEmail = authContext.email || 'admin';
      const result = await rejectRequest(requestId, adminEmail, body.reason || 'No reason provided');
      if (!result.success) {
        return response(400, { error: result.error });
      }
      return response(200, { message: 'Request rejected' });
    }

    // POST /admin/requests/bulk-approve (admin only)
    if (method === 'POST' && path === '/admin/requests/bulk-approve') {
      const body = JSON.parse(event.body || '{}');
      const requestIds: string[] = body.requestIds || [];
      // Use authenticated admin's email instead of body param
      const adminEmail = authContext.email || 'admin';
      
      const results = await Promise.all(
        requestIds.map(id => approveRequest(id, adminEmail))
      );
      
      const approved = results.filter(r => r.success).length;
      const failed = results.filter(r => !r.success).length;
      
      return response(200, {
        message: `Bulk approval complete: ${approved} approved, ${failed} failed`,
        results: results.map((r, i) => ({ requestId: requestIds[i], ...r })),
      });
    }

    return response(404, { error: 'Not found' });

  } catch (error) {
    console.error('Request handler error:', error);
    return response(500, { error: 'Internal server error' });
  }
}
