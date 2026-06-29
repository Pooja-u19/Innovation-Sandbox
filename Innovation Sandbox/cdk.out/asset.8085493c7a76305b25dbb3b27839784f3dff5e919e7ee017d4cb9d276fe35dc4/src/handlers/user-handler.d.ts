/**
 * Lambda handler for user management (admin only)
 *
 * Endpoints:
 * - GET /admin/users - List users
 * - POST /admin/users - Create user
 * - DELETE /admin/users/{username} - Delete user
 */
import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
export declare function handler(event: APIGatewayProxyEvent, context: Context): Promise<APIGatewayProxyResult>;
