/**
 * Lambda handler for budget SNS notifications
 *
 * Requirements: 2.2, 2.3, 2.5
 */
import { SNSEvent, Context } from 'aws-lambda';
import { SandboxStatus } from '../types';
/**
 * Result of processing a budget alert
 */
interface BudgetAlertResult {
    accountId: string;
    sandboxId?: string;
    action: 'WARNING_SENT' | 'RESTRICTED' | 'NO_ACTION' | 'SANDBOX_NOT_FOUND';
    previousStatus?: SandboxStatus;
    newStatus?: SandboxStatus;
    error?: string;
}
/**
 * Lambda handler for budget alert SNS notifications
 *
 * Workflow:
 * 1. Parse BudgetAlert from SNS message
 * 2. Find sandbox by account ID
 * 3. Call evaluateBudget service
 * 4. Update sandbox status if needed
 * 5. Send notification to owner
 * 6. Log the event
 */
export declare function handler(event: SNSEvent, context: Context): Promise<{
    processed: number;
    results: BudgetAlertResult[];
}>;
export {};
