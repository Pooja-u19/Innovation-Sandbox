/**
 * Lambda handler for POST /sandboxes/{id}/extend - Lease Extension
 *
 * Requirements: 5.1, 5.2, 5.3, 5.4
 */
import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
/**
 * Lambda handler for lease extension
 *
 * Workflow:
 * 1. Extract sandbox ID from path
 * 2. Parse and validate request body
 * 3. Retrieve sandbox from DynamoDB
 * 4. Verify ownership
 * 5. Call extendLease service
 * 6. Update DynamoDB
 * 7. Log extension event
 * 8. Return updated configuration
 */
export declare function handler(event: APIGatewayProxyEvent, context: Context): Promise<APIGatewayProxyResult>;
