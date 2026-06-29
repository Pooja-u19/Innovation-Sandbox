/**
 * Lambda handler for settings management (allowed domains, etc.)
 *
 * Endpoints:
 * - GET /admin/settings/domains - List allowed domains (admin only)
 * - POST /admin/settings/domains - Add domain (admin only)
 * - DELETE /admin/settings/domains/{domain} - Remove domain (admin only)
 * - GET /settings/domains/validate - Validate email domain (for signup)
 */
import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
export declare function handler(event: APIGatewayProxyEvent, context: Context): Promise<APIGatewayProxyResult>;
