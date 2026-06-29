export enum SandboxStatus {
  PENDING = 'PENDING',
  ACTIVE = 'ACTIVE',
  WARNING = 'WARNING',
  SUSPENDED = 'SUSPENDED',
  TERMINATED = 'TERMINATED'
}

export enum RequestStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED'
}

export interface SandboxRequestRecord {
  requestId: string;
  requesterId: string;
  requesterEmail: string;
  requesterName: string;
  projectName: string;
  projectDescription?: string;
  budgetLimit: number;
  leaseDurationDays: number;
  justification?: string;
  status: RequestStatus;
  sandboxId?: string;
  rejectionReason?: string;
  createdAt: string;
}

export interface SandboxRecord {
  sandboxId: string;
  accountId: string;
  ownerId: string;
  ownerEmail: string;
  projectName: string;
  budgetLimit: number;
  currentSpend: number;
  leaseExpirationDate: string;
  status: SandboxStatus;
  extensionCount: number;
  createdAt: string;
  accessUrl?: string;
  roleArn?: string;
}

export interface ProvisionRequest {
  requesterId: string;
  requesterEmail: string;
  projectName: string;
  budgetLimit: number;
  leaseDurationDays: number;
}

export interface ProvisionResponse {
  sandboxId: string;
  accountId: string;
  status: SandboxStatus;
  accessUrl: string;
  roleArn?: string;
  message: string;
}

/**
 * Per-user, per-exercise completion record returned by the grading endpoints.
 */
export interface LabProgressRecord {
  userId: string;
  progressKey: string;
  courseId: string;
  courseName: string;
  moduleId?: string;
  exerciseId: string;
  exerciseTitle: string;
  labId: string;
  status: 'passed' | 'failed';
  score: number;
  maxScore: number;
  attempts: number;
  output: string;
  userEmail: string;
  verifiedAt: string;
}
