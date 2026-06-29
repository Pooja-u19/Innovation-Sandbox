/**
 * Budget evaluation logic for the Innovation Sandbox system
 * Requirements: 2.2, 2.3
 */

import { SandboxConfiguration } from './types';

/**
 * Result of budget evaluation
 */
export enum BudgetEvaluationResult {
  OK = 'OK',
  WARNING = 'WARNING',
  RESTRICT = 'RESTRICT'
}

/**
 * Budget threshold constants
 */
const WARNING_THRESHOLD = 0.8;  // 80%
const RESTRICT_THRESHOLD = 1.0; // 100%

/**
 * Evaluates the budget status of a sandbox configuration.
 * 
 * Returns:
 * - OK: when currentSpend < 80% of budgetLimit
 * - WARNING: when currentSpend >= 80% and < 100% of budgetLimit
 * - RESTRICT: when currentSpend >= 100% of budgetLimit
 * 
 * Requirements: 2.2, 2.3
 * 
 * @param config - The SandboxConfiguration to evaluate
 * @returns BudgetEvaluationResult indicating the budget status
 */
export function evaluateBudget(config: SandboxConfiguration): BudgetEvaluationResult {
  const spendRatio = config.currentSpend / config.budgetLimit;

  if (spendRatio >= RESTRICT_THRESHOLD) {
    return BudgetEvaluationResult.RESTRICT;
  }

  if (spendRatio >= WARNING_THRESHOLD) {
    return BudgetEvaluationResult.WARNING;
  }

  return BudgetEvaluationResult.OK;
}
