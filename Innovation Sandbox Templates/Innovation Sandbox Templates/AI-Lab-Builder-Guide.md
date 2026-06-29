# AI Lab Builder — Deployment & Usage Guide (v4 — Per-Lab IAM)

Custom Lease Template for Innovation Sandbox where students describe a lab in plain English + paste a lab document, and the AI deploys CloudFormation **inside their leased sandbox account**.

Three key behaviors:
- **24-hour template cache**: repeat requests for the same document+prompt skip the Bedrock call (same template, cheaper, faster).
- **Per-lab dynamic IAM**: the student's `AILabAccessRole` gets ONLY the IAM permissions for services the AI's lab actually uses. EC2 lab → student can do EC2. Lambda lab → Lambda only. Multiple labs accumulate.
- **Auto-cleanup**: when the lease ends, AWS Nuke wipes the sandbox account — stacks, roles, inline policies, all of it.

## How the pieces fit together

```
┌─────────────────────────────────────────────────────────────────┐
│  ONE-TIME ADMIN SETUP                                           │
│                                                                 │
│  1a. Build & upload the Lambda code to S3 (build-package.ps1). │
│  1b. Deploy InnovationSandbox-AILabBuilder.template in the     │
│      Hub account. Pass the S3 bucket/key from step 1a.         │
│  1c. Register InnovationSandbox-AILabBlueprint.yaml as a       │
│      Blueprint in the ISB UI.                                  │
│  1d. Create an ISB Lease Template ("AI Lab Sandbox") that      │
│      requires admin approval and attaches the Blueprint.       │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│  EVERY TIME A STUDENT USES IT                                   │
│                                                                 │
│  2. Student requests a lease using "AI Lab Sandbox" template.  │
│  3. ADMIN approves (this gate is enforced by ISB).             │
│  4. ISB provisions a sandbox account and auto-runs the         │
│     Blueprint, creating AILabDeployerRole in that sandbox.     │
│  5. Student opens the WebUIUrl and submits:                    │
│       - API key                                                 │
│       - their 12-digit sandbox account ID                      │
│       - lab document + prompt                                  │
│  6. Lambda checks the 24-hour cache:                           │
│       - HIT  → skip Bedrock, reuse cached template             │
│       - MISS → call Bedrock, then cache for 24h                │
│  7. Lambda assumes AILabDeployerRole in the sandbox, deploys   │
│     a fresh CFN stack THERE (not in the Hub).                  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│  WHEN THE LEASE ENDS                                            │
│                                                                 │
│  8. Lease expires (or budget hit, or admin terminates).        │
│  9. ISB moves the account to CleanUp OU.                       │
│ 10. AWS Nuke wipes the sandbox account, including the ailab-* │
│     stack, all its resources, and AILabDeployerRole.           │
│ 11. Account returns to Available, ready for the next student.  │
│ 12. The cached template entry in DynamoDB stays put — until    │
│     its 24h TTL expires, the next request with the same        │
│     document + prompt will get the cached version (faster,     │
│     cheaper, identical to what the first student got).         │
└─────────────────────────────────────────────────────────────────┘
```

## Files in this folder

| File | Purpose |
|---|---|
| `InnovationSandbox-AILabBuilder.template` | Deploy in CloudFormation (Hub account, one-time). |
| `InnovationSandbox-AILabBlueprint.yaml` | Upload as a Blueprint in ISB (one-time). |
| `ai-lab-builder-handler.ts` | Lambda handler source. **Edit this to customize behavior**, then rebuild with `build-package.ps1`. |
| `build-package.ps1` | PowerShell script: compiles the handler, zips it, uploads to S3. Run this BEFORE deploying the stack the first time, and any time you edit the handler. |
| `AI-Lab-Builder-Guide.md` | You are here. |

---

## Part 1: Prerequisites

Before you start, you need:

| Requirement | How to get it |
|---|---|
| The four official ISB stacks already deployed | If you've been following the rest of these guides, you have this. |
| A region with **Bedrock + Claude 3 Haiku** available | `us-east-1`, `us-west-2`, `ap-south-1`, `eu-west-3` all work. Pick whichever your ISB Hub is in. |
| Bedrock model access enabled | Bedrock console → **Model access** → **Manage model access** → enable **Anthropic Claude 3 Haiku**. Wait 1 min. |
| **Node.js 20+** installed locally | https://nodejs.org/ — needed once, only on the admin's machine, to build the Lambda package. |
| **AWS CLI v2** installed and configured | `aws configure` with credentials for the Hub account. |
| **An S3 bucket** in the Hub account, same region as the stack | `aws s3 mb s3://my-isb-lambda-code --region <your-region>`. Used to hold the Lambda zip. |

---

## Part 2: One-time admin setup

### 2.1 Build and upload the Lambda package

This step compiles the TypeScript handler, bundles it with the AWS SDK, and uploads the zip to S3. Run it once before the first deploy; re-run any time you edit `ai-lab-builder-handler.ts`.

Open PowerShell **in the `Innovation Sandbox Templates/Innovation Sandbox Templates/` folder** (where the script lives), then:

```powershell
.\build-package.ps1 -S3Bucket my-isb-lambda-code -Region ap-south-1
```

It does five steps:
1. Creates a `build/` subfolder with a generated `package.json`.
2. `npm install` to pull the AWS SDK.
3. `npx tsc` to compile `ai-lab-builder-handler.ts` → `index.js`.
4. Zips `index.js` + `node_modules` + `package.json`.
5. Uploads to `s3://my-isb-lambda-code/ai-lab-builder.zip`.

Takes ~2 minutes. When done it prints:

```
Done. When deploying InnovationSandbox-AILabBuilder.template, pass:
  CodeS3Bucket = my-isb-lambda-code
  CodeS3Key    = ai-lab-builder.zip
```

Save those two values.

### 2.2 Deploy the AI Lab Builder stack (Hub account)

1. CloudFormation console → **Hub account** → **Create stack** → **With new resources** → **Upload a template file**.
2. Upload `InnovationSandbox-AILabBuilder.template`.
3. **Stack name**: `InnovationSandbox-AILabBuilder`.
4. Parameters:

   | Parameter | Value |
   |---|---|
   | `Namespace` | Match your AccountPool stack (e.g. `myisb`). |
   | `AllowedRegions` | Match your `IsbManagedRegions` (e.g. `ap-south-1,us-east-1,us-west-2`). |
   | `BedrockModelId` | Leave default (`anthropic.claude-3-haiku-20240307-v1:0`). |
   | `ApiThrottleRateLimit` / `ApiThrottleBurstLimit` | Defaults are fine. |
   | **`CodeS3Bucket`** | The bucket name from step 2.1 (e.g. `my-isb-lambda-code`). |
   | **`CodeS3Key`** | `ai-lab-builder.zip` (the default; matches what build-package.ps1 uploads). |
   | `CacheTTLHours` | `24` (default). Set to `0` to disable caching entirely. |

5. Acknowledge the IAM resource creation, **Submit**. ~2 minutes to `CREATE_COMPLETE`.

6. Open the **Outputs** tab. Note:

   | Output | Purpose |
   |---|---|
   | `WebUIUrl` | The URL students will open in their browser. |
   | `LambdaRoleArn` | Used in the Blueprint setup (extract the 12-digit Hub account ID from this ARN). |
   | `GetApiKeyCommand` | Run this in PowerShell to get the API key value. |

7. Run the `GetApiKeyCommand` value to print the API key:

   ```powershell
   aws apigateway get-api-key --api-key <id> --include-value --region <your-region> --query value --output text
   ```

   Save the printed key. Share it with students who'll use the web form.

### 2.3 Register the Blueprint in ISB

1. Open the ISB web UI → sign in as admin.
2. **Administration → Blueprints → Add new blueprint**.
3. Fields:

   | Field | Value |
   |---|---|
   | **Name** | `AI Lab Deployer` |
   | **Description** | `Creates the cross-account role that lets the AI Lab Builder deploy CloudFormation into this sandbox.` |
   | **Upload template** | `InnovationSandbox-AILabBlueprint.yaml` |

4. Blueprint parameters (filled in once, applies to every sandbox using this Blueprint):

   | Parameter | Value |
   |---|---|
   | `HubAccountId` | 12-digit AWS account ID of your Hub account. |
   | `Namespace` | Same `myisb` value you've been using. |

5. Save.

### 2.4 Create the Lease Template

1. ISB UI → **Lease Templates → Add new lease template**.
2. Fields:

   | Field | Value |
   |---|---|
   | **Name** | `AI Lab Sandbox` |
   | **Description** | `Pick this if you want to upload a lab document and have the AI build the AWS resources for you.` |
   | **Budget limit** | `$50` (or whatever fits your labs) |
   | **Lease duration** | `7 days` |
   | **Requires approval** | **Yes** — the admin will review and approve every request. |
   | **Visibility** | `Public` |
   | **Blueprint** | `AI Lab Deployer` (the one you registered in 2.3) |

3. Save.

Done with one-time setup.

---

## Part 3: Per-student flow

### 3.1 Student requests a lease

1. Student logs into ISB → **Request a sandbox** → picks `AI Lab Sandbox` template.
2. Adds justification (optional).
3. Submits.

### 3.2 Admin approves

1. **Admin → Requests** → see the pending request.
2. Click **Approve**.
3. ISB provisions the account (Entry → Available → Active), attaches IDC permission set, and runs the Blueprint StackSet in the sandbox (creating `AILabDeployerRole`).
4. Student gets a notification with their sandbox account ID.

### 3.3 Student generates lab infrastructure

1. Student opens **WebUIUrl** in a browser.
2. Enters:
   - **API key** (admin provides — same key for all students, stored in browser localStorage).
   - **Sandbox account ID** (12 digits from the approval notification).
   - **Lab document** (markdown or plain text, max 50,000 chars).
   - **Prompt** ("Create the infrastructure I need").
   - **Lab name** (optional).
3. Clicks **Generate & Deploy**.

The response shows the generated CFN, the explanation, and a `cached` flag:
- `cached: true` → skipped Bedrock, reused a template generated within the last 24 hours.
- `cached: false` → fresh Bedrock generation (~30 seconds).

Either way, a fresh stack is deployed in the student's own sandbox.

### 3.4 Student uses the lab

Student logs into their sandbox via IDC → opens AWS console → sees the `ailab-*` CloudFormation stack and the resources it created. Does the lab.

### 3.5 Lease ends → automatic cleanup

When the lease's duration expires (or the budget is hit, or the student manually ends it):

1. ISB triggers cleanup.
2. Account moves to the `CleanUp` OU.
3. AWS Nuke wipes the account: the `ailab-*` CloudFormation stack, all its resources, and the `AILabDeployerRole` — all gone.
4. Account returns to `Available`.
5. **The cached template entry in the Hub's DynamoDB table stays put** until its 24h TTL expires. If a new lease comes in with the same document + prompt during that window, the cache still serves it.

You don't have to do anything to clean up the AI-generated infrastructure.

---

## Part 4: How per-lab IAM works (Option B)

### 4.0 The model

`AILabAccessRole` is created **empty** by the Blueprint when a sandbox is provisioned. The student can switch into it but can't do anything until a lab is deployed.

When the AI Lab Builder generates and deploys a lab:

1. The handler extracts the **resource types** from the generated CloudFormation YAML (e.g., `AWS::EC2::Instance`, `AWS::S3::Bucket`).
2. Each resource type maps to an IAM service prefix (`AWS::EC2::*` → `ec2`, `AWS::S3::*` → `s3`, etc.).
3. The handler builds an inline IAM policy that allows ONLY those services (plus a baseline: `cloudformation`, `cloudwatch`, `logs`, `ssm`, `ssmmessages`, `ec2messages`).
4. The handler calls `iam:PutRolePolicy` on `AILabAccessRole` to attach this policy, named `lab-<labId>`.

Each new lab adds its own inline policy. Multiple labs in the same sandbox accumulate independent policies. When a lab is deleted, the corresponding policy is removed.

### Example

You generate an EC2 migration lab. The AI returns 11 resources, all `AWS::EC2::*` and `AWS::IAM::*`. After deploy:

`AILabAccessRole` now has one inline policy `lab-hwc761cnvx`:
```json
{
  "Statement": [{
    "Effect": "Allow",
    "Action": [
      "cloudformation:*", "cloudwatch:*", "ec2:*",
      "ec2messages:*", "logs:*", "ssm:*", "ssmmessages:*"
    ],
    "Resource": "*"
  }]
}
```

The student switches into the role and can use EC2, view CloudFormation, connect via Session Manager. They CANNOT use Lambda, RDS, DynamoDB — none of those were in this lab.

Later they generate a Lambda+DynamoDB lab. Now the role has TWO inline policies:
- `lab-hwc761cnvx` (EC2 + baseline)
- `lab-abc123xyz` (Lambda + DynamoDB + baseline)

Student now has the union: EC2 + Lambda + DynamoDB + CFN/SSM/logs. Each policy is independent.

### What `grantedServices` and `policyAttachError` mean in the response

Every `/generate` response now includes:

```json
{
  "lab": {
    ...
    "grantedServices": ["cloudformation","cloudwatch","ec2","ec2messages","logs","ssm","ssmmessages"],
    "policyAttachError": null,
    "accessPolicyName": "lab-hwc761cnvx"
  }
}
```

- `grantedServices` — the IAM service prefixes the student now has `:*` access to in this sandbox.
- `policyAttachError` — `null` on success; an error string if the policy attach failed (the stack is still deployed, but the student won't have console access until you fix the cause).
- `accessPolicyName` — the IAM inline policy name on `AILabAccessRole` (useful for `aws iam get-role-policy` debugging).

### Common service-name mappings (CFN type → IAM prefix)

Most just lowercase: `AWS::DynamoDB::Table` → `dynamodb`. These are the special cases:

| CFN service | IAM prefix |
|---|---|
| `AWS::ElasticLoadBalancingV2::*` | `elasticloadbalancing` |
| `AWS::OpenSearchService::*` | `es` |
| `AWS::Elasticsearch::*` | `es` |
| `AWS::KinesisFirehose::*` | `firehose` |
| `AWS::ApiGatewayV2::*` | `apigateway` |
| `AWS::Cognito::*` | `cognito-idp` + `cognito-identity` + `cognito-sync` (granted together) |
| `AWS::Serverless::*` | `lambda` |
| `AWS::DocDB::*` | `rds` |

To add or change a mapping, edit `SERVICE_NAME_OVERRIDES` in `index.js`, re-zip, re-upload (Section 5.4).

### Denylist

The handler never grants these even if the AI generates them:
- `iam` — prevents self-escalation
- `organizations` — never appropriate
- `account` — never appropriate
- `sts` — already implicit; granting `sts:*` lets students assume other roles

If a specific lab needs IAM (e.g., a lab teaching IAM concepts), add narrowly-scoped IAM actions to the **Blueprint** `AILabAccessRole`'s inline policy. Don't add it to the per-lab grant.

### What happens if policy attach fails

If `iam:PutRolePolicy` fails after the stack deploy succeeds:
- The stack stays deployed (resources exist).
- The lab record's `policyAttachError` field has the error message.
- The student switches role and sees nothing in the console.
- **Fix**: usually a permissions issue. Verify the Blueprint's `ManageStudentAccessRolePolicies` statement is in `AILabDeployerRole`. Re-update the StackSet template.
- Or: manually attach the policy via the sandbox account console (IAM → Roles → AILabAccessRole → Add inline policy).

## Part 5: How the cache works

### 4.1 What's cached

The cache key is `SHA-256(document + " " + prompt)`. Account ID is **not** in the key — same lab document and prompt from any student hits the same cache entry.

### 4.2 What's NOT cached

- The deployed CloudFormation stack itself — every student gets a fresh deployment in their own sandbox.
- The cache only saves the Bedrock generation step.

### 4.3 Cache lifetime

24 hours by default (`CacheTTLHours` parameter). Tweak when deploying.

- DynamoDB TTL auto-deletes expired entries within ~48 hours of the TTL timestamp.
- The Lambda also filters expired entries at read time, so deletion lag doesn't matter.

Set `CacheTTLHours: 0` to disable caching entirely.

### 4.4 Cache visibility

You can see what's cached:

```powershell
aws dynamodb scan --table-name myisb-AILabs --region <your-region> `
  --projection-expression "id,#n,cacheKey,cacheExpiresAt,cached,sandboxAccountId" `
  --expression-attribute-names '{"#n":"name"}' `
  --output table
```

### 4.5 Why this is good for classes

The classic use case: 20 students all working on the same lab. The first student's request hits Bedrock and pays the ~30-second latency. The other 19 hit the cache and get sub-second responses, identical infrastructure (no AI variation between students), and the class has bandwidth to all start at once.

### 4.6 Caveat: bad cached templates

If the first student's request returns a bad template (Claude has a bad day), subsequent students will get the same bad template until the cache expires. Workarounds:

- Slightly change the prompt (different cache key).
- Delete the cached entry manually: `aws dynamodb delete-item --table-name myisb-AILabs --key '{"id":{"S":"<lab-id>"}}'`
- Wait 24 hours.

---

## Part 6: Operational notes

### 5.1 Cost per lab

| Item | Per-call |
|---|---|
| `/generate` cache MISS (Bedrock call) | ~$0.001 |
| `/generate` cache HIT | ~$0 (DynamoDB query is free tier) |
| API Gateway | $3.50 / million calls |
| Lambda | Free tier covers thousands |
| DynamoDB | Free tier; TTL cleans the cache for free |
| The AI-generated resources | **Bounded by the lease budget** — that's the whole point of using ISB |

### 5.2 Safety layers (in order)

1. **Bedrock system prompt** tells the AI the forbidden resource types.
2. **Substring scan** of the generated YAML rejects forbidden `AWS::<type>` before deploy. Re-checked on cache hits in case the forbidden list was tightened since the cache was written.
3. **AILabDeployerRole** explicitly denies dangerous IAM/Organizations actions.
4. **ISB OU's SCP** restricts by region, instance type, etc.
5. **Lease budget** caps total spend → auto-cleanup on hit.
6. **Lease duration** caps wall-clock time → auto-cleanup on expiry.

Forbidden resource types: `IAM::User`, `IAM::AccessKey`, `EKS::*`, `ECS::Cluster`, `RDS::DBCluster`, `Redshift::*`, `SageMaker::NotebookInstance`, `EC2::NatGateway`, `EC2::TransitGateway`, `DirectConnect::*`.

To change the list: edit the `FORBIDDEN` env var on the Lambda in `InnovationSandbox-AILabBuilder.template` and update the stack (no rebuild needed — it's just an env var).

### 5.3 Where things log

| What | Where |
|---|---|
| AI Lambda execution | CloudWatch → `/aws/lambda/<namespace>-ai-lab-builder` |
| API Gateway errors | CloudWatch → `API-Gateway-Execution-Logs_<api-id>/prod` |
| AI-generated stack events | CloudFormation **in the sandbox account** → `ailab-*` stack → Events tab |
| Lab record + cache entry | DynamoDB → `<namespace>-AILabs` table |

### 5.4 Updating the Lambda code without redeploying the stack

If you edit `ai-lab-builder-handler.ts` and just want to push the new code (no infra change):

```powershell
.\build-package.ps1 -S3Bucket my-isb-lambda-code -Region ap-south-1 `
                    -UpdateLambda -FunctionName myisb-ai-lab-builder
```

That rebuilds, uploads, and calls `aws lambda update-function-code` in one go. The next `/generate` request runs the new code.

### 5.5 Common failure modes

| Symptom | Cause | Fix |
|---|---|---|
| Stack create fails with `Code: bucket does not exist` | S3 bucket name typo, or in wrong region | Bucket must be in same region as the stack. |
| Stack create fails with `Code: object does not exist` | Forgot to upload the Lambda zip | Re-zip `index.js`, rename to `ai-lab-builder.zip`, upload to the bucket. |
| `AssumeRole failed (Blueprint missing?)` | Sandbox doesn't have `AILabDeployerRole` | Confirm the Blueprint Stack Set deployed into that sandbox — check StackSet status in ISB Admin → Sandboxes. |
| `AccessDeniedException: You don't have access to the model` | Bedrock model not enabled | Bedrock console → Model access → enable Claude 3 Haiku. |
| `AI returned no template` | Claude returned prose | Rephrase prompt. Or check CloudWatch logs for the raw response. |
| `forbidden` with a list of types | AI tried something on the deny list | Tighten the prompt, or relax `FORBIDDEN` (carefully). |
| Stack stuck `ROLLBACK_COMPLETE` | A resource couldn't be created in the sandbox | Check Events tab on the `ailab-*` stack **in the sandbox account**. Often: SCP denied the action. |
| Page loads but API returns 403 | Wrong API key | Re-run `GetApiKeyCommand`. |
| Cache hit returns broken template | First student's request produced bad CFN | Delete the lab record from DynamoDB or change the prompt. |
| Response has `policyAttachError: "..."` set | `iam:PutRolePolicy` failed | Stack is deployed but student has no IAM. Verify Blueprint's `ManageStudentAccessRolePolicies` statement made it into the StackSet template; re-update the StackSet. |
| Student signed in, switched to AILabAccessRole, sees nothing in EC2/CFN | They switched role BEFORE running a lab (role is empty until then) | Submit a lab via the AI Lab Builder; student needs to re-switch role to pick up the new policy (assume-role session caches old policy). |
| Student sees old lab's services but not new lab's | IAM eventual consistency lag, or AssumeRole session still has old policy | Sign out and back in, or wait 1-2 min. New `lab-*` policy was attached; new session sees it. |

### Inspect what permissions a student actually has

In the sandbox account, run (with admin credentials or from the AI Lab Builder Lambda's logs):

```bash
aws iam list-role-policies --role-name AILabAccessRole --region <region>
# Lists all lab-<id> inline policy names

aws iam get-role-policy --role-name AILabAccessRole --policy-name lab-<labId> --region <region>
# Shows the actual JSON policy for a specific lab
```

You can also see this in the DynamoDB record's `grantedServices` field via the AI Lab Builder Web UI's lab status response.

---

## Part 7: Customizing the handler

Everything except infra wiring lives in `ai-lab-builder-handler.ts`. Common edits:

| Change | Where |
|---|---|
| Different system prompt | `SYS` env var in the .template (no rebuild needed) |
| New forbidden resource type | `FORBIDDEN` env var in the .template (no rebuild needed) |
| Bigger document limit | `MAX_DOCUMENT_CHARS` in the .ts (rebuild + redeploy) |
| Different model | `BedrockModelId` parameter on the stack (no rebuild) |
| Add a new endpoint | Add to the handler's `if/else` chain, add API GW route in the template, rebuild |
| Per-student auth | Replace `ApiKeyRequired: true` in the API GW methods with a Lambda authorizer |

After any handler edit:

```powershell
.\build-package.ps1 -S3Bucket my-isb-lambda-code -Region ap-south-1 `
                    -UpdateLambda -FunctionName myisb-ai-lab-builder
```

---

## Quick reference

```
ADMIN SETUP (once):
  1. aws s3 mb s3://my-isb-lambda-code --region <region>
  2. .\build-package.ps1 -S3Bucket my-isb-lambda-code -Region <region>
  3. Deploy InnovationSandbox-AILabBuilder.template
       CodeS3Bucket = my-isb-lambda-code
       CodeS3Key    = ai-lab-builder.zip
  4. Run GetApiKeyCommand from outputs → save API key
  5. ISB UI → Blueprints → Add → upload InnovationSandbox-AILabBlueprint.yaml
       params: HubAccountId=<hub>, Namespace=myisb
  6. ISB UI → Lease Templates → Add "AI Lab Sandbox" → Requires approval = Yes
       → attach the Blueprint

STUDENT (every lab):
  1. Request "AI Lab Sandbox" lease in ISB
  2. Wait for admin approval
  3. Open WebUIUrl → API key + sandbox ID + document + prompt → Generate
  4. Cache HIT = instant; cache MISS = ~30s for Bedrock
  5. Log into sandbox via IDC, find ailab-* stack

CLEANUP:
  Lease ends → AWS Nuke wipes the account → stack + role gone
  (DynamoDB cache entry remains until 24h TTL)

EDIT THE HANDLER + PUSH:
  .\build-package.ps1 -S3Bucket <bucket> -Region <region> `
                      -UpdateLambda -FunctionName myisb-ai-lab-builder
```
