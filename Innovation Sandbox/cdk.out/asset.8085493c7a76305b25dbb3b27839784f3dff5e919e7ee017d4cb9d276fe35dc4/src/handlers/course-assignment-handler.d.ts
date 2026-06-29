/**
 * Lambda handler for Course Assignment management
 *
 * Endpoints:
 * - GET /admin/assignments - List all assignments
 * - POST /admin/assignments - Assign course to user
 * - DELETE /admin/assignments/{id} - Remove assignment
 * - GET /assignments - Get user's assigned courses
 * - PUT /assignments/{id}/progress - Update course progress
 */
import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
export declare function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult>;
