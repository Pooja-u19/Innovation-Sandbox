/**
 * Lambda handler for Course Assignment management
 * 
 * Endpoints:
 * - GET /admin/assignments - List all assignments (admin only)
 * - POST /admin/assignments - Assign course to user (admin only)
 * - DELETE /admin/assignments/{id} - Remove assignment (admin only)
 * - GET /assignments - Get user's assigned courses
 * - PUT /assignments/{id}/progress - Update course progress (owner only)
 */

import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, DeleteCommand, ScanCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { requireAdmin, getAuthContext } from './auth-utils';

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

const ASSIGNMENTS_TABLE = process.env.ASSIGNMENTS_TABLE_NAME || 'CourseAssignments';
const COURSES_TABLE = process.env.COURSES_TABLE_NAME || 'SandboxCourses';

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

interface CourseAssignment {
  id: string;
  courseId: string;
  courseName: string;
  userId: string;
  userEmail: string;
  assignedBy: string;
  assignedAt: string;
  dueDate?: string;
  status: 'assigned' | 'in_progress' | 'completed';
  progress: {
    completedModules: string[];
    currentModuleId?: string;
    percentComplete: number;
    lastAccessedAt?: string;
  };
  completedAt?: string;
}

function generateId(): string {
  return `assign-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

async function listAllAssignments(): Promise<CourseAssignment[]> {
  const result = await docClient.send(new ScanCommand({
    TableName: ASSIGNMENTS_TABLE,
  }));
  return (result.Items || []) as CourseAssignment[];
}

async function getUserAssignments(userId: string): Promise<CourseAssignment[]> {
  const result = await docClient.send(new ScanCommand({
    TableName: ASSIGNMENTS_TABLE,
    FilterExpression: 'userId = :userId OR userEmail = :userId',
    ExpressionAttributeValues: { ':userId': userId },
  }));
  return (result.Items || []) as CourseAssignment[];
}

async function getAssignment(id: string): Promise<CourseAssignment | null> {
  const result = await docClient.send(new GetCommand({
    TableName: ASSIGNMENTS_TABLE,
    Key: { id },
  }));
  return result.Item as CourseAssignment | null;
}


async function getCourse(id: string): Promise<{ id: string; title: string } | null> {
  const result = await docClient.send(new GetCommand({
    TableName: COURSES_TABLE,
    Key: { id },
  }));
  if (!result.Item) return null;
  return { id: result.Item.id, title: result.Item.title };
}

async function createAssignment(data: {
  courseId: string;
  userId: string;
  userEmail: string;
  assignedBy: string;
  dueDate?: string;
}): Promise<CourseAssignment> {
  // Get course details
  const course = await getCourse(data.courseId);
  if (!course) {
    throw new Error('Course not found');
  }

  // Check if already assigned
  const existing = await getUserAssignments(data.userId);
  if (existing.some(a => a.courseId === data.courseId)) {
    throw new Error('Course already assigned to this user');
  }

  const assignment: CourseAssignment = {
    id: generateId(),
    courseId: data.courseId,
    courseName: course.title,
    userId: data.userId,
    userEmail: data.userEmail,
    assignedBy: data.assignedBy,
    assignedAt: new Date().toISOString(),
    dueDate: data.dueDate,
    status: 'assigned',
    progress: {
      completedModules: [],
      percentComplete: 0,
    },
  };

  await docClient.send(new PutCommand({
    TableName: ASSIGNMENTS_TABLE,
    Item: assignment,
  }));

  return assignment;
}

async function updateProgress(id: string, progress: {
  completedModules?: string[];
  currentModuleId?: string;
  percentComplete?: number;
}): Promise<CourseAssignment | null> {
  const assignment = await getAssignment(id);
  if (!assignment) return null;

  const updated: CourseAssignment = {
    ...assignment,
    progress: {
      ...assignment.progress,
      ...progress,
      lastAccessedAt: new Date().toISOString(),
    },
  };

  // Update status based on progress
  if (progress.percentComplete !== undefined) {
    if (progress.percentComplete >= 100) {
      updated.status = 'completed';
      updated.completedAt = new Date().toISOString();
    } else if (progress.percentComplete > 0) {
      updated.status = 'in_progress';
    }
  }

  await docClient.send(new PutCommand({
    TableName: ASSIGNMENTS_TABLE,
    Item: updated,
  }));

  return updated;
}

async function deleteAssignment(id: string): Promise<boolean> {
  await docClient.send(new DeleteCommand({
    TableName: ASSIGNMENTS_TABLE,
    Key: { id },
  }));
  return true;
}

async function bulkAssign(data: {
  courseId: string;
  userIds: string[];
  assignedBy: string;
  dueDate?: string;
}): Promise<{ success: number; failed: number; results: Array<{ userId: string; success: boolean; error?: string }> }> {
  const results: Array<{ userId: string; success: boolean; error?: string }> = [];
  let success = 0;
  let failed = 0;

  for (const userId of data.userIds) {
    try {
      await createAssignment({
        courseId: data.courseId,
        userId,
        userEmail: userId,
        assignedBy: data.assignedBy,
        dueDate: data.dueDate,
      });
      results.push({ userId, success: true });
      success++;
    } catch (err) {
      results.push({ userId, success: false, error: err instanceof Error ? err.message : 'Failed' });
      failed++;
    }
  }

  return { success, failed, results };
}


export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const path = event.path;
  const method = event.httpMethod;
  const pathParams = event.pathParameters;
  const queryParams = event.queryStringParameters || {};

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

    // GET /admin/assignments - List all assignments (admin only)
    if (method === 'GET' && path === '/admin/assignments') {
      const courseId = queryParams.courseId;
      const userId = queryParams.userId;
      
      let assignments = await listAllAssignments();
      
      if (courseId) {
        assignments = assignments.filter(a => a.courseId === courseId);
      }
      if (userId) {
        assignments = assignments.filter(a => a.userId === userId || a.userEmail === userId);
      }
      
      return response(200, { assignments });
    }

    // POST /admin/assignments - Assign course to user(s) (admin only)
    if (method === 'POST' && path === '/admin/assignments') {
      const body = JSON.parse(event.body || '{}');
      
      if (!body.courseId) {
        return response(400, { error: 'courseId is required' });
      }

      // Use authenticated admin's email for audit trail
      const assignedBy = authContext.email || 'admin';

      // Bulk assign if userIds array provided
      if (body.userIds && Array.isArray(body.userIds)) {
        const result = await bulkAssign({
          courseId: body.courseId,
          userIds: body.userIds,
          assignedBy,
          dueDate: body.dueDate,
        });
        return response(200, { message: 'Bulk assignment complete', ...result });
      }

      // Single assignment
      if (!body.userId && !body.userEmail) {
        return response(400, { error: 'userId or userEmail is required' });
      }

      const assignment = await createAssignment({
        courseId: body.courseId,
        userId: body.userId || body.userEmail,
        userEmail: body.userEmail || body.userId,
        assignedBy,
        dueDate: body.dueDate,
      });

      return response(201, { message: 'Course assigned', assignment });
    }

    // DELETE /admin/assignments/{id} - Remove assignment (admin only)
    if (method === 'DELETE' && path.startsWith('/admin/assignments/') && pathParams?.id) {
      await deleteAssignment(pathParams.id);
      return response(200, { message: 'Assignment removed' });
    }

    // GET /assignments - Get user's assigned courses (uses authenticated user)
    if (method === 'GET' && path === '/assignments') {
      // Use authenticated user's email, not query param (prevents viewing others' assignments)
      const userId = authContext.email || queryParams.userId;
      if (!userId) {
        return response(400, { error: 'Could not determine user identity' });
      }
      
      const assignments = await getUserAssignments(userId);
      return response(200, { assignments });
    }

    // GET /assignments/{id} - Get specific assignment (owner only)
    if (method === 'GET' && path.startsWith('/assignments/') && pathParams?.id && !path.includes('/progress')) {
      const assignment = await getAssignment(pathParams.id);
      if (!assignment) {
        return response(404, { error: 'Assignment not found' });
      }
      
      // Verify ownership - user can only view their own assignments
      const currentUser = authContext.email || authContext.userId;
      if (assignment.userId !== currentUser && assignment.userEmail !== currentUser) {
        return forbiddenResponse('You can only view your own assignments');
      }
      
      return response(200, { assignment });
    }

    // PUT /assignments/{id}/progress - Update course progress (owner only)
    if (method === 'PUT' && pathParams?.id && path.endsWith('/progress')) {
      // First get the assignment to verify ownership
      const existingAssignment = await getAssignment(pathParams.id);
      if (!existingAssignment) {
        return response(404, { error: 'Assignment not found' });
      }
      
      // Verify ownership - user can only update their own progress
      const currentUser = authContext.email || authContext.userId;
      if (existingAssignment.userId !== currentUser && existingAssignment.userEmail !== currentUser) {
        return forbiddenResponse('You can only update your own assignment progress');
      }

      const body = JSON.parse(event.body || '{}');
      
      const assignment = await updateProgress(pathParams.id, {
        completedModules: body.completedModules,
        currentModuleId: body.currentModuleId,
        percentComplete: body.percentComplete,
      });

      if (!assignment) {
        return response(404, { error: 'Assignment not found' });
      }

      return response(200, { message: 'Progress updated', assignment });
    }

    return response(404, { error: 'Not found' });

  } catch (error) {
    console.error('Assignment handler error:', error);
    return response(500, { error: error instanceof Error ? error.message : 'Internal server error' });
  }
}
