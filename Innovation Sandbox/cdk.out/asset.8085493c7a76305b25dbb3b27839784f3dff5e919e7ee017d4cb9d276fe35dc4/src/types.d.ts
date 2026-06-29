/**
 * Core domain types for the Innovation Sandbox system
 */
/**
 * Status of a sandbox account throughout its lifecycle
 */
export declare enum SandboxStatus {
    PENDING = "PENDING",
    ACTIVE = "ACTIVE",
    WARNING = "WARNING",
    SUSPENDED = "SUSPENDED",
    TERMINATED = "TERMINATED"
}
/**
 * Status of a sandbox request
 */
export declare enum RequestStatus {
    PENDING = "PENDING",
    APPROVED = "APPROVED",
    REJECTED = "REJECTED"
}
/**
 * Core domain model representing a sandbox account configuration
 */
export interface SandboxConfiguration {
    sandboxId: string;
    accountId: string;
    ownerId: string;
    ownerEmail: string;
    projectName: string;
    budgetLimit: number;
    currentSpend: number;
    leaseExpirationDate: Date;
    status: SandboxStatus;
    guardrailPolicyIds: string[];
    extensionCount: number;
    createdAt: Date;
    updatedAt: Date;
}
/**
 * Request to provision a new sandbox account
 */
export interface ProvisionRequest {
    requesterId: string;
    requesterEmail: string;
    projectName: string;
    budgetLimit: number;
    leaseDurationDays: number;
}
/**
 * Sandbox request awaiting approval
 */
export interface SandboxRequest {
    requestId: string;
    requesterId: string;
    requesterEmail: string;
    requesterName: string;
    projectName: string;
    projectDescription: string;
    budgetLimit: number;
    leaseDurationDays: number;
    justification: string;
    status: RequestStatus;
    reviewedBy?: string;
    reviewedAt?: Date;
    rejectionReason?: string;
    sandboxId?: string;
    createdAt: Date;
    updatedAt: Date;
}
/**
 * Result of a sandbox provisioning operation
 */
export interface ProvisionResult {
    sandboxId: string;
    accountId: string;
    status: SandboxStatus;
    accessUrl: string;
    configuration: SandboxConfiguration;
}
/**
 * Reason for sandbox cleanup
 */
export type CleanupReason = 'lease_expired' | 'budget_exceeded' | 'manual_termination';
/**
 * Event triggering sandbox cleanup
 */
export interface CleanupEvent {
    sandboxId: string;
    accountId: string;
    reason: CleanupReason;
}
/**
 * Summary of a terminated resource
 */
export interface ResourceSummary {
    resourceType: string;
    resourceId: string;
    status: string;
}
/**
 * Result of a sandbox cleanup operation
 */
export interface CleanupResult {
    sandboxId: string;
    resourcesTerminated: ResourceSummary[];
    finalStatus: SandboxStatus;
}
/**
 * Budget alert notification from AWS Budgets
 */
export interface BudgetAlert {
    accountId: string;
    budgetName: string;
    thresholdPercentage: number;
    actualSpend: number;
    budgetLimit: number;
}
/**
 * Query parameters for sandbox inventory
 */
export interface SandboxQuery {
    status?: SandboxStatus;
    ownerId?: string;
    createdAfter?: Date;
    createdBefore?: Date;
}
/**
 * Sandbox record for inventory display
 */
export interface SandboxRecord {
    sandboxId: string;
    accountId: string;
    ownerId: string;
    ownerEmail: string;
    projectName: string;
    budgetLimit: number;
    currentSpend: number;
    leaseExpirationDate: Date;
    status: SandboxStatus;
    createdAt: Date;
}
/**
 * Result of a sandbox inventory query
 */
export interface SandboxInventory {
    sandboxes: SandboxRecord[];
    totalCount: number;
}
/**
 * Error response format for API responses
 */
export interface ErrorResponse {
    error: {
        code: string;
        message: string;
        details?: Record<string, string>;
        requestId: string;
    };
}
