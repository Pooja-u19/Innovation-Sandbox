/**
 * Lambda handler for SCP template management (admin only)
 *
 * Endpoints:
 * - GET /admin/scp-templates - List all templates
 * - POST /admin/scp-templates - Create template
 * - PUT /admin/scp-templates/{id} - Update template
 * - DELETE /admin/scp-templates/{id} - Delete template
 */
import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
export declare function handler(event: APIGatewayProxyEvent, context: Context): Promise<APIGatewayProxyResult>;
