/**
 * Lambda handler for syncing Lab EC2 instance status
 * Runs on a schedule to keep DynamoDB in sync with actual EC2 state
 *
 * This ensures the frontend always shows accurate instance status
 * without relying on user-triggered refreshes.
 */
export declare function handler(): Promise<{
    statusCode: number;
    body: string;
}>;
