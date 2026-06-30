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
export declare function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult>;
