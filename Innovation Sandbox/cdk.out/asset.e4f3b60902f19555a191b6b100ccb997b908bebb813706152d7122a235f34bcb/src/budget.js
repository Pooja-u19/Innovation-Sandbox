"use strict";
/**
 * Budget evaluation logic for the Innovation Sandbox system
 * Requirements: 2.2, 2.3
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.BudgetEvaluationResult = void 0;
exports.evaluateBudget = evaluateBudget;
/**
 * Result of budget evaluation
 */
var BudgetEvaluationResult;
(function (BudgetEvaluationResult) {
    BudgetEvaluationResult["OK"] = "OK";
    BudgetEvaluationResult["WARNING"] = "WARNING";
    BudgetEvaluationResult["RESTRICT"] = "RESTRICT";
})(BudgetEvaluationResult || (exports.BudgetEvaluationResult = BudgetEvaluationResult = {}));
/**
 * Budget threshold constants
 */
const WARNING_THRESHOLD = 0.8; // 80%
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
function evaluateBudget(config) {
    const spendRatio = config.currentSpend / config.budgetLimit;
    if (spendRatio >= RESTRICT_THRESHOLD) {
        return BudgetEvaluationResult.RESTRICT;
    }
    if (spendRatio >= WARNING_THRESHOLD) {
        return BudgetEvaluationResult.WARNING;
    }
    return BudgetEvaluationResult.OK;
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYnVkZ2V0LmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vc3JjL2J1ZGdldC50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUE7OztHQUdHOzs7QUFnQ0gsd0NBWUM7QUF4Q0Q7O0dBRUc7QUFDSCxJQUFZLHNCQUlYO0FBSkQsV0FBWSxzQkFBc0I7SUFDaEMsbUNBQVMsQ0FBQTtJQUNULDZDQUFtQixDQUFBO0lBQ25CLCtDQUFxQixDQUFBO0FBQ3ZCLENBQUMsRUFKVyxzQkFBc0Isc0NBQXRCLHNCQUFzQixRQUlqQztBQUVEOztHQUVHO0FBQ0gsTUFBTSxpQkFBaUIsR0FBRyxHQUFHLENBQUMsQ0FBRSxNQUFNO0FBQ3RDLE1BQU0sa0JBQWtCLEdBQUcsR0FBRyxDQUFDLENBQUMsT0FBTztBQUV2Qzs7Ozs7Ozs7Ozs7O0dBWUc7QUFDSCxTQUFnQixjQUFjLENBQUMsTUFBNEI7SUFDekQsTUFBTSxVQUFVLEdBQUcsTUFBTSxDQUFDLFlBQVksR0FBRyxNQUFNLENBQUMsV0FBVyxDQUFDO0lBRTVELElBQUksVUFBVSxJQUFJLGtCQUFrQixFQUFFLENBQUM7UUFDckMsT0FBTyxzQkFBc0IsQ0FBQyxRQUFRLENBQUM7SUFDekMsQ0FBQztJQUVELElBQUksVUFBVSxJQUFJLGlCQUFpQixFQUFFLENBQUM7UUFDcEMsT0FBTyxzQkFBc0IsQ0FBQyxPQUFPLENBQUM7SUFDeEMsQ0FBQztJQUVELE9BQU8sc0JBQXNCLENBQUMsRUFBRSxDQUFDO0FBQ25DLENBQUMiLCJzb3VyY2VzQ29udGVudCI6WyIvKipcbiAqIEJ1ZGdldCBldmFsdWF0aW9uIGxvZ2ljIGZvciB0aGUgSW5ub3ZhdGlvbiBTYW5kYm94IHN5c3RlbVxuICogUmVxdWlyZW1lbnRzOiAyLjIsIDIuM1xuICovXG5cbmltcG9ydCB7IFNhbmRib3hDb25maWd1cmF0aW9uIH0gZnJvbSAnLi90eXBlcyc7XG5cbi8qKlxuICogUmVzdWx0IG9mIGJ1ZGdldCBldmFsdWF0aW9uXG4gKi9cbmV4cG9ydCBlbnVtIEJ1ZGdldEV2YWx1YXRpb25SZXN1bHQge1xuICBPSyA9ICdPSycsXG4gIFdBUk5JTkcgPSAnV0FSTklORycsXG4gIFJFU1RSSUNUID0gJ1JFU1RSSUNUJ1xufVxuXG4vKipcbiAqIEJ1ZGdldCB0aHJlc2hvbGQgY29uc3RhbnRzXG4gKi9cbmNvbnN0IFdBUk5JTkdfVEhSRVNIT0xEID0gMC44OyAgLy8gODAlXG5jb25zdCBSRVNUUklDVF9USFJFU0hPTEQgPSAxLjA7IC8vIDEwMCVcblxuLyoqXG4gKiBFdmFsdWF0ZXMgdGhlIGJ1ZGdldCBzdGF0dXMgb2YgYSBzYW5kYm94IGNvbmZpZ3VyYXRpb24uXG4gKiBcbiAqIFJldHVybnM6XG4gKiAtIE9LOiB3aGVuIGN1cnJlbnRTcGVuZCA8IDgwJSBvZiBidWRnZXRMaW1pdFxuICogLSBXQVJOSU5HOiB3aGVuIGN1cnJlbnRTcGVuZCA+PSA4MCUgYW5kIDwgMTAwJSBvZiBidWRnZXRMaW1pdFxuICogLSBSRVNUUklDVDogd2hlbiBjdXJyZW50U3BlbmQgPj0gMTAwJSBvZiBidWRnZXRMaW1pdFxuICogXG4gKiBSZXF1aXJlbWVudHM6IDIuMiwgMi4zXG4gKiBcbiAqIEBwYXJhbSBjb25maWcgLSBUaGUgU2FuZGJveENvbmZpZ3VyYXRpb24gdG8gZXZhbHVhdGVcbiAqIEByZXR1cm5zIEJ1ZGdldEV2YWx1YXRpb25SZXN1bHQgaW5kaWNhdGluZyB0aGUgYnVkZ2V0IHN0YXR1c1xuICovXG5leHBvcnQgZnVuY3Rpb24gZXZhbHVhdGVCdWRnZXQoY29uZmlnOiBTYW5kYm94Q29uZmlndXJhdGlvbik6IEJ1ZGdldEV2YWx1YXRpb25SZXN1bHQge1xuICBjb25zdCBzcGVuZFJhdGlvID0gY29uZmlnLmN1cnJlbnRTcGVuZCAvIGNvbmZpZy5idWRnZXRMaW1pdDtcblxuICBpZiAoc3BlbmRSYXRpbyA+PSBSRVNUUklDVF9USFJFU0hPTEQpIHtcbiAgICByZXR1cm4gQnVkZ2V0RXZhbHVhdGlvblJlc3VsdC5SRVNUUklDVDtcbiAgfVxuXG4gIGlmIChzcGVuZFJhdGlvID49IFdBUk5JTkdfVEhSRVNIT0xEKSB7XG4gICAgcmV0dXJuIEJ1ZGdldEV2YWx1YXRpb25SZXN1bHQuV0FSTklORztcbiAgfVxuXG4gIHJldHVybiBCdWRnZXRFdmFsdWF0aW9uUmVzdWx0Lk9LO1xufVxuIl19