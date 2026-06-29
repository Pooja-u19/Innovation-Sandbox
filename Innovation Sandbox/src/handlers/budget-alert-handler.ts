/**
 * Lambda handler for budget SNS notifications
 * 
 * Requirements: 2.2, 2.3, 2.5
 */

import { SNSEvent, SNSEventRecord, Context } from 'aws-lambda';
import { randomUUID } from 'crypto';
import { DynamoDBSandboxRepository } from '../dynamodb-repository';
import { evaluateBudget, BudgetEvaluationResult } from '../budget';
import { BudgetAlert, SandboxStatus, SandboxConfiguration } from '../types';

// Initialize repository (will be reused across Lambda invocations)
const repository = new DynamoDBSandboxRepository();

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
 * Parses a BudgetAlert from SNS message
 */
function parseBudgetAlert(record: SNSEventRecord): BudgetAlert | null {
  try {
    const message = JSON.parse(record.Sns.Message);
    
    // AWS Budget notification format
    // The actual format depends on how AWS Budgets is configured
    return {
      accountId: message.accountId || message.Account,
      budgetName: message.budgetName || message.BudgetName,
      thresholdPercentage: parseFloat(message.thresholdPercentage || message.Threshold || '0'),
      actualSpend: parseFloat(message.actualSpend || message.ActualSpend || '0'),
      budgetLimit: parseFloat(message.budgetLimit || message.BudgetLimit || '0'),
    };
  } catch (error) {
    console.error('Failed to parse budget alert:', error);
    return null;
  }
}

/**
 * Logs budget alert event for audit purposes
 * Requirements: 2.5
 */
function logBudgetAlertEvent(
  alert: BudgetAlert,
  sandboxId: string | undefined,
  action: string,
  requestId: string
): void {
  console.log(JSON.stringify({
    event: 'BUDGET_ALERT',
    accountId: alert.accountId,
    sandboxId,
    budgetName: alert.budgetName,
    thresholdPercentage: alert.thresholdPercentage,
    actualSpend: alert.actualSpend,
    budgetLimit: alert.budgetLimit,
    action,
    requestId,
    timestamp: new Date().toISOString(),
  }));
}

/**
 * Sends notification to sandbox owner
 * In production, this would use SNS or SES
 */
async function sendOwnerNotification(
  sandbox: SandboxConfiguration,
  alert: BudgetAlert,
  action: 'WARNING' | 'RESTRICTED'
): Promise<void> {
  // Log notification for now - in production, integrate with SNS/SES
  console.log(JSON.stringify({
    event: 'OWNER_NOTIFICATION',
    type: action,
    sandboxId: sandbox.sandboxId,
    ownerEmail: sandbox.ownerEmail,
    ownerId: sandbox.ownerId,
    message: action === 'WARNING'
      ? `Your sandbox ${sandbox.projectName} has reached ${alert.thresholdPercentage}% of its budget limit.`
      : `Your sandbox ${sandbox.projectName} has exceeded its budget limit and has been restricted.`,
    timestamp: new Date().toISOString(),
  }));
}

/**
 * Finds sandbox by account ID
 */
async function findSandboxByAccountId(accountId: string): Promise<SandboxConfiguration | undefined> {
  // Query all active statuses to find the sandbox
  const statuses = [SandboxStatus.ACTIVE, SandboxStatus.WARNING, SandboxStatus.PENDING];
  
  for (const status of statuses) {
    const sandboxes = await repository.querySandboxesByStatus(status);
    const found = sandboxes.find(s => s.accountId === accountId);
    if (found) {
      return found;
    }
  }
  
  return undefined;
}

/**
 * Processes a single budget alert
 */
async function processBudgetAlert(
  alert: BudgetAlert,
  requestId: string
): Promise<BudgetAlertResult> {
  // Find sandbox by account ID
  const sandbox = await findSandboxByAccountId(alert.accountId);
  
  if (!sandbox) {
    logBudgetAlertEvent(alert, undefined, 'SANDBOX_NOT_FOUND', requestId);
    return {
      accountId: alert.accountId,
      action: 'SANDBOX_NOT_FOUND',
    };
  }

  // Update current spend in sandbox
  const updatedSandbox: SandboxConfiguration = {
    ...sandbox,
    currentSpend: alert.actualSpend,
  };

  // Evaluate budget status
  const budgetResult = evaluateBudget(updatedSandbox);
  const previousStatus = sandbox.status;
  let newStatus = sandbox.status;
  let action: BudgetAlertResult['action'] = 'NO_ACTION';

  if (budgetResult === BudgetEvaluationResult.RESTRICT) {
    // Budget exceeded - restrict the sandbox
    newStatus = SandboxStatus.SUSPENDED;
    action = 'RESTRICTED';
    
    await repository.updateSandbox(sandbox.sandboxId, {
      currentSpend: alert.actualSpend,
      status: SandboxStatus.SUSPENDED,
    });

    await sendOwnerNotification(updatedSandbox, alert, 'RESTRICTED');
    
  } else if (budgetResult === BudgetEvaluationResult.WARNING) {
    // Budget at warning threshold
    newStatus = SandboxStatus.WARNING;
    action = 'WARNING_SENT';
    
    await repository.updateSandbox(sandbox.sandboxId, {
      currentSpend: alert.actualSpend,
      status: SandboxStatus.WARNING,
    });

    await sendOwnerNotification(updatedSandbox, alert, 'WARNING');
    
  } else {
    // Just update the spend amount
    await repository.updateSandbox(sandbox.sandboxId, {
      currentSpend: alert.actualSpend,
    });
  }

  logBudgetAlertEvent(alert, sandbox.sandboxId, action, requestId);

  return {
    accountId: alert.accountId,
    sandboxId: sandbox.sandboxId,
    action,
    previousStatus,
    newStatus,
  };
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
export async function handler(
  event: SNSEvent,
  context: Context
): Promise<{ processed: number; results: BudgetAlertResult[] }> {
  const requestId = context.awsRequestId || randomUUID();
  const results: BudgetAlertResult[] = [];

  for (const record of event.Records) {
    const alert = parseBudgetAlert(record);
    
    if (!alert) {
      console.error('Failed to parse budget alert from record:', record);
      results.push({
        accountId: 'unknown',
        action: 'NO_ACTION',
        error: 'Failed to parse budget alert',
      });
      continue;
    }

    try {
      const result = await processBudgetAlert(alert, requestId);
      results.push(result);
    } catch (error) {
      console.error('Error processing budget alert:', error);
      results.push({
        accountId: alert.accountId,
        action: 'NO_ACTION',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  return {
    processed: results.length,
    results,
  };
}
