/**
 * Lambda handler for Usage Reports
 * Tracks lab usage hours per user
 *
 * Endpoints:
 * - GET /admin/usage - Get usage report for all users (admin only)
 * - GET /usage - Get usage for current user
 */
import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
export declare function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult>;
