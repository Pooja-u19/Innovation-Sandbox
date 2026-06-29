/**
 * Lambda handler for GET /sandboxes and GET /admin/sandboxes - Inventory Service
 *
 * Requirements: 6.1, 6.2, 6.4
 */
import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
/**
 * Lambda handler for inventory queries
 *
 * Supports:
 * - GET /sandboxes - List user's own sandboxes
 * - GET /admin/sandboxes - List all sandboxes (admin only)
 *
 * Query parameters:
 * - status: Filter by sandbox status
 * - ownerId: Filter by owner (admin only)
 * - createdAfter: Filter by creation date (ISO 8601)
 * - createdBefore: Filter by creation date (ISO 8601)
 */
export declare function handler(event: APIGatewayProxyEvent, context: Context): Promise<APIGatewayProxyResult>;
