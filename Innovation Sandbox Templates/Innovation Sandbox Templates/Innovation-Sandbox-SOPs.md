# Innovation Sandbox — Standard Operating Procedures (SOPs)

Operational runbooks for the Innovation Sandbox on AWS deployment. Each SOP is
self-contained: **who** does it, **where**, **steps**, and **how to verify**.

> **This environment's values** (substitute yours if they differ):
>
> | Item | Value |
> |---|---|
> | Namespace | `myisb` |
> | Region (all stacks) | `ap-south-1` |
> | Org Management account | `476348171277` |
> | Hub account | `641134885651` |
> | ISB Web Portal | CloudFront URL (Compute stack output `CloudFrontDistributionUrl`) |
> | IdC groups | `crimson` = **Admin**, `frontier` = **Manager**, `cambridge` = **User/Student** |
> | IdC permission sets | `myisb_IsbAdminsPS`, `myisb_IsbManagersPS`, `myisb_IsbUsersPS` |

**Companion docs:** `ISB-Post-Deployment-Guide.md` (full deployment detail),
`ISB-Features-Guide.md` (concepts), `AI-Lab-Builder-Implementation.md` (AI Lab Builder).

---

## SOP-01 — Hub Account Creation

**Who:** Org/Cloud Administrator · **Where:** Org Management account (`476348171277`)

### Purpose
The Hub account is a dedicated **member account** that runs the ISB control plane
(Data + Compute stacks, web portal, AI Lab Builder). It is NOT the Management
account and NOT a sandbox account.

### Steps
1. **Org Management account** → **AWS Organizations** → **AWS accounts** → **Add an AWS account**.
2. Choose **Create an AWS account**:
   - **AWS account name**: e.g. `InnovationSandbox-Hub`
   - **Email**: a unique, monitored address (e.g. `delivery+hub@yourdomain`)
   - **IAM role name**: leave default (`OrganizationAccountAccessRole`)
3. Click **Create AWS account** and wait until it appears as **Active** (a few minutes).
4. **Record the 12-digit account ID** — this is `HubAccountId`, needed by every stack.
5. **Place the account correctly in the OU tree:**
   - Keep it under the **Organization Root** (or a non-ISB OU).
   - ❌ **NEVER** move it under `myisb_InnovationSandboxAccountPool` — the ISB SCPs on that OU will block everything in the Hub.
6. If you use **AWS Control Tower**, ensure the Hub is **not** in a Control Tower OU whose guardrails block it (ISB does not require Control Tower).

### Verify
- Organizations shows the Hub account **Active**, sitting under Root (not the ISB pool OU).
- You can assume `OrganizationAccountAccessRole` (or an IdC permission set) into it.

### Common pitfalls
| Symptom | Cause / Fix |
|---|---|
| Everything blocked in Hub (CloudWatch, logs) | Hub was placed under the ISB AccountPool OU → **move it to Root immediately** |
| `ApplicationInsights AccessDenied` | Control Tower SCPs on the Hub → move Hub out of the restricted OU |

---

## SOP-02 — Innovation Sandbox Application Creation (Full Deployment)

**Who:** Org/Cloud Administrator · **Where:** Management, IDC, and Hub accounts · **Region:** `ap-south-1` (must match where IdC is enabled)

### Prerequisite (run once)
From the **Org Management account** CLI:
```bash
aws ram enable-sharing-with-aws-organization
```
Wait 1–2 minutes. *(Skipping this causes `RAM ResourceShare CREATE_FAILED`.)*

### Phase 1 — Deploy the 4 stacks (in this order, same `Namespace` everywhere)

| # | Template | Deploy in | Key parameters |
|---|---|---|---|
| 1 | `InnovationSandbox-AccountPool.template` | **Org Management** | `HubAccountId`, `ParentOuId`, `IsbManagedRegions` |
| 2 | `InnovationSandbox-IDC.template` | **IDC account** (usually = Management) | `HubAccountId`, `OrgMgtAccountId` |
| 3 | `InnovationSandbox-Data.template` | **Hub** | `Namespace` |
| 4 | `InnovationSandbox-Compute.template` | **Hub** | `OrgMgtAccountId`, `IdcAccountId` |

- Stacks **1 and 2** can run in parallel. **3 must finish before 4.**
- `IsbManagedRegions` defines the **region guardrail SCP** — currently `ap-south-1,us-east-1,us-east-2,us-west-2`.

### Phase 2 — Get the portal URL
Hub account → **CloudFormation → Compute stack → Outputs** → copy **`CloudFrontDistributionUrl`** = `<WEB_APP_URL>`.

### Phase 3 — Create the SAML application
IDC account → **IAM Identity Center → Applications → Customer managed → Add application**:
1. **I have an application I want to set up** → **SAML 2.0** → Next.
2. Display name: `InnovationSandbox`.
3. Application metadata → **Manually type your metadata values**:
   - **ACS URL**: `<WEB_APP_URL>/api/auth/login/callback` *(exactly this path)*
   - **SAML audience**: `Isb-myisb-Audience`
4. Submit.

### Phase 4 — Map attributes (required)
Application → **Actions → Edit attribute mappings**:
- **Subject** → `${user:email}` · **Format**: `emailAddress` → Save.
> Leaving these blank causes **"Application sign in error — No access"**.

### Phase 5 — Assign groups to the application
Application → **Assigned users and groups → Assign users and groups** → add the three ISB groups (`crimson`, `frontier`, `cambridge`).

### Phase 6 — Collect SAML values
Application → **Actions → Edit configuration** → record:
- IdC **sign-in URL**, **sign-out URL**, download the **certificate (.pem)**
- IdC → **Settings → AWS access portal URL**

### Phase 7 — Upload the certificate
Hub account → **Secrets Manager** → secret `/InnovationSandbox/myisb/Auth/IDPCert` → **Edit → Plaintext** → paste the **entire** `.pem` (including BEGIN/END lines) → Save.

### Phase 8 — Configure AppConfig GlobalConfig
Hub account → **AppConfig → Applications →** `InnovationSandboxData-Config-Application-*` → **GlobalConfig** profile → **Create version**:
```yaml
maintenanceMode: false
auth:
  idpSignInUrl: "<sign-in URL>"
  idpSignOutUrl: "<sign-out URL>"
  idpAudience: "Isb-myisb-Audience"
  webAppUrl: "<CloudFront URL>"
  awsAccessPortalUrl: "<AWS access portal URL>"
  sessionDurationInMinutes: 60
notification:
  emailFrom: "<verified-SES-email>"
leases:
  maxLeasesPerUser: 1        # 1 = a student can hold only ONE sandbox at a time
  maxBudget: 50
  maxDurationHours: 168
```
Then **Environments → your environment → Start deployment** → select the new version → deploy → wait for **Complete**.

### Verify
Open `<WEB_APP_URL>` → log in as a user in an ISB group → the dashboard loads.

### Troubleshooting (top issues)
| Error | Fix |
|---|---|
| "Incorrect global configuration" | An auth value in GlobalConfig is empty/invalid |
| "Invalid document signature" | Wrong/missing cert in Secrets Manager → redo Phase 7 |
| "Maintenance Mode" banner | Set `maintenanceMode: false` and deploy a new AppConfig version |
| "Sign in error — No access" | User not in an ISB group / group not assigned to the app / bad ACS URL / blank attribute mapping |
| RAM ResourceShare failures | Run `aws ram enable-sharing-with-aws-organization`, redeploy IDC + AccountPool |

---

## SOP-03 — Student (User) Account Creation

**Who:** Admin · **Where:** IAM Identity Center (IDC account)

### Purpose
Create a learner identity and give it the **User/Student** role so they can log
into the portal and request a sandbox.

### Steps
1. **IAM Identity Center → Users → Add user**:
   - Username, **Email address** (must be real — used for SAML Subject + notifications), First/Last name → **Next**.
2. **Add user to groups** → select **`cambridge`** (the ISB **User** group) → **Next → Add user**.
3. The user receives an **invitation email** → they accept and set a password (+ MFA if enforced).
4. Confirm the ISB groups are assigned to the **InnovationSandbox SAML application** (SOP-02, Phase 5) — otherwise login fails.

### Role selection (pick ONE group)
| Group | ISB role | Can do |
|---|---|---|
| `cambridge` | **User (Student)** | Request leases, use their sandbox |
| `frontier` | **Manager** | + Approve/deny requests, manage leases, create lease templates |
| `crimson` | **Admin** | + Onboard accounts, blueprints, settings |

### Verify
User opens `<WEB_APP_URL>` → signs in via IdC → sees the ISB home page with **Request lease**.

### Notes
- **Admin sandbox access:** to give an admin SCP-exempt access *inside* a sandbox account, add them to `crimson` **and** assign the **`myisb_IsbAdminsPS`** permission set to that account (IdC → AWS accounts → select account → Assign users or groups → group `crimson` → permission set `myisb_IsbAdminsPS`). The generic `AWSAdministratorAccess` permission set is **not** SCP-exempt.

---

## SOP-04 — Blueprint Creation

**Who:** Admin · **Where:** Hub account (StackSet) + ISB Admin UI

### Purpose
A Blueprint auto-deploys infrastructure (a CloudFormation **StackSet**) into every
sandbox provisioned by a lease template — e.g. the AI Lab Builder roles.

> ISB Blueprints wrap an **existing StackSet** — they do not accept a raw template.
> So you must create the StackSet **first**.

### Phase 1 — Create the StackSet (Hub account)
1. Hub account → **CloudFormation → StackSets → Create StackSet**.
2. **Permissions**: *Self-service*.
   - **IAM admin role**: `InnovationSandbox-myisb-IntermediateRole`
   - **IAM execution role**: `InnovationSandbox-myisb-SandboxAccountRole`
3. **Template**: upload your YAML (e.g. `InnovationSandbox-AIPermissionsBlueprint.yaml`).
4. **StackSet name**: e.g. `AI-Permissions-Blueprint`.
5. **Parameters**: e.g. `HubAccountId=641134885651`, `Namespace=myisb`.
6. **Deployment targets**: the wizard requires at least one account.
   - ⚠️ Do **not** target the Hub — it lacks `SandboxAccountRole` and will fail.
   - If the first instance fails, **delete the failed instance**; the StackSet definition stays **ACTIVE**, which is all ISB needs.
7. **Region**: `ap-south-1`.

### Phase 2 — Register it in ISB
ISB Admin UI → **Administration → Blueprints → Add new blueprint**:
1. **Blueprint Configuration**: name (e.g. `AI Permissions Deployer`).
2. **StackSet Selection**: pick the StackSet from Phase 1.
3. **Deployment Configuration**: region `ap-south-1`, set a timeout.
4. **Review and Submit**.

### Updating a Blueprint later
Edit the YAML → **CloudFormation → StackSets → select → Edit StackSet details** → upload the new template → **deploy to existing instances** (this pushes changes to live sandboxes).

### Verify
Approve a lease using a template that has the Blueprint → in the sandbox account, the Blueprint's resources (e.g. `AIPermsDeployerRole`, `LabPermsRole`) exist.

---

## SOP-05 — Lease Template Creation

**Who:** Admin or Manager · **Where:** ISB Web Portal

### Purpose
A reusable rule set for leases: budget, duration, approval, thresholds, blueprint.

### Steps
ISB UI → **Lease Templates → Add new lease template**:
1. **Basic details**
   - **Name**: e.g. `AI Permissions Sandbox`
   - **Requires approval**: `Yes` (recommended) — an admin/manager must approve each request
   - **Visibility**: `Public` (students can see/request) or `Private` (assign-only)
2. **Blueprint**: tick the Blueprint from SOP-04 (or skip if none).
3. **Budget settings**
   - **Maximum spend**: e.g. `$50` (auto-creates a terminate threshold at max)
   - Add threshold: e.g. `$40` → action **Send Alert**
4. **Lease duration**
   - **Maximum duration**: e.g. `168` hours (7 days)
   - Add threshold: `24h remaining` → **Send Alert**; `5h remaining` → **Freeze Lease**
5. **Cost report group** (optional — see SOP-09).
6. **Review and submit**.

### Threshold behaviour
| Trigger | Result |
|---|---|
| Budget alert threshold | Email to the user |
| Budget max | **Terminate** → account cleanup |
| Duration alert threshold | Email to the user |
| Duration freeze threshold | **Freeze** (access revoked, resources kept for review) |
| Duration expiry | **Terminate** → cleanup |

### Guardrails
Global caps in AppConfig (`leases.maxBudget`, `leases.maxDurationHours`) **override** anything larger set here.

---

## SOP-06 — Lease Creation (Overview)

**Who:** Everyone · **Where:** ISB Web Portal

A **lease** = a temporary allocation of a sandbox AWS account to one user, bounded
by budget + duration. There are exactly **two ways** a lease is created:

| Path | Initiated by | SOP |
|---|---|---|
| **Request → Approve** | Student requests, Manager/Admin approves | **SOP-07** |
| **Assign** | Manager/Admin assigns directly to a user | **SOP-08** |

### Lease lifecycle
```
(request or assign) → Pending Approval → Active → [Frozen] → Terminated → CleanUp (AWS Nuke) → account back to Available
```

### Lease states
| State | Meaning |
|---|---|
| Pending Approval | Awaiting manager/admin decision |
| Active | Student is using the sandbox |
| Frozen | Access revoked, resources preserved for review |
| Lease Duration Expired / Manually Terminated | Ended → cleanup starts |
| Account Quarantined | Cleanup failed → admin intervention |

### Prerequisites for any lease
- At least one account in the pool in **Available** state.
- A lease template (SOP-05).
- The user is in an ISB group (SOP-03).

---

## SOP-07 — Request Lease (Student self-service)

**Who:** Student (`cambridge` group) · **Where:** ISB Web Portal

### Steps (student)
1. Log into `<WEB_APP_URL>` via IdC.
2. Click **Request lease** / **Request a new account**.
3. Choose a **Public** lease template (e.g. `AI Permissions Sandbox`).
4. Accept the **Terms of Service**.
5. Add a justification comment (e.g. "MLOps lab — SageMaker").
6. **Submit**.

### Steps (approver — Manager/Admin)
1. ISB UI → **Approvals**.
2. Select the pending request; review the user, comment, and template.
3. **Actions → Approve request(s)** (or **Deny**).
4. On approval ISB assigns an **Available** account, runs the Blueprint, and the lease becomes **Active**.

### Result for the student
Home page shows the lease card with **AWS Account ID**, **Expiry**, **Budget**, and **Login to account**.

### Rules & limits
- If the template has **Requires approval = No**, the lease becomes Active immediately.
- **`leases.maxLeasesPerUser: 1`** (AppConfig) means a student with an Active **or** Pending lease **cannot request another** — they must wait for it to expire/terminate. This is the setting that prevents one student holding two sandboxes.

### Troubleshooting
| Symptom | Cause |
|---|---|
| "Maximum number of leases" | `maxLeasesPerUser` reached — terminate/await the existing lease |
| Stuck "Pending Approval", "No account assigned yet" | No account in **Available** state → onboard/clean accounts |
| Template not visible to student | Template visibility is **Private** → use SOP-08 to assign |

---

## SOP-08 — Assign Lease (Admin/Manager direct)

**Who:** Manager or Admin · **Where:** ISB Web Portal

### Purpose
Give a sandbox to a user **without** them requesting — ideal for workshops,
pre-provisioning a cohort, or Private templates.

### Steps
1. Create/choose a lease template (SOP-05) — typically **Visibility: Private**, **Requires approval: No**.
2. ISB UI → **Leases → Assign lease**.
3. Select the **lease template**.
4. Enter the **user email(s)** — each must already exist in IAM Identity Center and be in an ISB group (SOP-03). Multiple emails = bulk assign.
5. **Submit**.

### Result
Each user immediately gets an Active lease with the Blueprint deployed; it appears on their ISB home page.

### Notes
- Assignment consumes one **Available** account per user — ensure the pool is large enough.
- ⚠️ The `maxLeasesPerUser` limit governs the **self-service request** path. When assigning manually, **do not** assign a second lease to a user who already has one.

---

## SOP-09 — Cost Report Settings (and adding more cost groups)

**Who:** Admin · **Where:** AppConfig (Hub account) + ISB Web Portal

### Short answer to "can I add more cost groups?"
**Yes.** Cost report groups are defined in the **Reporting Configuration** profile in
AppConfig, and there is no fixed limit — add as many groups as you need, then
attach a group to each lease template.

### A. Add / edit cost report groups
1. Hub account → **AWS AppConfig → Applications →** `InnovationSandboxData-Config-Application-*`.
2. Open the **Reporting Configuration** profile (the cost-report/chargeback profile).
3. Click **Create version** (this opens the current YAML — **keep the existing schema/indentation**).
4. Add your groups, e.g.:
   ```yaml
   costReportGroups:
     - name: "Cambridge-CS-Dept"
     - name: "Frontier-Bootcamp"
     - name: "AI-Labs-2026"
   ```
   *(Match the key names already present in your profile — don't invent new keys.)*
5. **Create hosted configuration version**.
6. **Environments → your environment → Start deployment** → select the new version → deploy → wait for **Complete**.

### B. Attach a cost group to a lease template
ISB UI → **Lease Templates** → create/edit a template → **Cost Report Group** → select your group → Save.
Every lease created from that template is then attributed to that group.

### C. View costs
- **ISB UI → Leases**: per-lease spend + budget progress bar. Use the **Status** filter to include Terminated leases for historical spend.
- **Detailed / chargeback analysis**: **Cost Explorer in the Org Management account** → group by **Linked Account** to split Hub infra vs. each sandbox; filter by tag for finer analysis.

### D. Budget enforcement (per lease, not per group)
Budget caps and thresholds live on the **lease template** (SOP-05). Cost report groups are for **attribution/chargeback reporting**, not enforcement — a group does not impose a spending limit.

### Verify
After deployment, the new group appears in the **Cost Report Group** dropdown when creating/editing a lease template.

---

## Quick reference — who does what

| Task | Role | Where |
|---|---|---|
| Create Hub account | Admin | Org Management → Organizations |
| Deploy the 4 stacks | Admin | Management / IDC / Hub → CloudFormation |
| Create SAML app + AppConfig | Admin | IdC + Hub |
| Create student | Admin | IdC → Users/Groups |
| Onboard sandbox accounts | Admin | Organizations → move to **Entry** OU, then ISB → Accounts → Add |
| Create Blueprint | Admin | Hub → StackSets, then ISB → Blueprints |
| Create lease template | Admin/Manager | ISB → Lease Templates |
| Approve requests | Admin/Manager | ISB → Approvals |
| Assign lease | Admin/Manager | ISB → Leases → Assign lease |
| Request lease | Student | ISB → Request lease |
| Cost groups | Admin | AppConfig → Reporting Configuration |
| Global limits (`maxLeasesPerUser`, budget, duration) | Admin | AppConfig → GlobalConfig |

---

Source: adapted from the team's `ISB-Post-Deployment-Guide.md`, `ISB-Features-Guide.md`,
and `AI-Lab-Builder-Implementation.md`, plus the
[AWS Innovation Sandbox documentation](https://docs.aws.amazon.com/solutions/latest/innovation-sandbox-on-aws/).
