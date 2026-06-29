/**
 * Lambda handler for EventBridge scheduled events - Sandbox Cleanup
 * 
 * Requirements: 4.1, 4.2, 4.3, 4.4
 */

import { ScheduledEvent, Context } from 'aws-lambda';
import { randomUUID } from 'crypto';
import { DynamoDBSandboxRepository } from '../dynamodb-repository';
import { evaluateLease, LeaseEvaluationResult } from '../lease';
import {
  SandboxStatus,
  SandboxConfiguration,
  CleanupResult,
  ResourceSummary,
} from '../types';

// Initialize repository (will be reused across Lambda invocations)
const repository = new DynamoDBSandboxRepository();

/**
 * Result of the cleanup handler execution
 */
interface CleanupHandlerResult {
  processedCount: number;
  cleanedUp: CleanupResult[];
  reminders: string[];
  errors: Array<{ sandboxId: string; error: string }>;
}

/**
 * Simulates resource termination in a sandbox account
 * In production, this would use AWS SDK to enumerate and terminate resources
 * Requirements: 4.2
 */
async function terminateResources(sandbox: SandboxConfiguration): Promise<ResourceSummary[]> {
  // In production, this would:
  // 1. Assume role in the sandbox account
  // 2. Use AWS Resource Groups Tagging API to find all resources
  // 3. Terminate each resource type appropriately
  // 4. Return summary of terminated resources
  
  console.log(JSON.stringify({
    event: 'RESOURCE_TERMINATION_STARTED',
    sandboxId: sandbox.sandboxId,
    accountId: sandbox.accountId,
    timestamp: new Date().toISOString(),
  }));

  // Simulated resource termination
  const terminatedResources: ResourceSummary[] = [
    { resourceType: 'AWS::EC2::Instance', resourceId: 'simulated', status: 'terminated' },
    { resourceType: 'AWS::S3::Bucket', resourceId: 'simulated', status: 'deleted' },
    { resourceType: 'AWS::Lambda::Function', resourceId: 'simulated', status: 'deleted' },
  ];

  console.log(JSON.stringify({
    event: 'RESOURCE_TERMINATION_COMPLETED',
    sandboxId: sandbox.sandboxId,
    accountId: sandbox.accountId,
    resourceCount: terminatedResources.length,
    timestamp: new Date().toISOString(),
  }));

  return terminatedResources;
}

/**
 * Moves account to suspended OU
 * In production, this would use AWS Organizations API
 * Requirements: 4.3
 */
async function moveToSuspendedOU(sandbox: SandboxConfiguration): Promise<void> {
  // In production, this would:
  // 1. Use AWS Organizations MoveAccount API
  // 2. Move account from Sandbox OU to Suspended OU
  
  console.log(JSON.stringify({
    event: 'ACCOUNT_MOVED_TO_SUSPENDED_OU',
    sandboxId: sandbox.sandboxId,
    accountId: sandbox.accountId,
    timestamp: new Date().toISOString(),
  }));
}

/**
 * Sends cleanup summary notification to former owner
 * Requirements: 4.4
 */
async function sendCleanupNotification(
  sandbox: SandboxConfiguration,
  resources: ResourceSummary[]
): Promise<void> {
  // In production, this would use SNS or SES
  console.log(JSON.stringify({
    event: 'CLEANUP_NOTIFICATION_SENT',
    sandboxId: sandbox.sandboxId,
    ownerEmail: sandbox.ownerEmail,
    ownerId: sandbox.ownerId,
    projectName: sandbox.projectName,
    resourcesTerminated: resources.length,
    message: `Your sandbox "${sandbox.projectName}" has been cleaned up due to lease expiration.`,
    timestamp: new Date().toISOString(),
  }));
}

/**
 * Sends lease expiration reminder
 * Requirements: 4.5 (handled in lease evaluation)
 */
async function sendExpirationReminder(sandbox: SandboxConfiguration): Promise<void> {
  const daysUntilExpiration = Math.ceil(
    (sandbox.leaseExpirationDate.getTime() - Date.now()) / (24 * 60 * 60 * 1000)
  );

  console.log(JSON.stringify({
    event: 'EXPIRATION_REMINDER_SENT',
    sandboxId: sandbox.sandboxId,
    ownerEmail: sandbox.ownerEmail,
    ownerId: sandbox.ownerId,
    projectName: sandbox.projectName,
    daysUntilExpiration,
    leaseExpirationDate: sandbox.leaseExpirationDate.toISOString(),
    message: `Your sandbox "${sandbox.projectName}" will expire in ${daysUntilExpiration} days.`,
    timestamp: new Date().toISOString(),
  }));
}

/**
 * Processes cleanup for a single sandbox
 */
async function processCleanup(
  sandbox: SandboxConfiguration,
  requestId: string
): Promise<CleanupResult> {
  console.log(JSON.stringify({
    event: 'CLEANUP_STARTED',
    sandboxId: sandbox.sandboxId,
    accountId: sandbox.accountId,
    reason: 'lease_expired',
    requestId,
    timestamp: new Date().toISOString(),
  }));

  // Step 1: Terminate all resources (Requirements: 4.2)
  const terminatedResources = await terminateResources(sandbox);

  // Step 2: Move account to Suspended OU (Requirements: 4.3)
  await moveToSuspendedOU(sandbox);

  // Step 3: Update status to TERMINATED
  await repository.updateSandbox(sandbox.sandboxId, {
    status: SandboxStatus.TERMINATED,
  });

  // Step 4: Send cleanup notification (Requirements: 4.4)
  await sendCleanupNotification(sandbox, terminatedResources);

  console.log(JSON.stringify({
    event: 'CLEANUP_COMPLETED',
    sandboxId: sandbox.sandboxId,
    accountId: sandbox.accountId,
    resourcesTerminated: terminatedResources.length,
    requestId,
    timestamp: new Date().toISOString(),
  }));

  return {
    sandboxId: sandbox.sandboxId,
    resourcesTerminated: terminatedResources,
    finalStatus: SandboxStatus.TERMINATED,
  };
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
export async function handler(
  event: ScheduledEvent,
  context: Context
): Promise<CleanupHandlerResult> {
  const requestId = context.awsRequestId || randomUUID();
  const currentTime = new Date();

  console.log(JSON.stringify({
    event: 'CLEANUP_HANDLER_STARTED',
    requestId,
    timestamp: currentTime.toISOString(),
  }));

  const result: CleanupHandlerResult = {
    processedCount: 0,
    cleanedUp: [],
    reminders: [],
    errors: [],
  };

  try {
    // Query all active sandboxes
    const activeSandboxes = await repository.querySandboxesByStatus(SandboxStatus.ACTIVE);
    
    // Also check WARNING status sandboxes
    const warningSandboxes = await repository.querySandboxesByStatus(SandboxStatus.WARNING);
    
    const allSandboxes = [...activeSandboxes, ...warningSandboxes];
    result.processedCount = allSandboxes.length;

    for (const sandbox of allSandboxes) {
      try {
        const leaseResult = evaluateLease(sandbox, currentTime);

        if (leaseResult === LeaseEvaluationResult.CLEANUP_REQUIRED) {
          // Lease expired - initiate cleanup (Requirements: 4.1)
          const cleanupResult = await processCleanup(sandbox, requestId);
          result.cleanedUp.push(cleanupResult);
          
        } else if (leaseResult === LeaseEvaluationResult.REMINDER_REQUIRED) {
          // Lease expiring soon - send reminder
          await sendExpirationReminder(sandbox);
          result.reminders.push(sandbox.sandboxId);
        }
        
      } catch (error) {
        console.error(`Error processing sandbox ${sandbox.sandboxId}:`, error);
        result.errors.push({
          sandboxId: sandbox.sandboxId,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

  } catch (error) {
    console.error('Error in cleanup handler:', error);
    throw error;
  }

  console.log(JSON.stringify({
    event: 'CLEANUP_HANDLER_COMPLETED',
    requestId,
    processedCount: result.processedCount,
    cleanedUpCount: result.cleanedUp.length,
    remindersCount: result.reminders.length,
    errorsCount: result.errors.length,
    timestamp: new Date().toISOString(),
  }));

  return result;
}
