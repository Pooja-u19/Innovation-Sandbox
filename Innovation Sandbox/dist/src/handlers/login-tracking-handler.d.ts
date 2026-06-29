/**
 * Lambda handler for Login Tracking
 * Records user login events
 *
 * Endpoints:
 * - POST /login-event - Record a login event
 * - GET /admin/logins - Get login history (admin)
 */
import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
export declare function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult>;
