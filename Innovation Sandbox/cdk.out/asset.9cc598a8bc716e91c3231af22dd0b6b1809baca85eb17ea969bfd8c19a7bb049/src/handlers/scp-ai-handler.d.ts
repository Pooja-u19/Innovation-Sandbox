/**
 * Lambda handler for AI-powered SCP generation using Amazon Bedrock
 *
 * Endpoints:
 * - POST /admin/scp-templates/generate - Generate SCP from prompt
 * - POST /admin/scp-templates/validate - Validate SCP JSON
 */
import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
export declare function handler(event: APIGatewayProxyEvent, context: Context): Promise<APIGatewayProxyResult>;
