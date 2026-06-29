/**
 * Lambda handler for POST /sandboxes - Sandbox Provisioning
 *
 * Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1
 */
import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
/**
 * Lambda handler for sandbox provisioning
 *
 * Workflow:
 * 1. Parse and validate request body
 * 2. Call provisionSandbox service
 * 3. Save to DynamoDB
 * 4. Return ProvisionResult
 *
 * Note: AWS Organizations integration (create account, move to OU) and
 * AWS Budget configuration are handled asynchronously via Step Functions
 * or EventBridge in production. This handler creates the initial record.
 */
export declare function handler(event: APIGatewayProxyEvent, context: Context): Promise<APIGatewayProxyResult>;
