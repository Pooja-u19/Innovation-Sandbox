# AI Lab Builder — Implementation Documentation

End-to-end record of what we built, why we built it that way, the issues we hit, and how to reproduce the setup. This is the "story" companion to `AI-Lab-Builder-Guide.md` (which is the day-to-day operational reference).

> **Audience**: anyone (yourself in 6 months, a new admin, an auditor) trying to understand how this fits together.

---

## Part 1: What we built

A custom Lease Template inside Innovation Sandbox where:

1. A student requests a sandbox using the **"AI Lab Sandbox"** lease template.
2. An admin approves; ISB provisions a sandbox account and auto-runs a Blueprint that creates two IAM roles in it.
3. The student clicks **"Open AI Lab Builder"** — a button injected into the ISB UI lease card right next to "Login to account".
4. On the web form, the student either **uploads a `.md`/`.txt` lab document** or pastes it directly, writes a **natural-language prompt**, enters their sandbox account ID, clicks Generate. The API key is embedded automatically — students never see or manage it.
5. A Lambda in the Hub account uses **Amazon Bedrock (Claude 3 Haiku)** to generate a CloudFormation template, runs it through a **YAML sanitizer** to fix known LLM mistakes, validates it, then deploys it **into the student's sandbox account** by cross-account assume-role.
6. The Lambda also attaches a **per-lab IAM policy** to the student's access role — granting only the AWS services the generated infrastructure uses, nothing else.
7. The student switches into `LabAIRole` in the sandbox console and uses the AI-generated infrastructure to complete the lab.
8. When the lease ends, AWS Nuke wipes the sandbox account — stacks, roles, inline policies, everything.

End result: students get on-demand, AI-tailored AWS infrastructure for any lab they can describe in plain English, fully inside the ISB lifecycle, with a single-click entry from the ISB UI.

---

## Part 2: Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│  HUB ACCOUNT (641134885651)                                         │
│                                                                     │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │  InnovationSandbox-AILabBuilder stack                        │   │
│  │  ┌─────────────────┐  ┌─────────────────┐  ┌──────────────┐  │   │
│  │  │ Lambda          │  │ API Gateway     │  │ DynamoDB     │  │   │
│  │  │ (the AI brain)  │←─│ (HTTPS endpoint)│  │ (lab records │  │   │
│  │  │ - Bedrock client│  │ + bundled HTML  │  │  + 24h cache)│  │   │
│  │  │ - STS assume    │  │   form          │  └──────────────┘  │   │
│  │  │ - CFN deploy    │  └─────────────────┘                    │   │
│  │  │ - IAM policy    │                                         │   │
│  │  │   attach        │       ┌─────────────────────┐           │   │
│  │  └────────┬────────┘       │ API Key + Usage Plan│           │   │
│  │           │                └─────────────────────┘           │   │
│  └───────────┼──────────────────────────────────────────────────┘   │
│              │                                                      │
│              │  sts:AssumeRole (with ExternalId)                    │
│              ▼                                                      │
└──────────────┼──────────────────────────────────────────────────────┘
               │
               ▼
┌─────────────────────────────────────────────────────────────────────┐
│  SANDBOX ACCOUNT (changes per lease, e.g., 514917275417)            │
│                                                                     │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │  AI-Lab-Deployer-Blueprint StackSet instance                 │   │
│  │  ┌────────────────────────┐  ┌──────────────────────────┐    │   │
│  │  │ AILabDeployerRole      │  │ LabAIRole                │    │   │
│  │  │ - Trusts Hub Lambda    │  │ - Trusts account root    │    │   │
│  │  │   via ExternalId       │  │ - No managed policies    │    │   │
│  │  │ - Can: CFN, EC2, S3,   │  │   (Option B: per-lab     │    │   │
│  │  │   Lambda, RDS, etc.    │  │    inline policies       │    │   │
│  │  │ - Scoped IAM to ailab-*│  │    attached by Lambda)   │    │   │
│  │  │ - Manages LabAIRole's  │  │ - Student switches into  │    │   │
│  │  │   inline policies      │  │   this from IDC console  │    │   │
│  │  └────────────────────────┘  └──────────────────────────┘    │   │
│  └──────────────────────────────────────────────────────────────┘   │
│                            ▲                                        │
│                            │ creates                                │
│                            │                                        │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │  ailab-<id> stack (the actual lab infrastructure)            │   │
│  │  - EC2 / S3 / Lambda / etc. depending on the lab             │   │
│  └──────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
```

### Five layers of defense

In order, from outermost to innermost:

| Layer | What | Where it lives | Caps |
|---|---|---|---|
| 1 | ISB OU SCP | Org Management | Region, dangerous services |
| 2 | AI Lambda `FORBIDDEN` env var | Hub Lambda code | Resource types AI won't generate (EKS, NAT, etc.) |
| 3 | `AILabDeployerRole` inline denies | Sandbox account | Hard deny on IAM::User, organizations:*, etc. |
| 4 | `LabAIRole` per-lab inline policy | Sandbox account | Student can only use services THIS lab uses |
| 5 | Lease budget + duration | ISB Compute stack | Auto-cleanup on threshold |

---

## Part 3: Files created (in `Innovation Sandbox Templates/`)

### Core feature files

| File | Type | Purpose |
|---|---|---|
| `InnovationSandbox-AILabBuilder.template` | CloudFormation | Deploy in Hub account. Creates Lambda + API GW + DynamoDB + IAM role + API Key. The "brain". Includes `ApiKeyValue` parameter for embedding the key in the served HTML form (so students don't enter it). |
| `InnovationSandbox-AILabBlueprint.yaml` | CloudFormation | Wrap as a CFN StackSet, register as an ISB Blueprint, attach to AI Lab Sandbox lease template. Creates `AILabDeployerRole` + `LabAIRole` in each leased sandbox. |
| `index.js` | Node.js | Lambda handler that runs in the Hub. Precompiled JS so no `npm install` needed. AWS SDK v3 is bundled in Lambda Node.js 20 runtime. Includes the `sanitizeTemplate` post-processor for AI YAML mistakes. |
| `ai-lab-builder-handler.ts` | TypeScript | Readable source of truth for the handler. Mirror of `index.js`. Edit this, then update `index.js`. |
| `build-package.ps1` | PowerShell | (Alternative path) compiles the TS, zips with `npm install` deps, uploads to S3. Not needed if using the precompiled `index.js`. |

### ISB UI integration files (uploaded to the ISB UI's S3 bucket)

| File | Type | Purpose |
|---|---|---|
| `index.html` | HTML | Modified copy of the ISB UI's index.html. Loads `ai-lab-builder-button.js` as an external script (NOT inline — ISB UI's CSP blocks inline). Uploaded to bucket `compute-cloudfrontuiapiisbfrontendbucket1a358e74-kcljlzjf7qw7` at the root. |
| `ai-lab-builder-button.js` | JavaScript | The injection script. Walks the ISB UI DOM, finds AI Lab Sandbox lease cards, inserts an "Open AI Lab Builder" button next to "Login to account". Uploaded to the same ISB UI bucket at the root. |

### Documentation

| File | Type | Purpose |
|---|---|---|
| `AI-Lab-Builder-Guide.md` | Markdown | Operational guide: deploy, use, troubleshoot. |
| `AI-Lab-Builder-Implementation.md` | Markdown | This file. The story of how we got here. |

---

## Part 4: Setup sequence — what we did, in order

### Phase 0: Prerequisites

- ISB official stacks deployed: `InnovationSandbox-AccountPool` (Org Mgmt), `InnovationSandbox-IDC` (IDC account), `InnovationSandbox-Data` + `InnovationSandbox-Compute` (Hub account `641134885651`).
- Working ISB UI accessible at CloudFront URL.
- Hub account in `ap-south-1`.

### Phase 1: Expand region access on the AccountPool stack

**Why**: The AI might generate infrastructure for any region. The ISB SCP needed to allow multiple regions.

**What we did**:
1. CloudFormation in Org Mgmt account → `InnovationSandbox-AccountPool` stack → Update.
2. Updated `IsbManagedRegions` parameter from `ap-south-1,us-east-1` to `ap-south-1,us-east-1,us-west-2`.
3. Submit → CloudFormation regenerates the SCP attached to the Active OU.

**Note**: only ISB-allowed regions can be used by labs. The AI is told about these via the Lambda's `SYS` env var.

### Phase 2: Enable Bedrock model access

**Why**: The Lambda calls Bedrock to generate CloudFormation. Bedrock requires explicit model access AND a use-case form for Anthropic models.

**What we did**:
1. Hub account → Bedrock → Model access page (later retired by AWS, replaced by Model Catalog flow).
2. Enable Claude 3 Haiku.
3. **Crucial gotcha**: When trying to call Bedrock, got `"Model use case details have not been submitted"`. AWS added a use case form for Anthropic models — separate from the basic model access.
4. Fill out the use case form via Model Catalog → Claude 3 Haiku → Submit use case details (company, industry, intended use, end users).
5. Wait ~15 minutes for AWS to approve.

### Phase 3: Build & upload the Lambda code (GUI path)

**Why**: The handler is too large to inline in CloudFormation (4 KB cap). It lives in S3 as a zip.

**What we did**:
1. Created an S3 bucket: `myisb-lambda-code-641134885651` in `ap-south-1`.
2. The handler `index.js` doesn't need `npm install` because Lambda Node.js 20 runtime bundles all needed AWS SDK v3 packages.
3. In File Explorer: right-click `index.js` → Send to → Compressed (zipped) folder → `index.zip`.
4. Renamed to `ai-lab-builder.zip`.
5. Uploaded to the S3 bucket via S3 console.

(Alternative: `build-package.ps1` does this via PowerShell. Same outcome.)

### Phase 4: Deploy the AI Lab Builder stack

**Why**: Creates the Lambda, API Gateway, DynamoDB table, and IAM role in the Hub account.

**What we did**:
1. CloudFormation in Hub account → Create stack → Upload `InnovationSandbox-AILabBuilder.template`.
2. Parameters:
   - `Namespace`: `myisb`
   - `AllowedRegions`: `ap-south-1,us-east-1,us-west-2`
   - `BedrockModelId`: `anthropic.claude-3-haiku-20240307-v1:0`
   - `CodeS3Bucket`: `myisb-lambda-code-641134885651`
   - `CodeS3Key`: `ai-lab-builder.zip`
   - `CacheTTLHours`: `24`
3. Acknowledged IAM resource creation → Submit.
4. Waited ~2 minutes for `CREATE_COMPLETE`.
5. Noted outputs: `WebUIUrl`, `GetApiKeyCommand`, `LambdaRoleArn`.

### Phase 5: Retrieve the stack outputs and the API key value

**Why**: Several values from the deployed stack are needed for ongoing use (web UI URL, Lambda ARN, API key). The API key value lives in API Gateway, not in CloudFormation outputs (security).

**What we did**:

**5.1 Note the stack outputs (CloudFormation console):**

1. CloudFormation → Stacks → `InnovationSandbox-AILabBuilder` → **Outputs** tab.
2. Copied these values to a notepad:

   | Output key | Example value | Used for |
   |---|---|---|
   | `WebUIUrl` | `https://5hpq8ovo05.execute-api.ap-south-1.amazonaws.com/prod/` | Open in a browser to use the form |
   | `ApiBaseUrl` | Same URL without trailing slash | API endpoint base |
   | `ApiKeyId` | Short alphanumeric ID | The API key's identifier (NOT the secret) |
   | `GetApiKeyCommand` | Full `aws apigateway get-api-key ...` string | CLI shortcut to fetch the key value |
   | `LambdaRoleArn` | `arn:aws:iam::641134885651:role/myisb-ai-lab-builder-role` | Reference for the Blueprint's `HubAccountId` parameter (extract the 12-digit account ID) |
   | `FunctionName` | `myisb-ai-lab-builder` | Lambda function name (debugging) |
   | `LogGroupName` | `/aws/lambda/myisb-ai-lab-builder` | CloudWatch log group |
   | `TableName` | `myisb-AILabs` | DynamoDB table |

**5.2 Retrieve the actual API key VALUE (API Gateway console):**

CloudFormation hides API key values for security — `ApiKeyId` is just the identifier. To get the real key:

1. AWS Console → API Gateway → left sidebar → **API Keys**.
2. Click the key named **`myisb-ai-lab-builder-key`**.
3. Find the **API key** row (showing `••••••••`) → click **Show**.
4. Copy the revealed value (looks like `f7Hq8sLpQwErTyUiOpAsDfGhJkLzXcVbNm`).
5. Saved to notepad — this is what students paste into the web form's "API Key" field (saved to their browser localStorage, only needs to be done once per browser).

**Alternative (CLI shortcut)**: copy the value of the `GetApiKeyCommand` output and paste it into PowerShell — it prints the API key value directly. Same result, faster if you have AWS CLI configured.

### Phase 6: Create the Blueprint StackSet (in Hub account)

**Why**: ISB Blueprints register existing CloudFormation StackSets — they don't take raw templates. So we created the StackSet first.

**What we did**:
1. Hub account → CloudFormation → StackSets → Create StackSet.
2. **Permissions**: Self-service.
3. **IAM admin role**: `InnovationSandbox-myisb-IntermediateRole` (auto-created by ISB).
4. **IAM execution role**: `InnovationSandbox-myisb-SandboxAccountRole` (ISB pre-creates this in each sandbox).
5. **Template**: uploaded `InnovationSandbox-AILabBlueprint.yaml`.
6. **StackSet name**: `AI-Lab-Deployer-Blueprint`.
7. **Parameters**: `HubAccountId=641134885651`, `Namespace=myisb`.
8. **Deployment targets**: had to enter at least one account. Initially tried `641134885651` (Hub) — failed because the Hub doesn't have the SandboxAccountRole. Deleted that failed instance. The StackSet definition stayed ACTIVE despite the failed instance.

### Phase 7: Register the Blueprint in the ISB UI

**Why**: This tells ISB to deploy the StackSet into every sandbox using the AI Lab Sandbox lease template.

**What we did**:
1. ISB Admin UI → Administration → Blueprints → Add new blueprint.
2. **Step 1 — Blueprint Configuration**: Name `AI Lab Deployer`.
3. **Step 2 — StackSet Selection**: picked `AI-Lab-Deployer-Blueprint` from the dropdown.
4. **Step 3 — Deployment Configuration**: region `ap-south-1`.
5. **Step 4 — Review and Submit**.

### Phase 8: Create the AI Lab Sandbox lease template

**Why**: Students need a lease template option that includes the AI Lab Deployer Blueprint.

**What we did**:
1. ISB UI → Lease Templates → Add new lease template.
2. **Name**: `AI Lab Sandbox`.
3. **Budget limit**: `$50`.
4. **Lease duration**: `7 days`.
5. **Requires approval**: Yes (admin must approve every request).
6. **Visibility**: Public.
7. **Blueprint**: ticked `AI Lab Deployer`.
8. Saved.

### Phase 9: Test end-to-end — request a lease as a student

**What we did**:
1. Logged in as the test student `Pallavi` (IDC user `myisb_IsbUsersPS`).
2. Requested a sandbox using the AI Lab Sandbox template.
3. Logged in as admin → Approved.
4. ISB provisioned sandbox account (got `514917275417`), moved through Available → Active.
5. The StackSet auto-deployed `InnovationSandbox-AILabBlueprint.yaml` into that account — creating `AILabDeployerRole` and (originally) `AILabAccessRole`.

### Phase 10: Use the AI Lab Builder

**What we did**:
1. Opened the WebUIUrl in a browser.
2. Filled in API key (saved to localStorage), sandbox account ID `514917275417`, lab document, prompt.
3. Clicked Generate & Deploy.
4. Response showed status `deploying`, `policyAttachError: null`, `grantedServices: [...s3 + baseline...]`.

### Phase 11 (added later): Verify per-lab IAM (Option B)

**What we did**:
- Decided that students getting `PowerUserAccess` was too broad.
- Implemented Option B: Lambda attaches a scoped inline policy to the student's access role per lab.
- Required changes:
  - Blueprint: removed `PowerUserAccess` from `LabAIRole`, added `iam:PutRolePolicy` permission on `AILabDeployerRole` scoped to `LabAIRole`.
  - Lambda: added `@aws-sdk/client-iam` (bundled in runtime), added `attachLabPolicy`/`detachLabPolicy` functions, mapping table from CFN resource types to IAM service prefixes, integrated into POST /generate and DELETE handlers.
  - New lab response fields: `grantedServices`, `policyAttachError`, `accessPolicyName`.

### Phase 12: Embed the API key in the served HTML form

**Why**: Students were having to enter the API key manually in the form. Sharing the key across many students was painful and error-prone.

**What we did**:
- Added a new `ApiKeyValue` CloudFormation parameter (NoEcho) to `InnovationSandbox-AILabBuilder.template`.
- Changed the MOCK integration's response template from `text/html: |` to `text/html: !Sub |`, allowing CFN to interpolate parameter values into the served HTML.
- Added a JS runtime check in the served HTML: `if (EMBEDDED_KEY) { el('k').value = EMBEDDED_KEY; hide the API Key card }`.
- Updated stack with the actual key value retrieved from API Gateway → API Keys → Show.
- After stack update, manually clicked **Deploy API** in API Gateway console (CFN doesn't auto-refresh stage on integration changes).

**Trade-off**: the key IS visible in page source (anyone who right-clicks → View source). For internal/classroom use this is acceptable — actual security comes from SCP + lease budget + sandbox account scoping, not the API key.

### Phase 13: Add file upload to the web form

**Why**: Students often have lab documents in `.md` or `.txt` files. Forcing them to copy-paste was friction.

**What we did**:
- Added a `<input type="file" id="df" accept=".md,.txt,.markdown,...">` next to the existing textarea in the served HTML.
- Added JS event listener using `FileReader.readAsText()` to populate the textarea when a file is selected.
- Added 60 KB client-side size check (server enforces 50K chars as separate validation).
- Updated stack + manually redeployed API stage.

Students can still paste/type directly — the file picker is additive.

### Phase 14: Inject "Open AI Lab Builder" button into the ISB UI

**Why**: Students had to bookmark the WebUIUrl separately from ISB. Wanted a single-click entry from the lease card.

**What we did**:

**Approach considered and rejected**:
- *Tampermonkey userscript* — requires each student to install a browser extension.
- *Fork the ISB UI source* — multi-day work + maintenance forever.

**Approach taken**:
- Modified the deployed ISB UI's `index.html` directly to load an external script.
- Hit the **CSP block**: ISB UI sets `script-src 'self'`, which forbids inline `<script>...code...</script>` blocks. Initially tried inline, got CSP violation.
- Restructured to use external script: `<script src="/ai-lab-builder-button.js"></script>` — allowed by `'self'` because the script lives in the same S3 bucket.
- Created `ai-lab-builder-button.js` that uses `MutationObserver` to watch for ISB UI re-renders, finds the "Login to account" buttons inside "AI Lab Sandbox" cards, and injects an "Open AI Lab Builder" button next to each.
- Uploaded both files to the ISB UI's S3 bucket (`compute-cloudfrontuiapiisbfrontendbucket1a358e74-kcljlzjf7qw7`) at the bucket root.
- Invalidated CloudFront cache for `/index.html` and `/ai-lab-builder-button.js`.

**Caveat**: ISB stack upgrades that replace `index.html` will wipe this change. Re-apply after each upgrade (2-minute job: re-upload + re-invalidate).

### Phase 15: Add server-side YAML sanitizer for AI mistakes

**Why**: Despite explicit rules in the SYS prompt, Claude kept emitting:
- `KeyName: ''` on EC2 instances (rejected by EC2 API: `"Invalid value '' for keyPairNames"`).
- Duplicate `Parameters: {}` placeholder blocks alongside the real `Parameters:` definition.

These caused stack rollbacks. LLMs are unreliable about negative instructions like "never do X" — they often do X anyway.

**What we did**:
- Added a `sanitizeTemplate(yaml)` function to `index.js` and `ai-lab-builder-handler.ts`.
- Two regex strips:
  1. Remove `KeyName: ''` and `KeyName: ""` lines entirely.
  2. Remove empty placeholder `Parameters: {}` / `Outputs: {}` blocks (the AI sometimes emits one empty block at top and the real block later).
- Wired into POST `/generate` flow: runs RIGHT AFTER Bedrock returns the template, BEFORE forbidden-types check and ValidateTemplate.
- The cleaned template is what gets validated, deployed, AND cached. So subsequent cache hits also benefit.

**Design lesson**: For hard constraints, post-process the LLM output in code. Don't rely on prompt-engineered negative rules alone.

### Phase 16 (ongoing): SYS prompt tightening

Over multiple iterations, the SYS env var grew with explicit rules to address AI failure modes:

| Rule appended | Why |
|---|---|
| "CRITICAL YAML RULES: Tags MUST be inside Properties, not at resource level" | Issue 4 — Tags indentation bug |
| Example showing correct 2-space indentation with Tags nested inside Properties | Reinforce the YAML rule with a concrete example |
| "AMI rules: NEVER hardcode AMI IDs; use SSM parameter reference like `{{resolve:ssm:...}}`" | AI was hardcoding us-east-1 AMIs into ap-south-1 deploys |
| "NEVER set KeyName property on EC2 instances - omit it entirely" | AI kept inserting `KeyName: ''` |

The SYS env var lives on the Lambda; updates don't require a stack redeploy (env var changes are read at cold start, new invocations get new values).

---

## Part 5: Issues encountered and how we resolved them

### Issue 1 — `Code: bucket does not exist`

**Cause**: S3 bucket was in a different region than the stack deployment.

**Fix**: Ensure the S3 bucket is in the same region as the CFN stack (both `ap-south-1`).

### Issue 2 — Bedrock "Model use case details have not been submitted"

**Cause**: AWS added a separate use-case form for Anthropic models in 2024. Basic model access isn't enough.

**Fix**: Bedrock → Model Catalog → Claude 3 Haiku → Submit use case details (Company name, industry, end user info). Approval typically <15 minutes.

### Issue 3 — Initial Blueprint StackSet deploy failed with `Should have InnovationSandbox-myisb-SandboxAccountRole role`

**Cause**: We tried to deploy the StackSet's first instance into the Hub account itself. Hub isn't a sandbox, so it doesn't have ISB's `SandboxAccountRole`.

**Fix**: Deleted the failed Hub-account stack instance. The StackSet definition stayed ACTIVE. ISB now creates instances directly in real sandbox accounts at lease approval time.

### Issue 4 — AI generated invalid YAML (Tags at wrong indentation)

**Cause**: Claude's prompt said "tag every resource" but didn't specify WHERE. Claude put `Tags:` as a sibling of `Properties:` instead of nested inside.

**Symptom**: `CloudFormation validation failed: Invalid template resource property 'Tags'`

**Fix options**:
- Retry the request (Claude is non-deterministic — usually correct on retry).
- Tightened the lab document with an explicit "Tags must be inside the Properties block" instruction.
- Could be permanently fixed by appending to the Lambda's `SYS` env var.

### Issue 5 — Switch Role failed with "Invalid information in one or more fields"

**Cause**: The IDC permission set `IsbUsersPS` restricts `sts:AssumeRole` to specific role-name patterns. `AILabAccessRole` didn't match the pattern. Even the admin (`IsbAdminsPS`) had the same restriction.

**Symptom (CLI version)**: `AccessDenied: User ... is not authorized to perform: sts:AssumeRole on resource: arn:aws:iam::514917275417:role/AILabAccessRole`

**Fix**: Renamed the student access role from `AILabAccessRole` to **`LabAIRole`**. Role names starting with `Lab` match the IDC permission set's pattern (same naming convention as existing `Lab1Role` / `Lab2Role`).

**Files updated**:
- `InnovationSandbox-AILabBlueprint.yaml` (resource logical ID, RoleName, IAM policy scope, Outputs)
- `index.js` (ACCESS_ROLE_NAME constant)
- `ai-lab-builder-handler.ts` (same constant)

**Deployment**: re-zipped `index.js`, uploaded to S3, pushed to Lambda; updated StackSet template, pushed update to existing stack instance.

### Issue 6 (caveat) — Switch Role can't carry over to CloudShell easily

**Cause**: AWS CloudShell uses the current IDC session, not the assumed `LabAIRole` session.

**Workaround**: For inspecting per-lab policies, run `aws sts assume-role` in CloudShell first, then `export` the credentials, then run subsequent AWS CLI commands as the assumed role.

### Issue 7 — ISB UI's Content Security Policy blocked inline `<script>`

**Cause**: When we added an injection script to the ISB UI's `index.html` as `<script>...code...</script>`, the browser blocked it with:

> `Executing inline script violates the following Content Security Policy directive: 'script-src' 'self'`

ISB UI's CSP forbids inline scripts. `'self'` allows scripts from the same origin (the bucket), but not inlined.

**Fix**: Restructured to use an external script file. Moved the JS to `ai-lab-builder-button.js` in the same S3 bucket, then referenced it via `<script src="/ai-lab-builder-button.js"></script>`. Same-origin script load satisfies `'self'` — no inline policy violation.

**Lesson**: When patching CSP-protected web apps, always serve injected JS as external files from the same origin. Never inline.

### Issue 8 — AI consistently emits `KeyName: ''` despite SYS prompt rule

**Cause**: Added explicit rule to SYS prompt: *"NEVER set KeyName property on EC2 instances - omit it entirely if no key is needed (empty string is invalid)."*. Claude ignored it across multiple generations.

**Symptom**: Stack rolled back with `"Invalid value '' for keyPairNames. It should not be blank"` from the EC2 API.

**Fix**: Added a `sanitizeTemplate()` post-processor in the Lambda that strips `KeyName: ''` and `KeyName: ""` lines from the AI's output BEFORE validation/deploy. Regex:

```javascript
t.replace(/^[ \t]*KeyName:\s*(?:''|"")\s*(?:#.*)?$\r?\n?/gm, '');
```

**Lesson**: LLMs are unreliable about negative instructions. Hard constraints belong in code, not prompts.

### Issue 9 — AI emits duplicate `Parameters:` blocks

**Cause**: AI sometimes outputs both an empty `Parameters: {}` placeholder near the top AND a real `Parameters:` block later in the template (after Resources/Outputs). YAML duplicate top-level keys are undefined behavior — CFN sometimes parses (taking the last), sometimes fails.

**Fix**: Added second regex to `sanitizeTemplate()`:

```javascript
t.replace(/^Parameters:\s*\{\s*\}\s*\r?\n/gm, '');
t.replace(/^Outputs:\s*\{\s*\}\s*\r?\n/gm, '');
```

Removes empty placeholder blocks; the real block remains untouched.

### Issue 10 — Cache serves stale bad templates after a fix

**Cause**: The 24h template cache (`CacheKeyIndex` GSI) is keyed on `SHA-256(document + prompt)`. After fixing the SYS prompt or sanitizer, re-submitting the same document + prompt hits the cache and serves the OLD broken template — never invoking Bedrock or the new sanitizer.

**Symptom**: Repeated identical failures even after deploying fixes.

**Fix** (one of):
- **Quick**: Change one word in the prompt (e.g., add "v2"). Different cache key → fresh generation.
- **Permanent**: Delete the specific lab record from DynamoDB (`myisb-AILabs` table, key = lab id).
- **Nuclear**: Wait 24 hours for TTL expiry.

**Lesson**: When debugging AI generation issues, always force a cache miss before assuming your fix didn't work.

---

## Part 6: Reproducing the setup from scratch

If you were starting over today, do these phases in order:

```
Phase 1: Update AccountPool IsbManagedRegions in Org Mgmt account
Phase 2: Enable Bedrock model access + use case form in Hub account
Phase 3: Create S3 bucket + zip & upload index.js
Phase 4: Deploy InnovationSandbox-AILabBuilder.template in Hub account
Phase 5: Retrieve API key from API Gateway
Phase 6: Create StackSet from InnovationSandbox-AILabBlueprint.yaml
        (Self-service permissions, IntermediateRole, SandboxAccountRole)
Phase 7: Register the StackSet as an ISB Blueprint via the ISB UI
Phase 8: Create "AI Lab Sandbox" lease template, attach the Blueprint
Phase 9: Test - request a lease, approve, generate a simple lab
```

Detailed walkthroughs are in `AI-Lab-Builder-Guide.md`.

---

## Part 7: Operational reference

### Where things live

| Resource | Account | Region |
|---|---|---|
| Lambda `myisb-ai-lab-builder` | Hub `641134885651` | `ap-south-1` |
| API Gateway `myisb-ai-lab-builder-api` | Hub | `ap-south-1` |
| DynamoDB `myisb-AILabs` (with CacheKeyIndex GSI + TTL) | Hub | `ap-south-1` |
| API Key + Usage Plan | Hub | `ap-south-1` |
| `AILabDeployerRole` | Each leased sandbox | global (IAM) |
| `LabAIRole` | Each leased sandbox | global (IAM) |
| `ailab-*` CloudFormation stacks | Each leased sandbox | `ap-south-1` |
| StackSet `AI-Lab-Deployer-Blueprint` | Hub | `ap-south-1` |
| Lab code zip (`ai-lab-builder.zip`) | S3 bucket `myisb-lambda-code-641134885651` | `ap-south-1` |
| ISB UI button script (`ai-lab-builder-button.js`) | S3 bucket `compute-cloudfrontuiapiisbfrontendbucket1a358e74-kcljlzjf7qw7` | `ap-south-1` |
| Modified ISB UI `index.html` (loads the button script) | Same ISB UI S3 bucket as above | `ap-south-1` |

### How to update each component

| Change | What to update |
|---|---|
| AI behavior / system prompt | Edit `SYS` env var on the Lambda (no rebuild) |
| Forbidden resource types | Edit `FORBIDDEN` env var on the Lambda |
| API key value embedded in form | Update `ApiKeyValue` parameter on the AILabBuilder stack + manually redeploy API stage |
| Cache TTL | Edit `CacheTTLHours` parameter on the AILabBuilder stack |
| Allowed regions | Edit `AllowedRegions` parameter + ensure AccountPool's `IsbManagedRegions` matches |
| Handler logic (incl. sanitizer rules) | Edit `ai-lab-builder-handler.ts` for clarity, then update `index.js`, rezip, re-upload to S3, push to Lambda |
| Per-sandbox IAM (deployer/access role permissions) | Edit `InnovationSandbox-AILabBlueprint.yaml`, update StackSet, push to instances |
| AI Lab Builder button styling / behavior | Edit `ai-lab-builder-button.js` locally, re-upload to ISB UI S3 bucket, invalidate CloudFront `/ai-lab-builder-button.js` |
| ISB UI script injection (e.g., add a new button) | Edit local `index.html`, re-upload to ISB UI S3 bucket, invalidate CloudFront `/index.html` |

### Logs and debugging

| What | Where |
|---|---|
| Lambda execution logs | CloudWatch → `/aws/lambda/myisb-ai-lab-builder` (Hub account) |
| API Gateway logs | CloudWatch → `API-Gateway-Execution-Logs_<api-id>/prod` (Hub) |
| AI-generated stack events | CloudFormation Stacks tab → `ailab-*` stack (sandbox account) |
| Lab records | DynamoDB → `myisb-AILabs` table (Hub) |
| Per-lab inline policies | IAM → Roles → `LabAIRole` → Permissions tab (sandbox account) |

### Inspecting per-lab IAM (Option B)

In the sandbox account, run from CloudShell or with admin creds:

```bash
aws iam list-role-policies --role-name LabAIRole
# Lists all lab-<id> inline policy names

aws iam get-role-policy --role-name LabAIRole --policy-name lab-<labId>
# Shows the actual JSON policy for a specific lab
```

---

## Part 8: Student usage (post-setup)

### One-time
Nothing. The API key is now embedded in the form (Phase 12). Students never need to enter or store credentials.

### Per lab
1. **Request lease**: ISB UI → Request a sandbox → pick **AI Lab Sandbox** template → submit.
2. **Wait for admin approval** (admin gets a notification, reviews, approves).
3. **Once lease is active**: note the sandbox account ID on the lease card (12 digits).
4. **Open the AI Lab Builder** by clicking the **"Open AI Lab Builder"** button on the lease card (injected via the script in Phase 14). Opens in a new tab.
5. **Fill in the form**:
   - Sandbox Account ID — paste from lease card
   - Lab Document — either click **Choose File** to upload a `.md`/`.txt` (Phase 13), or paste/type directly
   - What infrastructure do you need? — natural-language prompt
   - Lab name (optional)
6. Click **Generate & Deploy**.
7. Wait ~30 seconds (or instant if cache hit). The response shows `policyAttachError: null` and `grantedServices: [...]`.
8. **Sign in to the sandbox** via the ISB UI → "Login to account" button.
9. **Switch role to LabAIRole**:
   ```
   https://signin.aws.amazon.com/switchrole?account=<sandbox-id>&roleName=LabAIRole&displayName=AI-Lab
   ```
10. **Use the lab**. Navigate to the services the lab uses — should work. Other services should return `AccessDenied` (proving per-lab IAM scoping is active).

### When done
- Lease ends automatically (duration or budget). AWS Nuke wipes everything: stacks, roles, inline policies.
- Or manually terminate the lease from the ISB UI.
- The cached template entry in DynamoDB persists until its 24-hour TTL expires (so a re-request with the same document + prompt reuses the cached result).

---

## Part 9: Cost summary

| Item | Order-of-magnitude |
|---|---|
| Bedrock call (cache miss) | ~$0.001 per `/generate` |
| Bedrock cache hit | ~$0 (DynamoDB query, free tier) |
| API Gateway | $3.50 per million calls |
| Lambda | Free tier covers thousands per month |
| DynamoDB | Free tier; TTL auto-cleans cache |
| Per-lab AWS resources | Bounded by lease budget (typically $50) — auto-cleanup on threshold |

---

## Part 10: Lessons learned (for future similar work)

1. **AWS IDC permission sets often restrict `sts:AssumeRole` by role-name pattern.** When creating roles students need to switch into, name them to match the existing pattern (e.g., starting with `Lab` here).

2. **CloudFormation inline Lambda code is hard-capped at 4096 chars.** For anything non-trivial, plan to host the code in S3 from day one. Either precompiled JS (no npm) or built via a script.

3. **AWS Lambda Node.js 20 runtime bundles AWS SDK v3.** No `npm install` needed for `@aws-sdk/*` packages. Massively simplifies deployment for GUI-only users.

4. **Bedrock has a separate use-case form for Anthropic models.** Basic Model Access isn't enough. Allow ~15 minutes for approval.

5. **ISB Blueprints wrap existing CloudFormation StackSets, not raw templates.** You must create the StackSet first, then register the StackSet in ISB.

6. **CFN StackSet creation wizard requires at least one target.** Use any throwaway account you have admin in; delete the instance afterward. The StackSet definition stays ACTIVE.

7. **AI-generated CFN is non-deterministic.** Always include `ValidateTemplate` before `CreateStack`. Always retry on validation failure (Claude usually fixes itself on second attempt). For chronic issues, tighten the system prompt with explicit examples.

8. **Per-lab IAM (Option B) is engineering-cheap and security-meaningful.** ~80 lines of handler code + an `iam:PutRolePolicy` permission gets you scoped per-lab grants.

9. **Switch Role from IDC has gotchas.** Trust policies matter, but so do IDC permission set restrictions on the *caller* side. When debugging, use `aws sts assume-role` from CloudShell — the error messages are clearer than the Switch Role UI's generic "Invalid information".

10. **AWS Nuke as the cleanup mechanism is brilliant.** No need to track lab teardown — the lease ends, the account is wiped, the AI-generated infrastructure goes with it.

11. **LLMs are unreliable about negative instructions ("never do X").** Hard constraints belong in code, not prompts. Build a post-processor (like our `sanitizeTemplate()`) to strip known-bad patterns. The prompt is the soft guard; the sanitizer is the hard guard.

12. **CSP'd web apps require external script files, not inline scripts.** When injecting custom JS into a page with `script-src 'self'`, you cannot use `<script>...code...</script>` — you must host the JS as a separate file at the same origin and reference it via `<script src="...">`.

13. **CloudFront caches aggressively; always invalidate after S3 changes.** Updating an S3 file without invalidating means students still see the old version for hours. Use `/index.html` or `/*` invalidations after any UI file change.

14. **The AI Lab Builder template cache is keyed on document + prompt.** When debugging AI generation issues, ALWAYS bypass the cache (change one word in the prompt, or delete the DDB record). Otherwise you'll loop on stale bad templates and conclude your fix didn't work when it did.

15. **CFN parameter values can be NoEcho but still rendered into HTML via `!Sub`.** This lets you embed secrets (like API keys) into served content without storing them in the template file. The trade-off: anyone with HTTP access can view source and see the value.

16. **MOCK integration changes in API Gateway require a manual stage deployment.** CloudFormation updates the integration template but does NOT auto-push to the live stage. After any change to a MOCK response template, manually click **Deploy API** in the API Gateway console.

17. **ISB UI changes don't survive Compute stack upgrades.** Any file modified in the ISB UI's S3 bucket (e.g., `index.html`) gets overwritten when AWS Solutions releases a new ISB version. Keep modified files version-controlled locally so re-applying after an upgrade is a 2-minute job.

---

## Part 11: Lab completion verification — "cross-validation" (Phases 17–19)

### What we built

A KodeKode-style "did the student finish the lab?" check. After a student builds
infrastructure in their sandbox, they click **Verify Completion** in the AI Lab
Builder form. The Hub Lambda derives objective completion criteria from the lab
document (via Bedrock), runs them **read-only** against the student's sandbox
account, and returns pass/fail per check plus an overall percentage.

### Why this design

- The lab document already describes what the student must build, so the same
  document Bedrock reads to grant permissions is reused to derive the
  **completion checks** — no separate rubric to author.
- Verification reads the student's real AWS resources, so it proves they
  actually built the thing, not just intent.

### How it works (request flow)

1. Browser: `GET /ai-lab/{id}?verify=true` — reuses the existing `{id}` route
   (same pattern as `?refresh=true`), so **no new API Gateway resource** is
   needed; only the Lambda code changes.
2. Lambda loads the lab record from DynamoDB (`myisb-AILabs`).
3. If the lab has no stored `checks`, it calls Bedrock (`generateChecks`) to
   derive them from the lab document and saves them on the record. Checks are
   also generated at lab-creation time in `/ai-lab/generate` and
   `/ai-lab/permissions`.
4. Lambda assumes the sandbox's deployer role **read-only**:
   `AIPermsDeployerRole` for permissions-only labs, `AILabDeployerRole` for full
   labs (with dual-blueprint fallback via `assumeWithFallback`).
5. It runs each check against the sandbox using the matching AWS read API and
   tallies pass/fail.
6. The result is persisted on the lab record (`verification`, `lastVerifiedAt`)
   and returned; the form renders a checklist with the percentage.

### Supported check types (read-only)

`s3_bucket_exists`, `s3_bucket_versioning_enabled`, `s3_object_exists`,
`ec2_instance_running`, `ec2_instance_exists`, `vpc_exists`,
`lambda_function_exists`, `dynamodb_table_exists`, `rds_instance_available`,
`sns_topic_exists`, `sqs_queue_exists`, `log_group_exists`,
`cfn_stack_complete`. A dedicated `CHECKS_SYSTEM_PROMPT` constrains Bedrock to
emit ONLY these types (with their params) so every generated check is runnable.

### Blueprint change (required for permissions-only labs)

`AIPermsDeployerRole` was IAM-only by design (it could only manage inline
policies on `LabPermsRole`). Verification needs to READ the student's resources,
so we added a read-only policy (`LabVerificationReadOnly`) to that role —
read-only wildcards: `ec2:Describe*`, `s3:Get*`/`s3:List*`,
`lambda:List*`/`Get*`, `dynamodb:List*`/`Describe*`, `rds:Describe*`,
`sns:List*`, `sqs:List*`/`Get*`, `logs:Describe*`/`Get*`,
`cloudformation:List*`/`Describe*`. The full-mode `AILabDeployerRole` already
had these via its `ec2:* / s3:* / ...` grants, so it needed no change. The same
read policy was added to `DualPermsDeployerRole` in the dual blueprint.

### Files changed

| File | Change |
|---|---|
| `index.js` (deployed artifact) | `generateChecks`, the check engine (`runOneCheck`, `makeClients`, `verifyLab`), the `?verify=true` branch, and check generation in the two create endpoints. New SDK client requires (S3, EC2, Lambda, DynamoDB control, RDS, SNS, SQS, CloudWatch Logs) — all bundled in the Lambda Node 20 runtime, no `npm install`. |
| `ai-lab-builder-handler.ts` | Mirror of the same logic (readable source of truth). |
| `InnovationSandbox-AIPermissionsBlueprint.yaml` | Added `LabVerificationReadOnly` to `AIPermsDeployerRole`. |
| `InnovationSandbox-AIDualBlueprint.yaml` | Added `LabVerificationReadOnly` to `DualPermsDeployerRole`. |
| `InnovationSandbox-AILabBuilder.template` | "Verify Completion" button + result renderer in the served form. |

### New fields on the lab record

`checks` (array of `{id,title,type,params,hint}`), `checksError`,
`verification` (`{passed,total,percent,results,verifiedAt}`), `lastVerifiedAt`.

### Deployment

1. Re-zip `index.js` → upload to `myisb-lambda-code-641134885651` → Lambda
   "Upload from S3".
2. Update the AI Permissions StackSet (and the dual StackSet if used) with the
   edited Blueprint → push to existing instances so active sandboxes get the
   read permissions.
3. Update the `InnovationSandbox-AILabBuilder` stack → API Gateway → Deploy API
   → `prod` (for the form button).

### Issue 11 — a correct bucket reported FAIL (grader too strict + no versioning check)

**Symptom**: a student created an S3 bucket with versioning enabled, but Verify
showed `0/1 (0%)` — `[FAIL] S3 bucket with versioning — Bucket … has 0 object(s)`.

**Cause**: the AI-generated check required objects in the bucket (`minObjects`)
and the engine had no real versioning check, so the AI approximated "versioning"
with an object-count check. The empty (but correct) bucket failed on object count.

**Fix**:
1. Added a real `s3_bucket_versioning_enabled` check (`GetBucketVersioning`,
   passes when `Status === 'Enabled'`).
2. Tightened `CHECKS_SYSTEM_PROMPT`: never require objects unless the lab
   EXPLICITLY says to upload/store files; use the versioning check for "enable
   versioning"; one requirement per check.
3. Broadened the deployer read policy to read-only wildcards so
   `s3:GetBucketVersioning` (and future property checks) aren't denied.

**Note**: checks are generated once at lab creation and stored on the record, so
existing labs keep their old (bad) checks. After redeploying, create a **new
lab** to pick up the corrected criteria.

**Lesson**: completion checks must be able to express resource PROPERTIES (not
just existence). When the check vocabulary is too small, the LLM substitutes a
wrong-but-available check. Grow the vocabulary instead of trusting the proxy.

---

## Part 12: Landing-page UI redesign (Phase 20)

### What we did

- Imported a landing-page design from Claude Design (project `da3ba84d-…`, file
  `AI Lab Builder Landing.dc.html`) using the design MCP (`DesignSync`).
- Converted it to a standalone `ai-lab-builder-landing.html` — stripped the
  Claude Design framework scaffolding (`<x-dc>`, `<helmet>`, `<sc-if>`,
  `support.js`, the `data-dc-script`) and wired the CTA buttons to the form URL.
  This is an optional public marketing page that can be hosted on the ISB UI S3
  bucket / CloudFront.
- Rebuilt the **served form page** (the API Gateway MOCK HTML inside
  `InnovationSandbox-AILabBuilder.template`) into the same landing design — nav,
  marketing hero, the working "Create a New Lab" form, "How it works", and
  footer — so the page the **Open AI Permissions** button opens IS the landing
  page, with a fully functional form.

### Why the served form is rebuilt (not the static file pointed to)

The form must call the API with the embedded API key. Serving the page from the
**same origin** as the API (the prod WebUIUrl) keeps API-key embedding
(`${ApiKeyValue}`) and same-origin `fetch` working. A separately-hosted static
page would trigger CORS preflight (because of the `x-api-key` custom header) and
would have no embedded key, so it would not function without additional CORS +
key-handling work.

### Form-page features (all functional, not mock)

Clickable mode cards (Full Build / Permissions Only) replacing the old radio
buttons; real inputs; file upload showing the chosen filename; live character
counters; a green ✓ when the account ID is a valid 12 digits; themed action
buttons; and a success panel that highlights the **Lab ID** (for naming
resources) and the **role to switch into** (with a one-click Switch Role link),
plus the verification checklist.

### No button change needed

`ai-lab-builder-button.js` already targets `…/prod/?mode=policy-only`. Rebuilding
that served page is what makes "Open AI Permissions" land on the new UI.
`?mode=policy-only` still auto-selects the Permissions Only card on load.

### Deployment

Update the `InnovationSandbox-AILabBuilder` stack with the edited template →
API Gateway → Deploy API → `prod` → hard-refresh. (Form-only; combine with the
Part 11 Lambda + Blueprint deploys to make Verify actually run.)

---

## Quick reference card

```
ADMIN SETUP (once):
  1. Bedrock model access + use case form (Hub account)
  2. Create S3 bucket: myisb-lambda-code-641134885651
  3. Zip index.js → upload to S3
  4. Deploy InnovationSandbox-AILabBuilder.template
  5. Get API key from API Gateway (Show)
  6. Update stack with ApiKeyValue parameter → manually Deploy API stage
  7. Create StackSet AI-Lab-Deployer-Blueprint
  8. Register Blueprint in ISB UI
  9. Create AI Lab Sandbox lease template (require approval)
 10. Upload modified index.html + ai-lab-builder-button.js to ISB UI bucket
 11. Invalidate CloudFront /index.html and /ai-lab-builder-button.js

PER LEASE:
  Student requests AI Lab Sandbox → admin approves → ISB auto-deploys Blueprint
  Student clicks "Open AI Lab Builder" button on the lease card
  Student fills form (no API key entry needed!) - paste OR upload doc + prompt
  Lambda → cache check → Bedrock → sanitize YAML → validate → deploy in sandbox
        → attach per-lab IAM policy to LabAIRole
  Student clicks Login to account → IDC → switch role to LabAIRole → uses lab

CLEANUP:
  Lease ends → AWS Nuke wipes sandbox account
  (no manual cleanup needed)

DEBUG / OPS:
  Lambda logs:            CloudWatch /aws/lambda/myisb-ai-lab-builder (Hub)
  Lab records:            DynamoDB myisb-AILabs (Hub) - see grantedServices, cacheKey
  Stack errors:           CloudFormation Events tab (sandbox, as LabAIRole)
  Per-lab IAM policies:   IAM → Roles → LabAIRole → Permissions (sandbox)
  Force cache miss:       Change one word in prompt, OR delete DDB record
  Push Lambda code update: rezip index.js → upload to S3 → Lambda Console Upload from S3
  After ISB UI file edit: re-upload to bucket → CloudFront invalidation

KEY URLS / NAMES:
  Hub account:                641134885651
  Namespace:                  myisb
  Allowed regions:            ap-south-1, us-east-1, us-west-2
  Lambda function:            myisb-ai-lab-builder
  DynamoDB table:             myisb-AILabs (with CacheKeyIndex GSI + TTL)
  S3 code bucket:             myisb-lambda-code-641134885651
  ISB UI S3 bucket:           compute-cloudfrontuiapiisbfrontendbucket1a358e74-kcljlzjf7qw7
  CloudFront distribution:    E2ZCIQHNLWCFIB
  Student access role:        LabAIRole       (NOT AILabAccessRole - renamed for IDC pattern)
  Cross-account deployer:     AILabDeployerRole
  Blueprint StackSet:         AI-Lab-Deployer-Blueprint
  ISB Blueprint name:         AI Lab Deployer
  ISB Lease Template:         AI Lab Sandbox

FEATURES ADDED (in order):
  Phase 1-11:  Core feature (Bedrock + CFN deploy + Option B per-lab IAM)
  Phase 12:    API key embedded in form via ApiKeyValue parameter
  Phase 13:    File upload (.md/.txt) added to web form
  Phase 14:    "Open AI Lab Builder" button injected into ISB UI lease cards
  Phase 15:    YAML sanitizer post-processes AI mistakes (KeyName, dup Parameters)
  Phase 16:    SYS prompt tightened iteratively (AMI rules, KeyName, Tags indent)
  Phase 17:    Lab completion verification — GET /ai-lab/{id}?verify=true,
               AI-generated checks run read-only against the sandbox
  Phase 18:    Read-only verify perms (LabVerificationReadOnly) added to
               AIPermsDeployerRole + DualPermsDeployerRole
  Phase 19:    s3_bucket_versioning_enabled check + CHECKS_SYSTEM_PROMPT
               tightened (fixed false-fail on a correct but empty bucket)
  Phase 20:    Landing-page UI — served form rebuilt into the Claude Design
               landing layout (nav, hero, working form, how-it-works, footer)

VERIFICATION (cross-validation):
  Endpoint:              GET /ai-lab/{id}?verify=true
  Check generation:      Bedrock (CHECKS_SYSTEM_PROMPT) from the lab document
  Check execution:       read-only AWS APIs via the sandbox deployer role
  Lab record fields:     checks[], checksError, verification{}, lastVerifiedAt
  Force re-grade:        create a NEW lab (checks are stored per-lab at creation)
  Deploy:                Lambda zip + AI Permissions StackSet update (read perms)
                         + AILabBuilder stack update + Deploy API
```
