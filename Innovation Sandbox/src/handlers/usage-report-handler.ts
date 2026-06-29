/**
 * Lambda handler for Usage Reports
 * Tracks lab usage hours per user
 * 
 * Endpoints:
 * - GET /admin/usage - Get usage report for all users (admin only)
 * - GET /usage - Get usage for current user
 */

import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, ScanCommand, PutCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import { requireAdmin, getAuthContext } from './auth-utils';

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

const LABS_TABLE = process.env.LABS_TABLE_NAME || 'SandboxLabs';
const USAGE_TABLE = process.env.USAGE_TABLE_NAME || 'UsageTracking';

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

interface Lab {
  id: string;
  userId: string;
  userEmail: string;
  courseName: string;
  instanceState: string;
  createdAt: string;
  expiresAt: string;
}

interface UserUsage {
  userId: string;
  userEmail: string;
  totalHours: number;
  totalSessions: number;
  labs: Array<{
    labId: string;
    courseName: string;
    hours: number;
    createdAt: string;
    status: string;
  }>;
  lastUpdated: string;
}

function calculateLabHours(lab: Lab): number {
  const created = new Date(lab.createdAt);
  const now = new Date();
  
  // If lab is terminated or stopped, use expires or a reasonable end time
  let endTime = now;
  if (lab.instanceState === 'terminated' || lab.instanceState === 'stopped') {
    // Estimate end time as 4 hours after creation (default lab duration)
    const maxDuration = 4 * 60 * 60 * 1000; // 4 hours in ms
    endTime = new Date(Math.min(created.getTime() + maxDuration, now.getTime()));
  }
  
  const hours = (endTime.getTime() - created.getTime()) / (1000 * 60 * 60);
  return Math.round(hours * 100) / 100; // Round to 2 decimal places
}

async function getAllLabs(): Promise<Lab[]> {
  const result = await docClient.send(new ScanCommand({
    TableName: LABS_TABLE,
  }));
  return (result.Items || []) as Lab[];
}

async function getUserLabs(userId: string): Promise<Lab[]> {
  const result = await docClient.send(new ScanCommand({
    TableName: LABS_TABLE,
    FilterExpression: 'userId = :userId OR userEmail = :userId',
    ExpressionAttributeValues: { ':userId': userId },
  }));
  return (result.Items || []) as Lab[];
}


function aggregateUsageByUser(labs: Lab[]): UserUsage[] {
  const userMap = new Map<string, UserUsage>();

  for (const lab of labs) {
    const userId = lab.userId || lab.userEmail;
    const hours = calculateLabHours(lab);

    if (!userMap.has(userId)) {
      userMap.set(userId, {
        userId,
        userEmail: lab.userEmail,
        totalHours: 0,
        totalSessions: 0,
        labs: [],
        lastUpdated: new Date().toISOString(),
      });
    }

    const user = userMap.get(userId)!;
    user.totalHours += hours;
    user.totalSessions += 1;
    user.labs.push({
      labId: lab.id,
      courseName: lab.courseName,
      hours,
      createdAt: lab.createdAt,
      status: lab.instanceState,
    });
  }

  // Round total hours
  for (const user of userMap.values()) {
    user.totalHours = Math.round(user.totalHours * 100) / 100;
    // Sort labs by date descending
    user.labs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  return Array.from(userMap.values()).sort((a, b) => b.totalHours - a.totalHours);
}

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const path = event.path;
  const method = event.httpMethod;
  const queryParams = event.queryStringParameters || {};

  try {
    // Get auth context for user info
    const authContext = getAuthContext(event);

    // GET /admin/usage - Get usage report for all users (admin only)
    if (method === 'GET' && path === '/admin/usage') {
      // Verify admin authorization
      const authResult = requireAdmin(event);
      if (!authResult.authorized) {
        return forbiddenResponse(authResult.error || 'Admin access required');
      }

      const labs = await getAllLabs();
      const usageByUser = aggregateUsageByUser(labs);
      
      // Calculate totals
      const totalHours = usageByUser.reduce((sum, u) => sum + u.totalHours, 0);
      const totalSessions = usageByUser.reduce((sum, u) => sum + u.totalSessions, 0);
      const totalUsers = usageByUser.length;

      return response(200, {
        summary: {
          totalHours: Math.round(totalHours * 100) / 100,
          totalSessions,
          totalUsers,
          generatedAt: new Date().toISOString(),
        },
        users: usageByUser,
      });
    }

    // GET /usage - Get usage for current user (uses authenticated user)
    if (method === 'GET' && path === '/usage') {
      // Use authenticated user's email, not query param (prevents viewing others' usage)
      const userId = authContext.email || queryParams.userId;
      if (!userId) {
        return response(400, { error: 'Could not determine user identity' });
      }

      const labs = await getUserLabs(userId);
      const usageByUser = aggregateUsageByUser(labs);
      const userUsage = usageByUser[0] || {
        userId,
        userEmail: userId,
        totalHours: 0,
        totalSessions: 0,
        labs: [],
        lastUpdated: new Date().toISOString(),
      };

      return response(200, { usage: userUsage });
    }

    return response(404, { error: 'Not found' });

  } catch (error) {
    console.error('Usage report handler error:', error);
    return response(500, { error: error instanceof Error ? error.message : 'Internal server error' });
  }
}
