/**
 * Lambda handler for settings management (allowed domains, etc.)
 *
 * Endpoints:
 * - GET /admin/settings/domains - List allowed domains
 * - POST /admin/settings/domains - Add domain
 * - DELETE /admin/settings/domains/{domain} - Remove domain
 * - GET /settings/domains/validate - Validate email domain (for signup)
 */
import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
export declare function handler(event: APIGatewayProxyEvent, context: Context): Promise<APIGatewayProxyResult>;
