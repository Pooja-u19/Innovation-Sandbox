/**
 * Lambda handler for Lab Environment management
 * Labs are created within the user's assigned sandbox environment
 *
 * Endpoints:
 * - GET /labs - List user's labs
 * - POST /labs - Create lab in user's sandbox
 * - GET /labs/{id} - Get lab details with access info
 * - DELETE /labs/{id} - Terminate lab
 * - POST /labs/{id}/start - Start lab instance
 * - POST /labs/{id}/stop - Stop lab instance
 */
import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
export declare function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult>;
