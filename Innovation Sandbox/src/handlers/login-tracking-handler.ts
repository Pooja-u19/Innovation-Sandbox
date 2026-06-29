/**
 * Lambda handler for Login Tracking
 * Records user login events
 * 
 * Endpoints:
 * - POST /login-event - Record a login event
 * - GET /admin/logins - Get login history (admin)
 */

import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, ScanCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { requireAdmin, getAuthContext } from './auth-utils';

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

const LOGINS_TABLE = process.env.LOGINS_TABLE_NAME || 'UserLogins';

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

interface LoginEvent {
  id: string;
  userId: string;
  userEmail: string;
  loginAt: string;
  ipAddress?: string;
  userAgent?: string;
}

function generateId(): string {
  return `login-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

async function recordLogin(data: {
  userId: string;
  userEmail: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<LoginEvent> {
  const loginEvent: LoginEvent = {
    id: generateId(),
    userId: data.userId,
    userEmail: data.userEmail,
    loginAt: new Date().toISOString(),
    ipAddress: data.ipAddress,
    userAgent: data.userAgent,
  };

  await docClient.send(new PutCommand({
    TableName: LOGINS_TABLE,
    Item: loginEvent,
  }));

  return loginEvent;
}

async function getLoginHistory(userId?: string): Promise<LoginEvent[]> {
  if (userId) {
    const result = await docClient.send(new ScanCommand({
      TableName: LOGINS_TABLE,
      FilterExpression: 'userId = :userId OR userEmail = :userId',
      ExpressionAttributeValues: { ':userId': userId },
    }));
    return (result.Items || []) as LoginEvent[];
  }

  const result = await docClient.send(new ScanCommand({
    TableName: LOGINS_TABLE,
  }));
  return (result.Items || []) as LoginEvent[];
}

interface UserLoginSummary {
  userId: string;
  userEmail: string;
  totalLogins: number;
  lastLoginAt: string;
  firstLoginAt: string;
  logins: LoginEvent[];
}

function aggregateLoginsByUser(logins: LoginEvent[]): UserLoginSummary[] {
  const userMap = new Map<string, UserLoginSummary>();

  for (const login of logins) {
    const key = login.userEmail || login.userId;
    
    if (!userMap.has(key)) {
      userMap.set(key, {
        userId: login.userId,
        userEmail: login.userEmail,
        totalLogins: 0,
        lastLoginAt: login.loginAt,
        firstLoginAt: login.loginAt,
        logins: [],
      });
    }

    const user = userMap.get(key)!;
    user.totalLogins++;
    user.logins.push(login);
    
    if (new Date(login.loginAt) > new Date(user.lastLoginAt)) {
      user.lastLoginAt = login.loginAt;
    }
    if (new Date(login.loginAt) < new Date(user.firstLoginAt)) {
      user.firstLoginAt = login.loginAt;
    }
  }

  // Sort logins by date descending for each user
  for (const user of userMap.values()) {
    user.logins.sort((a, b) => new Date(b.loginAt).getTime() - new Date(a.loginAt).getTime());
  }

  return Array.from(userMap.values()).sort((a, b) => 
    new Date(b.lastLoginAt).getTime() - new Date(a.lastLoginAt).getTime()
  );
}

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const path = event.path;
  const method = event.httpMethod;
  const queryParams = event.queryStringParameters || {};

  try {
    // POST /login-event - Record a login (use authenticated user's info)
    if (method === 'POST' && path === '/login-event') {
      const authContext = getAuthContext(event);
      
      // Use authenticated user's email, not from body (prevents spoofing)
      const userId = authContext.email || authContext.userId;
      if (!userId) {
        return response(400, { error: 'Could not determine user identity' });
      }

      const loginEvent = await recordLogin({
        userId: userId,
        userEmail: authContext.email,
        ipAddress: event.requestContext?.identity?.sourceIp,
        userAgent: event.headers?.['User-Agent'] || event.headers?.['user-agent'],
      });

      return response(201, { message: 'Login recorded', login: loginEvent });
    }

    // GET /admin/logins - Get login history (admin only)
    if (method === 'GET' && path === '/admin/logins') {
      const authCheck = requireAdmin(event);
      if (!authCheck.authorized) {
        return response(403, { error: authCheck.error });
      }

      const userId = queryParams.userId;
      const logins = await getLoginHistory(userId);
      const userSummaries = aggregateLoginsByUser(logins);
      
      const totalLogins = logins.length;
      const uniqueUsers = userSummaries.length;

      return response(200, {
        summary: {
          totalLogins,
          uniqueUsers,
          generatedAt: new Date().toISOString(),
        },
        users: userSummaries,
      });
    }

    return response(404, { error: 'Not found' });

  } catch (error) {
    console.error('Login tracking handler error:', error);
    return response(500, { error: error instanceof Error ? error.message : 'Internal server error' });
  }
}
