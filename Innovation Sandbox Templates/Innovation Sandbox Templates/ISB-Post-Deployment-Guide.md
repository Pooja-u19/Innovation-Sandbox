# Innovation Sandbox on AWS — Complete Deployment & Configuration Guide

---

## Part A: Stack Deployment — Which Template Goes Where

You need 3 AWS accounts:

| Account | Purpose |
|---------|---------|
| **Org Management account** | The root account of your AWS Organization |
| **IAM IDC account** | Account where IAM Identity Center is enabled (usually the same as Org Management) |
| **Hub account** | A dedicated **member account** within your Organization for running ISB workloads |

> **IMPORTANT**: Do NOT deploy Data and Compute stacks in the Management account.
> The Hub account should be a separate member account with strict access controls.
> All 4 stacks must be deployed in the **same AWS Region** where IAM Identity Center is enabled.

### Deployment Order

| # | Template | Deploy In | Key Parameters |
|---|----------|-----------|----------------|
| 1 | `InnovationSandbox-AccountPool.template` | **Org Management account** | `HubAccountId` = your Hub account ID, `ParentOuId` = root or OU ID |
| 2 | `InnovationSandbox-IDC.template` | **IAM IDC account** (usually Org Management) | `HubAccountId` = your Hub account ID, `OrgMgtAccountId` = Management account ID |
| 3 | `InnovationSandbox-Data.template` | **Hub account** | `Namespace` = same namespace used in all stacks |
| 4 | `InnovationSandbox-Compute.template` | **Hub account** | `OrgMgtAccountId` = Management account ID, `IdcAccountId` = IDC account ID |

- Stacks 1 and 2 can be deployed in parallel (no dependency on each other)
- Stack 3 (Data) must be deployed before Stack 4 (Compute)
- Use the **same `Namespace`** value across all 4 stacks

### Common Deployment Errors

| Error | Cause | Fix |
|-------|-------|-----|
| Organizations "too many requests" | OUs and SCPs created in parallel | Add `DependsOn` chains to AccountPool template (already done in modified template) |
| RAM ResourceShare CREATE_FAILED | RAM sharing not enabled for Organization | Run `aws ram enable-sharing-with-aws-organization` in Org Management account, wait 2 min, redeploy |
| WAFv2 IPSet `0.0.0.0/0` invalid | WAFv2 rejects `/0` prefix | Use `0.0.0.0/1,128.0.0.0/1` (the template default) instead |

---

## Part B: Post-Deployment Configuration

After all 4 stacks are deployed successfully, follow these steps in order.

---

### Prerequisites Before You Start

Run this command once from the **Org Management account** CLI to enable RAM sharing (if not done already):

```bash
aws ram enable-sharing-with-aws-organization
```

Wait 1-2 minutes for it to propagate.

---

## Step 1: Get the CloudFront URL

1. Go to **AWS CloudFormation** console in the **Hub account**
2. Click on the **Compute stack** (e.g., `InnovationSandbox-Compute`)
3. Go to the **Outputs** tab
4. Copy the value of **`CloudFrontDistributionUrl`** — this is your `<WEB_APP_URL>`
   - Example: `https://duyXXXXXXXeh.cloudfront.net`

Save this value. You will need it multiple times below.

---

## Step 2: Create the SAML 2.0 Application

Go to the **IAM Identity Center** console (in the account where IDC is enabled, usually the Org Management account).

1. In the left sidebar, go to **Application assignments** → **Applications**
2. Click the **Customer managed** tab
3. Click **Add application**
4. Under "Setup preference", choose **I have an application I want to set up**
5. Under "Application type", choose **SAML 2.0**, then click **Next**
6. Fill in:
   - **Display name**: `InnovationSandbox` (or any name you prefer)
   - **Description**: `Innovation Sandbox SAML Application`
7. Under "Application metadata", choose **Manually type your metadata values**
8. Fill in:
   - **Application ACS URL**: `<WEB_APP_URL>/api/auth/login/callback`
     - Example: `https://duyXXXXXXXeh.cloudfront.net/api/auth/login/callback`
   - **Application SAML audience**: `Isb-<NAMESPACE>-Audience`
     - Example: If your namespace is `myisb`, enter `Isb-myisb-Audience`
9. Click **Submit**

---

## Step 3: Map Application Attributes

Still in IAM Identity Center, on the application you just created:

1. Click **Actions** → **Edit attribute mappings**
2. For the **Subject** row, set:
   - **Maps to this string value or user attribute in IAM Identity Center**: `${user:email}`
   - **Format**: `emailAddress`
3. Click **Save Changes**

> **WARNING**: Do NOT leave these fields empty. If the Subject mapping is blank or the format is "unspecified", you will get "Application sign in error — No access" when trying to log in. Both fields are required.

---

## Step 4: Assign Groups to the Application

1. On the application page, go to the **Assigned users and groups** section
2. Click **Assign users and groups**
3. Select the 3 ISB groups created by the IDC stack:
   - `<namespace>_IsbAdminsGroup`
   - `<namespace>_IsbManagersGroup`
   - `<namespace>_IsbUsersGroup`
4. Click **Assign**

---

## Step 5: Assign Users to Groups

1. In IAM Identity Center, go to **Groups** in the left sidebar
2. Click on each group and add the appropriate users:
   - **IsbAdminsGroup** — users who will administer the sandbox solution
   - **IsbManagersGroup** — users who will approve/manage lease requests
   - **IsbUsersGroup** — regular users who will request sandboxes
3. If you don't have users yet, go to **Users** → **Add user** to create them first

---

## Step 6: Save the SAML Configuration Values

1. Go back to **Applications** → click your **InnovationSandbox** application
2. Click **Actions** → **Edit configuration** (you don't need to change anything, just read the values)
3. Copy and save these values:

| Value | Where to find it |
|-------|-------------------|
| **IAM Identity Center sign-in URL** | On the Edit configuration page |
| **IAM Identity Center sign-out URL** | On the Edit configuration page |
| **IAM Identity Center Certificate** | Download the `.pem` file from the Edit configuration page |
| **Application SAML audience** | The value you entered in Step 2 (e.g., `Isb-myisb-Audience`) |

4. Also note your **AWS access portal URL** from IAM Identity Center → **Settings** → **AWS access portal URL**
   - Example: `https://d-9f67516e41.awsapps.com/start`

---

## Step 7: Upload the SAML Certificate to Secrets Manager

1. Go to **AWS Secrets Manager** in the **Hub account**
2. Find the secret named: `/InnovationSandbox/<NAMESPACE>/Auth/IDPCert`
3. Click **Retrieve secret value** → **Edit**
4. Choose **Plaintext**
5. Open the `.pem` certificate file you downloaded in Step 6
6. Copy the entire certificate content (including the `-----BEGIN CERTIFICATE-----` and `-----END CERTIFICATE-----` lines)
7. Paste it into the Plaintext field
8. Click **Save**

---

## Step 8: Update the Global Configuration in AppConfig

1. Go to **AWS AppConfig** in the **Hub account**
2. Click **Applications** → choose `InnovationSandboxData-Config-Application-XXXXXXX`
3. Under "Configuration Profiles and Feature Flags", click on `InnovationSandboxData-Config-GlobalConfigHostedConfiguration-XXXXX`
4. Click **View details**
5. Click **Create version**
6. Update the following values in the YAML:

```yaml
# Change this from true to false to allow users to access the solution
maintenanceMode: false

# Fill in all auth values
auth:
  idpSignInUrl: "<IAM Identity Center sign-in URL from Step 6>"
  idpSignOutUrl: "<IAM Identity Center sign-out URL from Step 6>"
  idpAudience: "Isb-<NAMESPACE>-Audience"
  webAppUrl: "<CloudFront URL from Step 1>"
  awsAccessPortalUrl: "<AWS access portal URL from Step 6>"
  sessionDurationInMinutes: 60

# Set a verified SES email for notifications (optional but recommended)
notification:
  emailFrom: "<your-verified-ses-email@example.com>"
```

7. Click **Create hosted configuration version**
8. Click **Start Deployment**
9. Select the version you just created
10. Click **Start Deployment**

**Important**: Be careful with YAML formatting, whitespace, and capitalization. Incorrect formatting will break the solution.

---

## Step 9: Onboard AWS Accounts (Optional)

To add sandbox accounts to the pool:

1. Go to **AWS Organizations** in the Org Management account
2. Move the AWS accounts you want to use as sandboxes into the **Entry** OU
   - Located under: `<NAMESPACE>_InnovationSandboxAccountPool` → `Entry`
3. The solution will automatically register and process them

---

## Step 10: Verify Everything Works

1. Open the CloudFront URL from Step 1 in your browser
2. You should see the Innovation Sandbox login page
3. Log in with a user that belongs to one of the ISB groups
4. If you see the dashboard, the setup is complete

---

## Troubleshooting

| Error | Fix |
|-------|-----|
| "Incorrect global configuration" | Check AppConfig GlobalConfig values — all auth URLs must be valid and non-empty |
| "Invalid document signature" | The certificate in Secrets Manager is wrong or missing — redo Step 7 |
| Blank page after login | Check browser console for errors; ensure `webAppUrl` matches the actual CloudFront URL |
| RAM ResourceShare CREATE_FAILED | Run `aws ram enable-sharing-with-aws-organization` and redeploy the IDC and AccountPool stacks |
| RAM share has 0 resources/principals | RAM org-sharing wasn't enabled before deployment — enable it, then delete and redeploy IDC + AccountPool stacks |
| Organizations "too many requests" | Use the modified AccountPool template with DependsOn chains |
| Hub account under ISB AccountPool OU | SCPs block all actions (CloudWatch, logs, etc.) — move Hub account to Organization root immediately |
| WAFv2 IPSet error with `0.0.0.0/0` | Use `0.0.0.0/1,128.0.0.0/1` instead (the template default) |
| "Application sign in error — No access" | Ensure: (1) your user is in an ISB group, (2) that group is assigned to the SAML app, (3) the ACS URL is correct, (4) attribute mappings are filled in |
| "Maintenance Mode" banner for non-admin users | Go to AppConfig → GlobalConfig → set `maintenanceMode: false` → deploy new version |
| "Session expired" on first login | Click "Login Again" — this is normal on first load, the retry will work |
| ApplicationInsights AccessDenied | Control Tower SCPs or other guardrails blocking the Hub account — remove Control Tower or move Hub account out of restricted OUs |
| SSM GetParameter cross-account denied | RAM share not working — verify RAM shares show Associated status with correct principal and resource |
| `{"message": "Internal server error"}` | Check CloudWatch logs in Hub account for details; often caused by missing AppConfig values or SCP restrictions |

---

## Important Notes

- The **Hub account must NEVER be placed under the Innovation Sandbox AccountPool OU**. The SCPs on that OU will block everything. Keep it under the Organization root or a non-ISB OU.
- **AWS Control Tower is NOT required** for ISB. If Control Tower SCPs are causing issues, consider decommissioning it or moving the Hub account outside Control Tower-managed OUs.
- **SES sandbox mode** works fine for testing — just verify the sender email in SES first. Recipients also need to be verified in sandbox mode. If you don't need email notifications yet, put any verified email in the `emailFrom` field.
- **Application ACS URL** must be exactly `<CloudFront-URL>/api/auth/login/callback` — NOT `/_auth/callback` or any other path.

---

Source: [AWS Innovation Sandbox Documentation](https://docs.aws.amazon.com/solutions/latest/innovation-sandbox-on-aws/)
