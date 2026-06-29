# Tech Stack

## Runtime & Language
- TypeScript 5.3+ with strict mode enabled
- Node.js (ES2022 target)
- CommonJS modules

## Infrastructure
- AWS CDK v2 for infrastructure as code
- AWS Lambda for serverless compute
- API Gateway for REST API
- DynamoDB for state persistence
- SNS for notifications
- EventBridge for scheduled operations
- AWS Organizations for account management

## Dependencies
- `aws-cdk-lib` / `constructs` - CDK infrastructure
- `@aws-sdk/client-dynamodb` - DynamoDB SDK v3
- `@types/aws-lambda` - Lambda type definitions
- `fast-check` - Property-based testing

## Testing
- Vitest as test runner
- Property-based tests using fast-check
- Tests located in `tests/property/`, `tests/unit/`, `tests/integration/`

## Common Commands

```bash
# Build TypeScript
npm run build

# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# CDK commands
npm run cdk synth      # Synthesize CloudFormation
npm run cdk deploy     # Deploy stack
npm run cdk diff       # Show changes
```

## TypeScript Configuration
- Strict null checks enabled
- No implicit any
- No implicit returns
- Source maps inlined
- Output to `dist/` directory
