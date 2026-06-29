/**
 * Budget evaluation logic for the Innovation Sandbox system
 * Requirements: 2.2, 2.3
 */
import { SandboxConfiguration } from './types';
/**
 * Result of budget evaluation
 */
export declare enum BudgetEvaluationResult {
    OK = "OK",
    WARNING = "WARNING",
    RESTRICT = "RESTRICT"
}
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
export declare function evaluateBudget(config: SandboxConfiguration): BudgetEvaluationResult;
