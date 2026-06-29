# Project Structure

```
├── src/
│   ├── index.ts                 # Main exports barrel
│   ├── types.ts                 # Core domain types and interfaces
│   ├── handlers/                # Lambda function handlers
│   │   ├── provision-handler.ts
│   │   ├── inventory-handler.ts
│   │   ├── extension-handler.ts
│   │   ├── budget-alert-handler.ts
│   │   └── cleanup-handler.ts
│   ├── infrastructure/          # CDK stack definitions
│   │   ├── main-stack.ts        # Orchestrates all stacks
│   │   ├── api-stack.ts         # API Gateway + Lambda
│   │   ├── dynamodb-stack.ts    # DynamoDB tables
│   │   ├── eventbridge-stack.ts # Scheduled events
│   │   ├── notifications-stack.ts
│   │   └── organizations-stack.ts
│   ├── budget.ts                # Budget evaluation logic
│   ├── lease.ts                 # Lease evaluation and extension
│   ├── provisioning.ts          # Sandbox provisioning service
│   ├── validation.ts            # Request validation
│   ├── repository.ts            # Repository interface + in-memory impl
│   ├── dynamodb-repository.ts   # DynamoDB repository implementation
│   ├── serialization.ts         # Data serialization utilities
│   └── inventory.ts             # Inventory query logic
├── tests/
│   ├── property/                # Property-based tests (fast-check)
│   ├── unit/                    # Unit tests
│   └── integration/             # Integration tests
├── bin/                         # CDK app entry point
└── dist/                        # Compiled output
```

## Conventions

- Domain logic in root `src/` files (budget.ts, lease.ts, etc.)
- Lambda handlers in `src/handlers/` - one file per endpoint
- CDK stacks in `src/infrastructure/` - one file per AWS service group
- Barrel exports via `index.ts` files
- Property tests named `*.property.test.ts`
- Each source file documents which requirements it implements via JSDoc comments
