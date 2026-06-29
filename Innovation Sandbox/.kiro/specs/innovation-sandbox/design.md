# Design Document

## Overview

The Innovation Sandbox system is a serverless application that automates the provisioning, governance, and lifecycle management of isolated AWS accounts for experimentation. Built on AWS Organizations, the system provides a self-service portal backed by API Gateway and Lambda functions, with DynamoDB for state management and EventBridge for event-driven workflows.

The architecture follows a hub-and-spoke model where a central Hub Account orchestrates operations across multiple Sandbox Accounts within a dedicated Organizational Unit.

## Architecture

```mermaid
graph TB
    subgraph "Hub Account"
        Portal[Self-Service Portal<br/>S3 + CloudFront]
        API[API Gateway]
        
        subgraph "Lambda Functions"
            Provisioner[Sandbox Provisioner]
            Cleaner[Sandbox Cleaner]
            BudgetHandler[Budget Handler]
            Inventory[Inventory Service]
        end
        
        DDB[(DynamoDB<br/>Sandbox State)]
        EB[EventBridge]
        SNS[SNS Notifications]
    end
    
    subgraph "AWS Organizations"
        OU[Sandbox OU]
        SCP[Service Control Policies]
        
        subgraph "Sandbox Accounts"
            SA1[Sandbox 1]
            SA2[Sandbox 2]
            SA3[Sandbox N]
        end
    end
    
    Portal --> API
    API --> Provisioner
    API --> Inventory
    Provisioner --> DDB
    Provisioner --> OU
    EB --> Cleaner
    EB --> BudgetHandler
    Cleaner --> DDB
    Cleaner --> OU
    BudgetHandler --> SNS
    SCP --> SA1
    SCP --> SA2
    SCP --> SA3
```

## Components and Interfaces

### 1. Self-Service Portal

A static web application hosted on S3 with CloudFront distribution.

**Responsibilities:**
- Render sandbox request form
- Display user's sandbox inventory
- Show sandbox status and spend metrics
- Provide lease extension interface

### 2. API Gateway

RESTful API endpoints for sandbox operations.

**Endpoints:**
| Method | Path | Description |
|--------|------|-------------|
| POST | /sandboxes | Request new sandbox |
| GET | /sandboxes | List user's sandboxes |
| GET | /sandboxes/{id} | Get sandbox details |
| POST | /sandboxes/{id}/extend | Request lease extension |
| DELETE | /sandboxes/{id} | Request early termination |
| GET | /admin/sandboxes | List all sandboxes (admin) |

### 3. Sandbox Provisioner Lambda

Handles sandbox account creation workflow.

```typescript
interface ProvisionRequest {
  requesterId: string;
  requesterEmail: string;
  projectName: string;
  budgetLimit: number;
  leaseDurationDays: number;
}

interface ProvisionResult {
  sandboxId: string;
  accountId: string;
  status: SandboxStatus;
  accessUrl: string;
}
```

**Workflow:**
1. Validate request against policies
2. Create AWS account via Organizations API
3. Move account to Sandbox OU (applies SCPs)
4. Configure AWS Budget
5. Create IAM role for user access
6. Store sandbox record in DynamoDB
7. Send notification to user

### 4. Sandbox Cleaner Lambda

Handles sandbox cleanup on lease expiration.

```typescript
interface CleanupEvent {
  sandboxId: string;
  accountId: string;
  reason: 'lease_expired' | 'budget_exceeded' | 'manual_termination';
}

interface CleanupResult {
  sandboxId: string;
  resourcesTerminated: ResourceSummary[];
  finalStatus: SandboxStatus;
}
```

**Workflow:**
1. Assume role in sandbox account
2. Enumerate and terminate all resources
3. Move account to Suspended OU
4. Update DynamoDB record
5. Send cleanup summary notification

### 5. Budget Handler Lambda

Processes budget alerts from AWS Budgets.

```typescript
interface BudgetAlert {
  accountId: string;
  budgetName: string;
  thresholdPercentage: number;
  actualSpend: number;
  budgetLimit: number;
}
```

### 6. Inventory Service Lambda

Provides sandbox inventory queries.

```typescript
interface SandboxQuery {
  status?: SandboxStatus;
  ownerId?: string;
  createdAfter?: Date;
  createdBefore?: Date;
}

interface SandboxInventory {
  sandboxes: SandboxRecord[];
  totalCount: number;
}
```

## Data Models

### SandboxConfiguration

The core domain model representing a sandbox account.

```typescript
enum SandboxStatus {
  PENDING = 'PENDING',
  ACTIVE = 'ACTIVE',
  WARNING = 'WARNING',
  SUSPENDED = 'SUSPENDED',
  TERMINATED = 'TERMINATED'
}

interface SandboxConfiguration {
  sandboxId: string;           // UUID
  accountId: string;           // AWS Account ID (12 digits)
  ownerId: string;             // Requester's identity
  ownerEmail: string;          // For notifications
  projectName: string;         // User-provided name
  budgetLimit: number;         // In USD, positive integer
  currentSpend: number;        // Current spend amount
  leaseExpirationDate: Date;   // ISO 8601 timestamp
  status: SandboxStatus;
  guardrailPolicyIds: string[];// Applied SCP IDs
  extensionCount: number;      // Number of extensions granted
  createdAt: Date;
  updatedAt: Date;
}
```

### DynamoDB Table Schema

**Table: SandboxState**

| Attribute | Type | Key |
|-----------|------|-----|
| sandboxId | String | PK |
| accountId | String | GSI-PK |
| ownerId | String | GSI-PK |
| status | String | GSI-SK |
| leaseExpirationDate | String | GSI-SK |
| configuration | Map | - |

**Global Secondary Indexes:**
- `OwnerIndex`: ownerId (PK), status (SK)
- `StatusIndex`: status (PK), leaseExpirationDate (SK)
- `AccountIndex`: accountId (PK)

### JSON Schema for SandboxConfiguration

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "type": "object",
  "required": [
    "sandboxId",
    "accountId", 
    "ownerId",
    "ownerEmail",
    "projectName",
    "budgetLimit",
    "currentSpend",
    "leaseExpirationDate",
    "status",
    "guardrailPolicyIds",
    "extensionCount",
    "createdAt",
    "updatedAt"
  ],
  "properties": {
    "sandboxId": { "type": "string", "format": "uuid" },
    "accountId": { "type": "string", "pattern": "^[0-9]{12}$" },
    "ownerId": { "type": "string", "minLength": 1 },
    "ownerEmail": { "type": "string", "format": "email" },
    "projectName": { "type": "string", "minLength": 1, "maxLength": 100 },
    "budgetLimit": { "type": "integer", "minimum": 1 },
    "currentSpend": { "type": "number", "minimum": 0 },
    "leaseExpirationDate": { "type": "string", "format": "date-time" },
    "status": { 
      "type": "string", 
      "enum": ["PENDING", "ACTIVE", "WARNING", "SUSPENDED", "TERMINATED"] 
    },
    "guardrailPolicyIds": { 
      "type": "array", 
      "items": { "type": "string" }
    },
    "extensionCount": { "type": "integer", "minimum": 0 },
    "createdAt": { "type": "string", "format": "date-time" },
    "updatedAt": { "type": "string", "format": "date-time" }
  }
}
```



## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Valid provisioning produces complete sandbox record

*For any* valid provision request (with valid requester ID, email, project name, positive budget limit, and positive lease duration), the provisioning function SHALL produce a sandbox configuration containing: a valid UUID sandboxId, the requester as owner, the specified budget limit, a lease expiration date equal to current time plus lease duration, PENDING or ACTIVE status, and non-empty guardrail policy IDs.

**Validates: Requirements 1.1, 1.2, 1.3, 1.5**

### Property 2: Request validation rejects invalid requests

*For any* provision request with invalid parameters (empty requester ID, invalid email format, empty project name, non-positive budget limit, or non-positive lease duration), the validation function SHALL return a rejection result with a descriptive error message.

**Validates: Requirements 1.4**

### Property 3: Budget 80% threshold triggers warning

*For any* sandbox configuration where currentSpend >= 0.8 * budgetLimit and currentSpend < budgetLimit, the budget evaluation function SHALL return a WARNING alert type.

**Validates: Requirements 2.2**

### Property 4: Budget 100% threshold triggers restriction

*For any* sandbox configuration where currentSpend >= budgetLimit, the budget evaluation function SHALL return a RESTRICT alert type.

**Validates: Requirements 2.3**

### Property 5: Spend update persistence

*For any* sandbox configuration and new spend amount, after updating the spend, querying the sandbox SHALL return the updated spend amount.

**Validates: Requirements 2.4**

### Property 6: Expired lease triggers cleanup

*For any* sandbox configuration where leaseExpirationDate is before the current time and status is ACTIVE, the lease evaluation function SHALL return a cleanup-required result.

**Validates: Requirements 4.1**

### Property 7: Lease reminder within 7 days

*For any* sandbox configuration where leaseExpirationDate is within 7 days of current time and status is ACTIVE, the lease evaluation function SHALL return a reminder-required result.

**Validates: Requirements 4.5**

### Property 8: Lease extension updates expiration correctly

*For any* sandbox configuration with a valid lease expiration date and any positive extension duration in days, after applying the extension, the new leaseExpirationDate SHALL equal the original leaseExpirationDate plus the extension duration, and extensionCount SHALL be incremented by 1.

**Validates: Requirements 5.2**

### Property 9: Extension limit enforcement

*For any* sandbox configuration where extensionCount >= maximum allowed extensions (configured limit), an extension request SHALL be rejected.

**Validates: Requirements 5.3**

### Property 10: Inventory query returns complete records

*For any* set of sandbox configurations stored in the system, an inventory query SHALL return all sandboxes, and each returned sandbox SHALL include: accountId, ownerId, createdAt, leaseExpirationDate, and currentSpend.

**Validates: Requirements 6.1, 6.2**

### Property 11: Inventory filtering returns matching records

*For any* set of sandbox configurations and any filter criteria (status, ownerId, date range), the filtered query result SHALL contain only sandboxes that match all specified criteria, and SHALL contain all sandboxes that match the criteria.

**Validates: Requirements 6.4**

### Property 12: Serialization round-trip

*For any* valid SandboxConfiguration object, serializing to JSON and then deserializing back SHALL produce a SandboxConfiguration equivalent to the original.

**Validates: Requirements 7.1, 7.2, 7.3, 7.4, 8.1, 8.2, 8.3**

### Property 13: Deserialization validation

*For any* JSON string missing required fields or with incorrectly typed fields, deserialization SHALL fail with an error identifying the invalid or missing field.

**Validates: Requirements 7.4, 7.5**

## Error Handling

### Error Categories

| Category | HTTP Status | Handling Strategy |
|----------|-------------|-------------------|
| Validation Error | 400 | Return field-specific error messages |
| Authentication Error | 401 | Redirect to login |
| Authorization Error | 403 | Return permission denied message |
| Not Found | 404 | Return resource not found message |
| Conflict | 409 | Return conflict details (e.g., duplicate request) |
| AWS Service Error | 502 | Retry with exponential backoff, then fail gracefully |
| Internal Error | 500 | Log details, return generic error to user |

### Retry Strategy

For AWS API calls:
- Initial delay: 100ms
- Maximum retries: 3
- Backoff multiplier: 2
- Maximum delay: 5 seconds
- Retryable errors: Throttling, ServiceUnavailable, InternalError

### Error Response Format

```typescript
interface ErrorResponse {
  error: {
    code: string;
    message: string;
    details?: Record<string, string>;
    requestId: string;
  };
}
```

## Testing Strategy

### Unit Testing

Unit tests will verify specific examples and edge cases:

- **Validation functions**: Test boundary values for budget limits, lease durations
- **Date calculations**: Test lease expiration, extension calculations, reminder thresholds
- **Status transitions**: Test valid and invalid state transitions
- **Filter logic**: Test inventory filtering with various criteria combinations

### Property-Based Testing

Property-based tests will use **fast-check** library for TypeScript to verify universal properties across generated inputs.

**Configuration:**
- Minimum iterations: 100 per property
- Shrinking enabled for failure case minimization

**Test annotation format:**
Each property test must include a comment in this format:
```typescript
// **Feature: innovation-sandbox, Property {number}: {property_text}**
```

**Generator Strategy:**

1. **SandboxConfiguration Generator**: Generate valid configurations with:
   - UUID for sandboxId
   - 12-digit string for accountId
   - Non-empty strings for ownerId, ownerEmail (valid email format), projectName
   - Positive integers for budgetLimit
   - Non-negative numbers for currentSpend
   - Valid ISO dates for leaseExpirationDate, createdAt, updatedAt
   - Valid enum value for status
   - Array of strings for guardrailPolicyIds
   - Non-negative integer for extensionCount

2. **ProvisionRequest Generator**: Generate valid requests with constrained values

3. **Filter Criteria Generator**: Generate various filter combinations

**Properties to Test:**
- Property 1: Provisioning completeness
- Property 2: Validation rejection
- Property 3: 80% budget threshold
- Property 4: 100% budget threshold
- Property 5: Spend persistence
- Property 6: Lease expiration detection
- Property 7: Lease reminder detection
- Property 8: Extension date calculation
- Property 9: Extension limit enforcement
- Property 10: Inventory completeness
- Property 11: Filter correctness
- Property 12: Serialization round-trip
- Property 13: Deserialization validation

### Integration Testing

Integration tests will verify:
- API Gateway to Lambda integration
- Lambda to DynamoDB operations
- EventBridge rule triggering
- SNS notification delivery

### Test Organization

```
tests/
├── unit/
│   ├── validation.test.ts
│   ├── budget.test.ts
│   ├── lease.test.ts
│   └── inventory.test.ts
├── property/
│   ├── provisioning.property.test.ts
│   ├── budget.property.test.ts
│   ├── lease.property.test.ts
│   ├── inventory.property.test.ts
│   └── serialization.property.test.ts
└── integration/
    ├── api.integration.test.ts
    └── workflow.integration.test.ts
```
