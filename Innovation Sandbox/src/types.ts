/**
 * Core domain types for the Innovation Sandbox system
 */

/**
 * Status of a sandbox account throughout its lifecycle
 */
export enum SandboxStatus {
  PENDING = 'PENDING',
  ACTIVE = 'ACTIVE',
  WARNING = 'WARNING',
  SUSPENDED = 'SUSPENDED',
  TERMINATED = 'TERMINATED'
}

/**
 * Status of a sandbox request
 */
export enum RequestStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED'
}

/**
 * Core domain model representing a sandbox account configuration
 */
export interface SandboxConfiguration {
  sandboxId: string;           // UUID
  accountId: string;           // AWS Account ID (12 digits)
  ownerId: string;             // Requester's identity
  ownerEmail: string;          // For notifications
  projectName: string;         // User-provided name
  budgetLimit: number;         // In USD, positive integer
  currentSpend: number;        // Current spend amount
  leaseExpirationDate: Date;   // Lease expiration timestamp
  status: SandboxStatus;
  guardrailPolicyIds: string[];// Applied SCP IDs
  extensionCount: number;      // Number of extensions granted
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
  requestId: string;           // UUID
  requesterId: string;         // User's email/ID
  requesterEmail: string;
  requesterName: string;
  projectName: string;
  projectDescription: string;
  budgetLimit: number;
  leaseDurationDays: number;
  justification: string;       // Business justification
  status: RequestStatus;
  reviewedBy?: string;         // Admin who reviewed
  reviewedAt?: Date;
  rejectionReason?: string;
  sandboxId?: string;          // Set when approved and sandbox created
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
