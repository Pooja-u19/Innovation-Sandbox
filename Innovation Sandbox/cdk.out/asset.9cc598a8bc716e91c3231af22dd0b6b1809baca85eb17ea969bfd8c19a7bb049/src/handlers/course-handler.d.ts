/**
 * Lambda handler for Course management
 *
 * Endpoints:
 * - GET /admin/courses - List all courses
 * - POST /admin/courses - Create course
 * - GET /admin/courses/{id} - Get course details
 * - PUT /admin/courses/{id} - Update course
 * - DELETE /admin/courses/{id} - Delete course
 * - POST /admin/courses/generate - AI generate course content
 */
import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
export declare function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult>;
