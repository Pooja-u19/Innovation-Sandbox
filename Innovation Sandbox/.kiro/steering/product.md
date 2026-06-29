# Innovation Sandbox

AWS account provisioning and lifecycle management system that enables teams to quickly spin up isolated sandbox AWS accounts for experimentation and development.

## Core Capabilities

- **Account Provisioning**: Automated creation of sandbox AWS accounts via AWS Organizations
- **Budget Management**: Per-sandbox budget limits with 80% warning and 100% restriction thresholds
- **Lease Management**: Time-limited access with configurable duration and extension support (max 3 extensions)
- **Guardrails**: Service Control Policies (SCPs) automatically applied to restrict high-risk services
- **Automated Cleanup**: Scheduled cleanup of expired leases and budget-exceeded accounts
- **Notifications**: SNS-based alerts for budget warnings, lease reminders, and admin notifications

## Domain Model

The central entity is `SandboxConfiguration` which tracks:
- Sandbox and AWS account identifiers
- Owner information (ID, email, project name)
- Budget (limit and current spend)
- Lease (expiration date, extension count)
- Status lifecycle: PENDING → ACTIVE → WARNING → SUSPENDED → TERMINATED
