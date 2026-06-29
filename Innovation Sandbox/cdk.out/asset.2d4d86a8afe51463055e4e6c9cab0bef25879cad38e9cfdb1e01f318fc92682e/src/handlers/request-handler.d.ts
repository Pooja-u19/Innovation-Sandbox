/**
 * Lambda handler for sandbox request workflow
 *
 * Endpoints:
 * - POST /requests - Submit new sandbox request
 * - GET /requests - List user's requests
 * - GET /admin/requests - List all pending requests (admin)
 * - POST /admin/requests/{id}/approve - Approve request (admin)
 * - POST /admin/requests/{id}/reject - Reject request (admin)
 * - POST /admin/requests/bulk-approve - Bulk approve (admin)
 */
import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
export declare function handler(event: APIGatewayProxyEvent, context: Context): Promise<APIGatewayProxyResult>;
