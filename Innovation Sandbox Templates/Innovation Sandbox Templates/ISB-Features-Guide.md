# Innovation Sandbox on AWS — Features & Usage Guide

## Official Documentation Links

- [Solution Overview](https://docs.aws.amazon.com/solutions/latest/innovation-sandbox-on-aws/)
- [Concepts & Definitions](https://docs.aws.amazon.com/solutions/latest/innovation-sandbox-on-aws/concepts-and-definitions.html)
- [Administrator Guide](https://docs.aws.amazon.com/solutions/latest/innovation-sandbox-on-aws/administrator-guide.html)
- [Manager Guide](https://docs.aws.amazon.com/solutions/latest/innovation-sandbox-on-aws/manager-guide.html)
- [User Guide](https://docs.aws.amazon.com/solutions/latest/innovation-sandbox-on-aws/user-section.html)
- [Account Lifecycle](https://docs.aws.amazon.com/solutions/latest/innovation-sandbox-on-aws/account-lifecycle-in-isb.html)
- [Troubleshooting](https://docs.aws.amazon.com/solutions/latest/innovation-sandbox-on-aws/troubleshooting.html)
- [GitHub Repository](https://github.com/aws-solutions/innovation-sandbox-on-aws)

---

## Three User Roles

| Role | What they can do |
|------|-----------------|
| **Admin** | Everything — onboard accounts, manage settings, create templates, approve requests, register blueprints, assign leases, view costs |
| **Manager** | Create lease templates, approve/reject requests, assign leases to users, manage leases, view costs |
| **User** | Request leases from available templates, view own leases, log into sandbox accounts |

---

## Key Concepts

### Sandbox Account
An isolated AWS account from your Organization that users get temporary access to. These accounts are recycled after use — all resources are wiped clean via AWS Nuke.

### Lease
A temporary allocation of a sandbox account to a user. Has a budget limit and/or time duration. When the lease expires or budget is exceeded, the account is cleaned up and returned to the pool.

### Lease Template
A reusable configuration that defines the rules for a lease — budget limits, duration, approval requirements, thresholds, and optional blueprints. Managers create these, users pick from them.

### Blueprint
A CloudFormation StackSet that auto-deploys infrastructure into the sandbox account when a lease is approved. Example: pre-deploy a VPC, an EC2 instance, and an S3 bucket so the user has a ready-to-use environment.

### Account Pool
The collection of AWS accounts managed by ISB. Accounts cycle through states: Entry → CleanUp → Available → Active → CleanUp → Available (recycled).

---

## Account States

| State | Meaning |
|-------|---------|
| **Available** | Ready to be leased to a user |
| **Active** | Currently in use by a user |
| **Frozen** | User access revoked but account preserved (for review by admin/manager) |
| **CleanUp** | Being wiped by AWS Nuke |
| **Quarantine** | Cleanup failed — admin needs to manually fix remaining resources |

---

## Lease States

| State | Meaning |
|-------|---------|
| **Active** | User is using the sandbox account |
| **Frozen** | User lost access, but account resources still exist (admin/manager can review) |
| **Pending Approval** | Waiting for manager/admin to approve |
| **Approval Denied** | Request was rejected |
| **Lease Duration Expired** | Time ran out, cleanup started |
| **Lease Manually Terminated** | Admin/manager ended the lease early |
| **Account Quarantined** | Cleanup failed, needs manual intervention |
| **Account Manually Ejected** | Admin removed the account from the pool |

---

## Feature Walkthrough with Example Scenarios

### 1. Onboarding Accounts (Admin)

**Scenario**: You have 5 AWS accounts you want to use as sandboxes.

**Steps**:
1. In AWS Organizations (Management account), move the 5 accounts into the **Entry** OU under `<namespace>_InnovationSandboxAccountPool`
2. In the ISB web UI, go to **Administration** → **Accounts**
3. Click **Add accounts** — you'll see the 5 accounts from the Entry OU
4. Select them and click **Register**
5. The accounts go through initial cleanup (AWS Nuke wipes them clean)
6. Once cleanup succeeds, they move to **Available** state

**If cleanup fails**: Accounts go to Quarantine. Check CloudWatch Logs Insights for the failed resources, update the Nuke config in AppConfig to filter them out, then retry cleanup from the Accounts page.

---

### 2. Creating a Lease Template (Manager/Admin)

**Scenario**: You want to create a "Developer Sandbox" template — $50 budget, 7 days, requires approval.

**Steps**:
1. Go to **Lease Templates** → **Add new lease template**
2. Basic Details:
   - Name: `Developer Sandbox`
   - Requires Approval: Yes
   - Visibility: Public (so users can see and request it)
3. Blueprint: Skip (or select one if you have pre-configured StackSets)
4. Budget Settings:
   - Maximum Spend: `$50`
   - Add threshold at `$40` → action: **Send Alert** (warns user at 80%)
   - The $50 max automatically creates a terminate threshold
5. Lease Duration:
   - Maximum Duration: `168 hours` (7 days)
   - Add threshold at `24 hours remaining` → action: **Send Alert**
   - Add threshold at `5 hours remaining` → action: **Freeze Lease**
6. Cost Report Group: optional
7. Review and submit

**What happens when thresholds are hit**:
- At $40 spent → user gets an email alert
- At $50 spent → account is terminated and cleaned up
- At 24 hours remaining → user gets an email alert
- At 5 hours remaining → account is frozen (user loses access, admin can review)
- At 0 hours remaining → account is terminated and cleaned up

---

### 3. Creating a "Quick Test" Template (No Approval)

**Scenario**: You want a low-risk template for quick experiments — $10 budget, 4 hours, no approval needed.

**Steps**:
1. **Lease Templates** → **Add new lease template**
2. Basic Details:
   - Name: `Quick Test`
   - Requires Approval: **No** (auto-approved)
   - Visibility: Public
3. Budget: $10, alert at $8
4. Duration: 4 hours, alert at 1 hour remaining
5. Submit

Users can request this and immediately get an account — no waiting for approval.

---

### 4. Creating a Private Template for Workshops (Manager/Admin)

**Scenario**: You're running a workshop and want to pre-assign accounts to 20 participants.

**Steps**:
1. Create a lease template:
   - Name: `Workshop - March 2026`
   - Visibility: **Private** (users can't see or request this)
   - Requires Approval: No
   - Budget: $25
   - Duration: 8 hours
   - Blueprint: select a StackSet that deploys workshop resources (VPC, Cloud9, etc.)
2. Go to **Leases** → **Assign lease**
3. Select the `Workshop - March 2026` template
4. Enter each participant's email (must exist in IAM Identity Center)
5. Submit — each participant gets an account immediately with pre-deployed resources

---

### 5. Requesting a Lease (User)

**Scenario**: A developer wants a sandbox account to test a new architecture.

**Steps**:
1. Log into ISB via the CloudFront URL
2. Click **Request a new account**
3. Browse available lease templates (only Public ones are visible)
4. Select `Developer Sandbox`
5. Accept the Terms of Service
6. Add a comment: "Testing new microservices architecture"
7. Submit

**If approval required**: Status shows "Pending Approval" — wait for a manager/admin to approve.
**If no approval required**: Account is immediately assigned and status shows "Active".

---

### 6. Logging Into a Sandbox Account (User)

**Scenario**: Your lease is approved and active.

**Steps**:
1. On the home page, find your active lease
2. Click **Login to account** — redirects to AWS Access Portal
3. Choose a role (e.g., the user permission set)
4. You're now in the sandbox AWS console
5. For CLI access: click **Access keys** next to the role to get temporary credentials

---

### 7. Approving/Rejecting Requests (Manager/Admin)

**Scenario**: A user requested a Developer Sandbox and it needs approval.

**Steps**:
1. Go to **Approvals** in the left menu
2. Select the pending request
3. Review the user's comment and the template configuration
4. Under **Actions**, choose **Approve request(s)** or **Deny request(s)**
5. Confirm

If approved, an available account is assigned to the user. If denied, the user sees "Approval Denied".

---

### 8. Managing Active Leases (Manager/Admin)

**Scenario**: A user's lease is active but you need to intervene.

**Available actions from Leases page**:
- **Freeze**: Revoke user access but keep resources (for investigation)
- **Unfreeze**: Restore user access to a frozen lease
- **Terminate**: End the lease and start cleanup
- **Update**: Change budget, extend duration, modify thresholds, or update cost report group

**Example — extending a lease**:
1. Go to **Leases** → select the lease
2. **Actions** → **Update**
3. Increase duration from 168 hours to 336 hours (14 days)
4. Save

---

### 9. Registering Blueprints (Admin)

**Scenario**: You want sandbox accounts to come pre-loaded with a VPC, an EC2 instance, and an S3 bucket.

**Prerequisites**: Create a self-managed CloudFormation StackSet in the Hub account first.

```bash
aws cloudformation create-stack-set \
  --stack-set-name dev-environment-blueprint \
  --template-url https://s3.amazonaws.com/my-bucket/dev-env.yaml \
  --administration-role-arn arn:aws:iam::<HUB-ACCOUNT-ID>:role/InnovationSandbox-<NAMESPACE>-IntermediateRole \
  --execution-role-name InnovationSandbox-<NAMESPACE>-SandboxAccountRole \
  --managed-execution Active=true \
  --capabilities CAPABILITY_IAM
```

**Register in ISB**:
1. **Administration** → **Blueprints** → **Register blueprint**
2. Enter name: `Dev Environment`
3. Select the StackSet you created
4. Configure deployment regions and timeout
5. Submit

Now managers can associate this blueprint with lease templates.

---

### 10. Managing Settings (Admin)

Settings are managed via **AWS AppConfig** in the Hub account. Three configuration profiles:

**Global Configuration** — controls:
- `maintenanceMode`: true/false — restrict access to admins only
- `termsOfService`: custom text shown to users
- `leases.maxBudget`: global max budget cap (e.g., $50)
- `leases.maxDurationHours`: global max duration cap (e.g., 168 hours)
- `leases.maxLeasesPerUser`: how many concurrent leases per user (e.g., 3)
- `notification.emailFrom`: SES verified email for notifications
- `cleanup.*`: AWS Nuke retry settings

**Nuke Configuration** — controls how AWS Nuke cleans accounts:
- Which resource types to exclude
- Which resources to filter/protect
- Region settings

**Reporting Configuration** — controls cost report groups for chargeback

To modify: AppConfig → Application → choose profile → Create version → edit YAML → Deploy.

---

### 11. Viewing Costs (Manager/Admin)

1. Go to **Leases** page
2. Each lease shows current spend and a progress bar (if budget is set)
3. Use the Status filter to include terminated leases for historical cost data
4. For detailed cost analysis, use AWS Cost Explorer in the Management account

---

### 12. Account Lifecycle Flow

```
New AWS Account
    ↓
[Entry OU] — Admin moves account here
    ↓
[CleanUp] — AWS Nuke wipes the account
    ↓
[Available] — Ready for leasing
    ↓
[Active] — User is using it (lease active)
    ↓ (lease expires / terminated / budget exceeded)
[CleanUp] — AWS Nuke wipes again
    ↓
[Available] — Recycled, ready for next user
```

If cleanup fails → [Quarantine] → Admin fixes → Retry cleanup → [CleanUp] → [Available]

If admin ejects → Account removed from pool entirely

---

## Quick Reference: Common Admin Tasks

| Task | Where |
|------|-------|
| Add sandbox accounts | Organizations → move to Entry OU, then ISB → Accounts → Add |
| Create lease template | ISB → Lease Templates → Add new |
| Approve requests | ISB → Approvals |
| Monitor leases | ISB → Leases |
| Register blueprint | ISB → Administration → Blueprints |
| Change global settings | AppConfig → GlobalConfig profile |
| Update Nuke filters | AppConfig → NukeConfig profile |
| View costs | ISB → Leases (budget column) or AWS Cost Explorer |
| Assign lease to user | ISB → Leases → Assign lease |

---

## Custom Permission Sets — Giving Different Users Different Access Levels

By default, ISB creates one permission set per group (Admin, Manager, User) and all users in a group get the same AWS access level inside sandbox accounts. To give different users different permissions (e.g., one user gets EC2 full access, another gets read-only), you need to create custom permission sets in IAM Identity Center.

### Example Scenario

Two users in the `cambridge` (User) group:
- User A needs EC2 full access
- User B needs EC2 read-only access

### Step 1: Create Custom Permission Sets

1. Go to **IAM Identity Center** → **Multi-account permissions** → **Permission sets**
2. Click **Create permission set**
3. Choose **Custom permission set**
4. Configure:
   - Name: `ISB_EC2FullAccess`
   - Attach AWS managed policy: `AmazonEC2FullAccess`
   - (Optional) Add `AmazonS3ReadOnlyAccess` or other policies as needed
5. Click **Create**
6. Repeat for the second permission set:
   - Name: `ISB_EC2ReadOnly`
   - Attach AWS managed policy: `AmazonEC2ReadOnlyAccess`

### Step 2: Create Separate IDC Groups

1. Go to **IAM Identity Center** → **Groups**
2. Create group: `cambridge_ec2_full`
   - Add User A to this group
3. Create group: `cambridge_ec2_readonly`
   - Add User B to this group
4. Keep both users in the `cambridge` group as well (they need this for ISB web app access)

### Step 3: Assign Permission Sets to Sandbox Accounts

When a sandbox account is leased, you need to assign the custom permission sets to that account:

1. Go to **IAM Identity Center** → **Multi-account permissions** → **AWS accounts**
2. Select the sandbox account that was leased
3. Click **Assign users or groups**
4. Select `cambridge_ec2_full` → assign `ISB_EC2FullAccess` permission set
5. Repeat: select `cambridge_ec2_readonly` → assign `ISB_EC2ReadOnly` permission set

### Step 4: User Logs In

When the user clicks "Login to account" in ISB, they are redirected to the AWS Access Portal. There they will see the permission sets available to them:
- User A sees `ISB_EC2FullAccess` → clicks it → gets full EC2 access
- User B sees `ISB_EC2ReadOnly` → clicks it → gets read-only EC2 access

### Important Notes

- The default `myisb_IsbUsersPS` permission set (with AdministratorAccess) will still be available unless you remove it. Consider replacing it with a more restrictive default.
- Custom permission sets are NOT automatically assigned to new sandbox accounts. You need to assign them each time a new lease is created, or automate this with a Lambda function triggered by the ISB event bus.
- Users still need to be in the `cambridge` group for ISB web app access (requesting leases, viewing dashboard). The custom groups only control AWS console access inside sandbox accounts.
- SCPs from the AccountPool stack still apply on top of permission sets — they are the outer boundary.

---

Source: Content paraphrased from [AWS Innovation Sandbox Documentation](https://docs.aws.amazon.com/solutions/latest/innovation-sandbox-on-aws/) for compliance with licensing restrictions.
