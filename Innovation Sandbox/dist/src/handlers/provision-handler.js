"use strict";
/**
 * Lambda handler for POST /sandboxes - Sandbox Provisioning
 *
 * Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.handler = handler;
const crypto_1 = require("crypto");
const client_lambda_1 = require("@aws-sdk/client-lambda");
const dynamodb_repository_1 = require("../dynamodb-repository");
const provisioning_1 = require("../provisioning");
// Initialize clients (will be reused across Lambda invocations)
const repository = new dynamodb_repository_1.DynamoDBSandboxRepository();
const lambdaClient = new client_lambda_1.LambdaClient({});
const ROLE_CREATOR_ARN = process.env.ROLE_CREATOR_ARN || '';
/**
 * Response helper for successful responses
 */
function successResponse(statusCode, body) {
    return {
        statusCode,
        headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
        },
        body: JSON.stringify(body),
    };
}
/**
 * Response helper for error responses
 */
function errorResponse(statusCode, code, message, requestId, details) {
    const error = {
        error: {
            code,
            message,
            requestId,
            ...(details && { details }),
        },
    };
    return {
        statusCode,
        headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
        },
        body: JSON.stringify(error),
    };
}
/**
 * Parses and validates the request body
 */
function parseRequestBody(body) {
    if (!body)
        return null;
    try {
        const parsed = JSON.parse(body);
        return {
            requesterId: parsed.requesterId,
            requesterEmail: parsed.requesterEmail,
            projectName: parsed.projectName,
            budgetLimit: parsed.budgetLimit,
            leaseDurationDays: parsed.leaseDurationDays,
        };
    }
    catch {
        return null;
    }
}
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
async function handler(event, context) {
    const requestId = context.awsRequestId || (0, crypto_1.randomUUID)();
    try {
        // Step 1: Parse request body
        const request = parseRequestBody(event.body);
        if (!request) {
            return errorResponse(400, 'INVALID_REQUEST', 'Request body is missing or invalid JSON', requestId);
        }
        // Step 2: Call provisionSandbox service (includes validation)
        const provisioningResult = (0, provisioning_1.provisionSandbox)(request);
        if (!provisioningResult.success) {
            return errorResponse(400, 'VALIDATION_ERROR', 'Request validation failed', requestId, provisioningResult.validation.errors);
        }
        const { result } = provisioningResult;
        // Step 3: Create sandbox IAM role
        let accessUrl = result.accessUrl;
        let roleArn = '';
        if (ROLE_CREATOR_ARN) {
            try {
                const roleResponse = await lambdaClient.send(new client_lambda_1.InvokeCommand({
                    FunctionName: ROLE_CREATOR_ARN,
                    Payload: JSON.stringify({
                        action: 'CREATE',
                        sandboxId: result.sandboxId,
                        ownerEmail: request.requesterEmail,
                        accountId: process.env.AWS_ACCOUNT_ID,
                    }),
                }));
                const roleResult = JSON.parse(new TextDecoder().decode(roleResponse.Payload));
                if (roleResult.success) {
                    accessUrl = roleResult.consoleUrl;
                    roleArn = roleResult.roleArn;
                    // Update configuration with real role info
                    result.configuration.accountId = process.env.AWS_ACCOUNT_ID || result.configuration.accountId;
                }
            }
            catch (roleError) {
                console.error('Failed to create sandbox role:', roleError);
                // Continue without role - sandbox will be in limited mode
            }
        }
        // Step 4: Save to DynamoDB
        await repository.saveSandbox(result.configuration);
        // Step 5: Return ProvisionResult
        return successResponse(201, {
            sandboxId: result.sandboxId,
            accountId: result.configuration.accountId,
            status: result.status,
            accessUrl,
            roleArn,
            message: 'Sandbox provisioned successfully. Click the access URL to switch to your sandbox role.',
        });
    }
    catch (error) {
        console.error('Provision handler error:', error);
        return errorResponse(500, 'INTERNAL_ERROR', 'An unexpected error occurred while provisioning the sandbox', requestId);
    }
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicHJvdmlzaW9uLWhhbmRsZXIuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi9zcmMvaGFuZGxlcnMvcHJvdmlzaW9uLWhhbmRsZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7O0dBSUc7O0FBMEZILDBCQXFGQztBQTVLRCxtQ0FBb0M7QUFDcEMsMERBQXFFO0FBQ3JFLGdFQUFtRTtBQUNuRSxrREFBbUQ7QUFHbkQsZ0VBQWdFO0FBQ2hFLE1BQU0sVUFBVSxHQUFHLElBQUksK0NBQXlCLEVBQUUsQ0FBQztBQUNuRCxNQUFNLFlBQVksR0FBRyxJQUFJLDRCQUFZLENBQUMsRUFBRSxDQUFDLENBQUM7QUFFMUMsTUFBTSxnQkFBZ0IsR0FBRyxPQUFPLENBQUMsR0FBRyxDQUFDLGdCQUFnQixJQUFJLEVBQUUsQ0FBQztBQUU1RDs7R0FFRztBQUNILFNBQVMsZUFBZSxDQUFDLFVBQWtCLEVBQUUsSUFBYTtJQUN4RCxPQUFPO1FBQ0wsVUFBVTtRQUNWLE9BQU8sRUFBRTtZQUNQLGNBQWMsRUFBRSxrQkFBa0I7WUFDbEMsNkJBQTZCLEVBQUUsR0FBRztTQUNuQztRQUNELElBQUksRUFBRSxJQUFJLENBQUMsU0FBUyxDQUFDLElBQUksQ0FBQztLQUMzQixDQUFDO0FBQ0osQ0FBQztBQUVEOztHQUVHO0FBQ0gsU0FBUyxhQUFhLENBQ3BCLFVBQWtCLEVBQ2xCLElBQVksRUFDWixPQUFlLEVBQ2YsU0FBaUIsRUFDakIsT0FBZ0M7SUFFaEMsTUFBTSxLQUFLLEdBQWtCO1FBQzNCLEtBQUssRUFBRTtZQUNMLElBQUk7WUFDSixPQUFPO1lBQ1AsU0FBUztZQUNULEdBQUcsQ0FBQyxPQUFPLElBQUksRUFBRSxPQUFPLEVBQUUsQ0FBQztTQUM1QjtLQUNGLENBQUM7SUFDRixPQUFPO1FBQ0wsVUFBVTtRQUNWLE9BQU8sRUFBRTtZQUNQLGNBQWMsRUFBRSxrQkFBa0I7WUFDbEMsNkJBQTZCLEVBQUUsR0FBRztTQUNuQztRQUNELElBQUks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QUFDO1lBQUMsT0FBTyxTQUFTLEVBQUUsQ0FBQztnQkFDbkIsT0FBTyxDQUFDLEtBQUssQ0FBQyxnQ0FBZ0MsRUFBRSxTQUFTLENBQUMsQ0FBQztnQkFDM0QsMERBQTBEO1lBQzVELENBQUM7UUFDSCxDQUFDO1FBRUQsMkJBQTJCO1FBQzNCLE1BQU0sVUFBVSxDQUFDLFdBQVcsQ0FBQyxNQUFNLENBQUMsYUFBYSxDQUFDLENBQUM7UUFFbkQsaUNBQWlDO1FBQ2pDLE9BQU8sZUFBZSxDQUFDLEdBQUcsRUFBRTtZQUMxQixTQUFTLEVBQUUsTUFBTSxDQUFDLFNBQVM7WUFDM0IsU0FBUyxFQUFFLE1BQU0sQ0FBQyxhQUFhLENBQUMsU0FBUztZQUN6QyxNQUFNLEVBQUUsTUFBTSxDQUFDLE1BQU07WUFDckIsU0FBUztZQUNULE9BQU87WUFDUCxPQUFPLEVBQUUsd0ZBQXdGO1NBQ2xHLENBQUMsQ0FBQztJQUVMLENBQUM7SUFBQyxPQUFPLEtBQUssRUFBRSxDQUFDO1FBQ2YsT0FBTyxDQUFDLEtBQUssQ0FBQywwQkFBMEIsRUFBRSxLQUFLLENBQUMsQ0FBQztRQUVqRCxPQUFPLGFBQWEsQ0FDbEIsR0FBRyxFQUNILGdCQUFnQixFQUNoQiw2REFBNkQsRUFDN0QsU0FBUyxDQUNWLENBQUM7SUFDSixDQUFDO0FBQ0gsQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogTGFtYmRhIGhhbmRsZXIgZm9yIFBPU1QgL3NhbmRib3hlcyAtIFNhbmRib3ggUHJvdmlzaW9uaW5nXG4gKiBcbiAqIFJlcXVpcmVtZW50czogMS4xLCAxLjIsIDEuMywgMS40LCAxLjUsIDIuMVxuICovXG5cbmltcG9ydCB7IEFQSUdhdGV3YXlQcm94eUV2ZW50LCBBUElHYXRld2F5UHJveHlSZXN1bHQsIENvbnRleHQgfSBmcm9tICdhd3MtbGFtYmRhJztcbmltcG9ydCB7IHJhbmRvbVVVSUQgfSBmcm9tICdjcnlwdG8nO1xuaW1wb3J0IHsgTGFtYmRhQ2xpZW50LCBJbnZva2VDb21tYW5kIH0gZnJvbSAnQGF3cy1zZGsvY2xpZW50LWxhbWJkYSc7XG5pbXBvcnQgeyBEeW5hbW9EQlNhbmRib3hSZXBvc2l0b3J5IH0gZnJvbSAnLi4vZHluYW1vZGItcmVwb3NpdG9yeSc7XG5pbXBvcnQgeyBwcm92aXNpb25TYW5kYm94IH0gZnJvbSAnLi4vcHJvdmlzaW9uaW5nJztcbmltcG9ydCB7IFByb3Zpc2lvblJlcXVlc3QsIEVycm9yUmVzcG9uc2UsIFNhbmRib3hTdGF0dXMgfSBmcm9tICcuLi90eXBlcyc7XG5cbi8vIEluaXRpYWxpemUgY2xpZW50cyAod2lsbCBiZSByZXVzZWQgYWNyb3NzIExhbWJkYSBpbnZvY2F0aW9ucylcbmNvbnN0IHJlcG9zaXRvcnkgPSBuZXcgRHluYW1vREJTYW5kYm94UmVwb3NpdG9yeSgpO1xuY29uc3QgbGFtYmRhQ2xpZW50ID0gbmV3IExhbWJkYUNsaWVudCh7fSk7XG5cbmNvbnN0IFJPTEVfQ1JFQVRPUl9BUk4gPSBwcm9jZXNzLmVudi5ST0xFX0NSRUFUT1JfQVJOIHx8ICcnO1xuXG4vKipcbiAqIFJlc3BvbnNlIGhlbHBlciBmb3Igc3VjY2Vzc2Z1bCByZXNwb25zZXNcbiAqL1xuZnVuY3Rpb24gc3VjY2Vzc1Jlc3BvbnNlKHN0YXR1c0NvZGU6IG51bWJlciwgYm9keTogdW5rbm93bik6IEFQSUdhdGV3YXlQcm94eVJlc3VsdCB7XG4gIHJldHVybiB7XG4gICAgc3RhdHVzQ29kZSxcbiAgICBoZWFkZXJzOiB7XG4gICAgICAnQ29udGVudC1UeXBlJzogJ2FwcGxpY2F0aW9uL2pzb24nLFxuICAgICAgJ0FjY2Vzcy1Db250cm9sLUFsbG93LU9yaWdpbic6ICcqJyxcbiAgICB9LFxuICAgIGJvZHk6IEpTT04uc3RyaW5naWZ5KGJvZHkpLFxuICB9O1xufVxuXG4vKipcbiAqIFJlc3BvbnNlIGhlbHBlciBmb3IgZXJyb3IgcmVzcG9uc2VzXG4gKi9cbmZ1bmN0aW9uIGVycm9yUmVzcG9uc2UoXG4gIHN0YXR1c0NvZGU6IG51bWJlcixcbiAgY29kZTogc3RyaW5nLFxuICBtZXNzYWdlOiBzdHJpbmcsXG4gIHJlcXVlc3RJZDogc3RyaW5nLFxuICBkZXRhaWxzPzogUmVjb3JkPHN0cmluZywgc3RyaW5nPlxuKTogQVBJR2F0ZXdheVByb3h5UmVzdWx0IHtcbiAgY29uc3QgZXJyb3I6IEVycm9yUmVzcG9uc2UgPSB7XG4gICAgZXJyb3I6IHtcbiAgICAgIGNvZGUsXG4gICAgICBtZXNzYWdlLFxuICAgICAgcmVxdWVzdElkLFxuICAgICAgLi4uKGRldGFpbHMgJiYgeyBkZXRhaWxzIH0pLFxuICAgIH0sXG4gIH07XG4gIHJldHVybiB7XG4gICAgc3RhdHVzQ29kZSxcbiAgICBoZWFkZXJzOiB7XG4gICAgICAnQ29udGVudC1UeXBlJzogJ2FwcGxpY2F0aW9uL2pzb24nLFxuICAgICAgJ0FjY2Vzcy1Db250cm9sLUFsbG93LU9yaWdpbic6ICcqJyxcbiAgICB9LFxuICAgIGJvZHk6IEpTT04uc3RyaW5naWZ5KGVycm9yKSxcbiAgfTtcbn1cblxuLyoqXG4gKiBQYXJzZXMgYW5kIHZhbGlkYXRlcyB0aGUgcmVxdWVzdCBib2R5XG4gKi9cbmZ1bmN0aW9uIHBhcnNlUmVxdWVzdEJvZHkoYm9keTogc3RyaW5nIHwgbnVsbCk6IFByb3Zpc2lvblJlcXVlc3QgfCBudWxsIHtcbiAgaWYgKCFib2R5KSByZXR1cm4gbnVsbDtcbiAgXG4gIHRyeSB7XG4gICAgY29uc3QgcGFyc2VkID0gSlNPTi5wYXJzZShib2R5KTtcbiAgICByZXR1cm4ge1xuICAgICAgcmVxdWVzdGVySWQ6IHBhcnNlZC5yZXF1ZXN0ZXJJZCxcbiAgICAgIHJlcXVlc3RlckVtYWlsOiBwYXJzZWQucmVxdWVzdGVyRW1haWwsXG4gICAgICBwcm9qZWN0TmFtZTogcGFyc2VkLnByb2plY3ROYW1lLFxuICAgICAgYnVkZ2V0TGltaXQ6IHBhcnNlZC5idWRnZXRMaW1pdCxcbiAgICAgIGxlYXNlRHVyYXRpb25EYXlzOiBwYXJzZWQubGVhc2VEdXJhdGlvbkRheXMsXG4gICAgfTtcbiAgfSBjYXRjaCB7XG4gICAgcmV0dXJuIG51bGw7XG4gIH1cbn1cblxuLyoqXG4gKiBMYW1iZGEgaGFuZGxlciBmb3Igc2FuZGJveCBwcm92aXNpb25pbmdcbiAqIFxuICogV29ya2Zsb3c6XG4gKiAxLiBQYXJzZSBhbmQgdmFsaWRhdGUgcmVxdWVzdCBib2R5XG4gKiAyLiBDYWxsIHByb3Zpc2lvblNhbmRib3ggc2VydmljZVxuICogMy4gU2F2ZSB0byBEeW5hbW9EQlxuICogNC4gUmV0dXJuIFByb3Zpc2lvblJlc3VsdFxuICogXG4gKiBOb3RlOiBBV1MgT3JnYW5pemF0aW9ucyBpbnRlZ3JhdGlvbiAoY3JlYXRlIGFjY291bnQsIG1vdmUgdG8gT1UpIGFuZFxuICogQVdTIEJ1ZGdldCBjb25maWd1cmF0aW9uIGFyZSBoYW5kbGVkIGFzeW5jaHJvbm91c2x5IHZpYSBTdGVwIEZ1bmN0aW9uc1xuICogb3IgRXZlbnRCcmlkZ2UgaW4gcHJvZHVjdGlvbi4gVGhpcyBoYW5kbGVyIGNyZWF0ZXMgdGhlIGluaXRpYWwgcmVjb3JkLlxuICovXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gaGFuZGxlcihcbiAgZXZlbnQ6IEFQSUdhdGV3YXlQcm94eUV2ZW50LFxuICBjb250ZXh0OiBDb250ZXh0XG4pOiBQcm9taXNlPEFQSUdhdGV3YXlQcm94eVJlc3VsdD4ge1xuICBjb25zdCByZXF1ZXN0SWQgPSBjb250ZXh0LmF3c1JlcXVlc3RJZCB8fCByYW5kb21VVUlEKCk7XG5cbiAgdHJ5IHtcbiAgICAvLyBTdGVwIDE6IFBhcnNlIHJlcXVlc3QgYm9keVxuICAgIGNvbnN0IHJlcXVlc3QgPSBwYXJzZVJlcXVlc3RCb2R5KGV2ZW50LmJvZHkpO1xuICAgIGlmICghcmVxdWVzdCkge1xuICAgICAgcmV0dXJuIGVycm9yUmVzcG9uc2UoXG4gICAgICAgIDQwMCxcbiAgICAgICAgJ0lOVkFMSURfUkVRVUVTVCcsXG4gICAgICAgICdSZXF1ZXN0IGJvZHkgaXMgbWlzc2luZyBvciBpbnZhbGlkIEpTT04nLFxuICAgICAgICByZXF1ZXN0SWRcbiAgICAgICk7XG4gICAgfVxuXG4gICAgLy8gU3RlcCAyOiBDYWxsIHByb3Zpc2lvblNhbmRib3ggc2VydmljZSAoaW5jbHVkZXMgdmFsaWRhdGlvbilcbiAgICBjb25zdCBwcm92aXNpb25pbmdSZXN1bHQgPSBwcm92aXNpb25TYW5kYm94KHJlcXVlc3QpO1xuXG4gICAgaWYgKCFwcm92aXNpb25pbmdSZXN1bHQuc3VjY2Vzcykge1xuICAgICAgcmV0dXJuIGVycm9yUmVzcG9uc2UoXG4gICAgICAgIDQwMCxcbiAgICAgICAgJ1ZBTElEQVRJT05fRVJST1InLFxuICAgICAgICAnUmVxdWVzdCB2YWxpZGF0aW9uIGZhaWxlZCcsXG4gICAgICAgIHJlcXVlc3RJZCxcbiAgICAgICAgcHJvdmlzaW9uaW5nUmVzdWx0LnZhbGlkYXRpb24uZXJyb3JzXG4gICAgICApO1xuICAgIH1cblxuICAgIGNvbnN0IHsgcmVzdWx0IH0gPSBwcm92aXNpb25pbmdSZXN1bHQ7XG5cbiAgICAvLyBTdGVwIDM6IENyZWF0ZSBzYW5kYm94IElBTSByb2xlXG4gICAgbGV0IGFjY2Vzc1VybCA9IHJlc3VsdC5hY2Nlc3NVcmw7XG4gICAgbGV0IHJvbGVBcm4gPSAnJztcbiAgICBcbiAgICBpZiAoUk9MRV9DUkVBVE9SX0FSTikge1xuICAgICAgdHJ5IHtcbiAgICAgICAgY29uc3Qgcm9sZVJlc3BvbnNlID0gYXdhaXQgbGFtYmRhQ2xpZW50LnNlbmQobmV3IEludm9rZUNvbW1hbmQoe1xuICAgICAgICAgIEZ1bmN0aW9uTmFtZTogUk9MRV9DUkVBVE9SX0FSTixcbiAgICAgICAgICBQYXlsb2FkOiBKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICBhY3Rpb246ICdDUkVBVEUnLFxuICAgICAgICAgICAgc2FuZGJveElkOiByZXN1bHQuc2FuZGJveElkLFxuICAgICAgICAgICAgb3duZXJFbWFpbDogcmVxdWVzdC5yZXF1ZXN0ZXJFbWFpbCxcbiAgICAgICAgICAgIGFjY291bnRJZDogcHJvY2Vzcy5lbnYuQVdTX0FDQ09VTlRfSUQsXG4gICAgICAgICAgfSksXG4gICAgICAgIH0pKTtcbiAgICAgICAgXG4gICAgICAgIGNvbnN0IHJvbGVSZXN1bHQgPSBKU09OLnBhcnNlKG5ldyBUZXh0RGVjb2RlcigpLmRlY29kZShyb2xlUmVzcG9uc2UuUGF5bG9hZCkpO1xuICAgICAgICBpZiAocm9sZVJlc3VsdC5zdWNjZXNzKSB7XG4gICAgICAgICAgYWNjZXNzVXJsID0gcm9sZVJlc3VsdC5jb25zb2xlVXJsO1xuICAgICAgICAgIHJvbGVBcm4gPSByb2xlUmVzdWx0LnJvbGVBcm47XG4gICAgICAgICAgLy8gVXBkYXRlIGNvbmZpZ3VyYXRpb24gd2l0aCByZWFsIHJvbGUgaW5mb1xuICAgICAgICAgIHJlc3VsdC5jb25maWd1cmF0aW9uLmFjY291bnRJZCA9IHByb2Nlc3MuZW52LkFXU19BQ0NPVU5UX0lEIHx8IHJlc3VsdC5jb25maWd1cmF0aW9uLmFjY291bnRJZDtcbiAgICAgICAgfVxuICAgICAgfSBjYXRjaCAocm9sZUVycm9yKSB7XG4gICAgICAgIGNvbnNvbGUuZXJyb3IoJ0ZhaWxlZCB0byBjcmVhdGUgc2FuZGJveCByb2xlOicsIHJvbGVFcnJvcik7XG4gICAgICAgIC8vIENvbnRpbnVlIHdpdGhvdXQgcm9sZSAtIHNhbmRib3ggd2lsbCBiZSBpbiBsaW1pdGVkIG1vZGVcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBTdGVwIDQ6IFNhdmUgdG8gRHluYW1vREJcbiAgICBhd2FpdCByZXBvc2l0b3J5LnNhdmVTYW5kYm94KHJlc3VsdC5jb25maWd1cmF0aW9uKTtcblxuICAgIC8vIFN0ZXAgNTogUmV0dXJuIFByb3Zpc2lvblJlc3VsdFxuICAgIHJldHVybiBzdWNjZXNzUmVzcG9uc2UoMjAxLCB7XG4gICAgICBzYW5kYm94SWQ6IHJlc3VsdC5zYW5kYm94SWQsXG4gICAgICBhY2NvdW50SWQ6IHJlc3VsdC5jb25maWd1cmF0aW9uLmFjY291bnRJZCxcbiAgICAgIHN0YXR1czogcmVzdWx0LnN0YXR1cyxcbiAgICAgIGFjY2Vzc1VybCxcbiAgICAgIHJvbGVBcm4sXG4gICAgICBtZXNzYWdlOiAnU2FuZGJveCBwcm92aXNpb25lZCBzdWNjZXNzZnVsbHkuIENsaWNrIHRoZSBhY2Nlc3MgVVJMIHRvIHN3aXRjaCB0byB5b3VyIHNhbmRib3ggcm9sZS4nLFxuICAgIH0pO1xuXG4gIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgY29uc29sZS5lcnJvcignUHJvdmlzaW9uIGhhbmRsZXIgZXJyb3I6JywgZXJyb3IpO1xuICAgIFxuICAgIHJldHVybiBlcnJvclJlc3BvbnNlKFxuICAgICAgNTAwLFxuICAgICAgJ0lOVEVSTkFMX0VSUk9SJyxcbiAgICAgICdBbiB1bmV4cGVjdGVkIGVycm9yIG9jY3VycmVkIHdoaWxlIHByb3Zpc2lvbmluZyB0aGUgc2FuZGJveCcsXG4gICAgICByZXF1ZXN0SWRcbiAgICApO1xuICB9XG59XG4iXX0=