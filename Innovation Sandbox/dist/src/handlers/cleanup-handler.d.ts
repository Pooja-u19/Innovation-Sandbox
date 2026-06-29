/**
 * Lambda handler for EventBridge scheduled events - Sandbox Cleanup
 *
 * Requirements: 4.1, 4.2, 4.3, 4.4
 */
import { ScheduledEvent, Context } from 'aws-lambda';
import { CleanupResult } from '../types';
/**
 * Result of the cleanup handler execution
 */
interface CleanupHandlerResult {
    processedCount: number;
    cleanedUp: CleanupResult[];
    reminders: string[];
    errors: Array<{
        sandboxId: string;
        error: string;
    }>;
}
/**
 * Lambda handler for scheduled cleanup events
 *
 * Workflow:
 * 1. Query sandboxes with ACTIVE status
 * 2. For each sandbox, evaluate lease status
 * 3. For expired leases, initiate cleanup
 * 4. For leases expiring soon, send reminders
 * 5. Return summary of actions taken
 */
export declare function handler(event: ScheduledEvent, context: Context): Promise<CleanupHandlerResult>;
export {};
