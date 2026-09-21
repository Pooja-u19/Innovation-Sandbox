// AI Lab Builder - Lambda handler (precompiled from ai-lab-builder-handler.ts).
// Designed to run on AWS Lambda Node.js 20 runtime with zero bundled
// dependencies — every @aws-sdk/* package below is included in the runtime.
//
// To deploy via the Console:
//   1. Right-click this file -> Send to -> Compressed (zipped) folder
//   2. Rename the resulting "index.zip" to "ai-lab-builder.zip"
//   3. Upload to your Lambda code S3 bucket via the S3 Console
//   4. Deploy InnovationSandbox-AILabBuilder.template

const { createHash } = require('crypto');
const {
  BedrockRuntimeClient,
  InvokeModelCommand,
} = require('@aws-sdk/client-bedrock-runtime');
const {
  CloudFormationClient,
  CreateStackCommand,
  DescribeStacksCommand,
  DeleteStackCommand,
  ValidateTemplateCommand,
  ListStacksCommand,
} = require('@aws-sdk/client-cloudformation');
const { STSClient, AssumeRoleCommand } = require('@aws-sdk/client-sts');
// Option B: IAM client used to attach per-lab inline policies to
// AILabAccessRole in the sandbox account.
const {
  IAMClient,
  PutRolePolicyCommand,
  DeleteRolePolicyCommand,
  ListRolesCommand,
  ListRolePoliciesCommand,
  GetRolePolicyCommand,
  ListAttachedRolePoliciesCommand,
  GetPolicyCommand,
  GetPolicyVersionCommand,
} = require('@aws-sdk/client-iam');
const { DynamoDBClient, ListTablesCommand } = require('@aws-sdk/client-dynamodb');
const {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  DeleteCommand,
  ScanCommand,
  QueryCommand,
} = require('@aws-sdk/lib-dynamodb');
// --- Lab completion verification ("did the student finish the lab?") ---
// Read-only clients used to inspect the student's sandbox account against
// AI-generated completion checks. All bundled in the Lambda Node 20 runtime.
const { S3Client, ListBucketsCommand, ListObjectsV2Command, GetBucketVersioningCommand } = require('@aws-sdk/client-s3');
const { EC2Client, DescribeInstancesCommand, DescribeVpcsCommand } = require('@aws-sdk/client-ec2');
const { LambdaClient, ListFunctionsCommand } = require('@aws-sdk/client-lambda');
const { RDSClient, DescribeDBInstancesCommand } = require('@aws-sdk/client-rds');
const { SNSClient, ListTopicsCommand } = require('@aws-sdk/client-sns');
const { SQSClient, ListQueuesCommand } = require('@aws-sdk/client-sqs');
const { CloudWatchLogsClient, DescribeLogGroupsCommand } = require('@aws-sdk/client-cloudwatch-logs');
const { APIGatewayClient, GetRestApisCommand, GetStagesCommand } = require('@aws-sdk/client-api-gateway');
const { BedrockAgentClient, ListAgentsCommand } = require('@aws-sdk/client-bedrock-agent');
const { SageMakerClient, ListEndpointsCommand, ListModelsCommand, ListTrainingJobsCommand } = require('@aws-sdk/client-sagemaker');
const { CloudWatchClient, DescribeAlarmsCommand, ListDashboardsCommand } = require('@aws-sdk/client-cloudwatch');
const { ResourceGroupsTaggingAPIClient, GetResourcesCommand } = require('@aws-sdk/client-resource-groups-tagging-api');

const bedrock = new BedrockRuntimeClient({});
const sts = new STSClient({});
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const MODEL_ID = process.env.MODEL;
const TABLE_NAME = process.env.TABLE;
const CACHE_INDEX = process.env.CACHE_INDEX || 'CacheKeyIndex';
const CACHE_TTL_SECONDS =
  parseInt(process.env.CACHE_TTL_HOURS || '24', 10) * 3600;
const SYSTEM_PROMPT = process.env.SYS;
// Permissions-only mode (the "AI Permissions Sandbox" lease template) uses a
// different system prompt that asks Bedrock for a JSON list of IAM service
// prefixes the lab needs — no CFN generation, no stack deployment.
const PERMISSIONS_SYSTEM_PROMPT = process.env.SYS_PERMISSIONS;
const FORBIDDEN_RESOURCE_SUBSTRINGS = (process.env.FORBIDDEN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const MAX_DOCUMENT_CHARS = 50000;
// Full-mode roles (AI Lab Sandbox lease template + AILabBlueprint):
//  - DEPLOYER_ROLE_NAME: cross-account role the Hub Lambda assumes to deploy
//    AI-generated CFN templates into the sandbox.
//  - ACCESS_ROLE_NAME: role the student switches into. Must start with "Lab"
//    so the ISB IDC permission sets allow sts:AssumeRole on it.
const DEPLOYER_ROLE_NAME = process.env.DEPLOYER_ROLE || 'AILabDeployerRole';
const ACCESS_ROLE_NAME = process.env.ACCESS_ROLE || 'LabAIRole';
// Permissions-only mode roles (AI Permissions Sandbox lease template +
// AIPermissionsBlueprint). Different roles so the two flows are fully
// isolated — a sandbox provisioned with one Blueprint can't be used with
// the other mode's endpoint.
const PERMS_DEPLOYER_ROLE_NAME = process.env.PERMS_DEPLOYER_ROLE || 'AIPermsDeployerRole';
const PERMS_ACCESS_ROLE_NAME = process.env.PERMS_ACCESS_ROLE || 'LabPermsRole';
// Fallback role names from the dual blueprint
// (InnovationSandbox-AIDualBlueprint.yaml). The dual blueprint uses different
// names than the standalone Blueprints so it can coexist without clashing on
// IAM role names. assumeWithFallback() tries the primary first, then these.
const DUAL_DEPLOYER_ROLE_NAME = process.env.DUAL_DEPLOYER_ROLE || 'DualLabDeployerRole';
const DUAL_ACCESS_ROLE_NAME = process.env.DUAL_ACCESS_ROLE || 'LabDualAIRole';
const DUAL_PERMS_DEPLOYER_ROLE_NAME = process.env.DUAL_PERMS_DEPLOYER_ROLE || 'DualPermsDeployerRole';
const DUAL_PERMS_ACCESS_ROLE_NAME = process.env.DUAL_PERMS_ACCESS_ROLE || 'LabDualPermsRole';

// Option B: map AWS::Service::Resource CFN type names to the IAM service
// prefix that gates them. Most service names match their IAM prefix when
// lowercased — these are the exceptions worth special-casing.
// Source: https://docs.aws.amazon.com/service-authorization/latest/reference/reference_policies_actions-resources-contextkeys.html
const SERVICE_NAME_OVERRIDES = {
  elasticloadbalancingv2: 'elasticloadbalancing',
  opensearchservice: 'es',
  elasticsearch: 'es',
  kinesisfirehose: 'firehose',
  serverless: 'lambda', // SAM resources are mostly Lambda
  docdb: 'rds', // DocDB uses RDS APIs
  apigatewayv2: 'apigateway',
  // Cognito needs both (the AI might generate either UserPool or IdentityPool)
  cognito: 'cognito-idp', // partial — we add cognito-identity in the policy too
};

// Services we should never grant via the per-lab policy.
// Never grant these to a student, even as an inferred dependency.
// (iam and sts are NOT here anymore - they are handled specially in
// buildLabPolicy: scoped IAM execution-role management + sts identity only.)
const SERVICE_DENYLIST = new Set([
  'organizations',
  'account',
]);

// Service dependency graph. Many AWS services cannot function without other
// services they call internally (execution roles, networking, container
// registry, logging, ...). When a lab uses a "primary" service we auto-add its
// dependencies so students don't hit AccessDenied on things they never listed.
// Keys and values are IAM service prefixes (lowercase).
const SERVICE_DEPENDENCIES = {
  sagemaker: ['iam', 'ec2', 'ecr', 'logs', 'cloudwatch', 'sts', 's3', 'kms', 'application-autoscaling'],
  // EC2 labs need a way to get INTO the instance. ec2-instance-connect backs
  // the console "Connect" button (its own prefix - "ec2:*" does NOT cover
  // ec2-instance-connect:SendSSHPublicKey); ssm/ssmmessages/ec2messages back
  // Session Manager. These live HERE rather than in BASELINE_SERVICES so only
  // labs that actually provision EC2 receive them.
  ec2: ['ec2-instance-connect', 'ssm', 'ssmmessages', 'ec2messages', 'iam'],
  // Plain Lambda does NOT need ec2. Only a VPC-attached Lambda does (it creates
  // ENIs) - and in that case the lab document will mention a VPC/subnet and the
  // AI will list ec2 itself, which then pulls in the ec2 deps above.
  lambda: ['iam', 'logs'],
  glue: ['iam', 's3', 'logs', 'ec2'],
  ecs: ['iam', 'ec2', 'ecr', 'logs', 'elasticloadbalancing'],
  eks: ['iam', 'ec2', 'ecr', 'logs'],
  batch: ['iam', 'ec2', 'ecs', 'ecr', 'logs'],
  emr: ['iam', 'ec2', 's3', 'logs'],
  states: ['iam', 'logs'],
  stepfunctions: ['iam', 'logs'],
  codebuild: ['iam', 'logs', 's3'],
  codepipeline: ['iam', 's3'],
  apigateway: ['iam', 'logs'],
  firehose: ['iam', 's3', 'logs'],
  kinesis: ['iam', 'logs'],
  rds: ['ec2', 'kms', 'logs'],
  elasticbeanstalk: ['iam', 'ec2', 's3', 'cloudformation', 'autoscaling', 'elasticloadbalancing'],
  autoscaling: ['ec2', 'iam'],
  transcribe: ['iam', 's3'],
  comprehend: ['iam', 's3'],
  rekognition: ['iam', 's3'],
  bedrock: ['iam', 's3'],
  cloudformation: ['iam'],
};

// Expand a service list to include the internal dependencies of each service.
function expandDependencies(services) {
  const out = new Set(services);
  for (const s of services) {
    const deps = SERVICE_DEPENDENCIES[s];
    if (deps) deps.forEach((d) => out.add(d));
  }
  return Array.from(out);
}

// Read-only IAM: always granted so the IAM console dashboard loads and the
// student can list/inspect roles, policies, users and groups. All read-only -
// the console Dashboard itself calls iam:GetAccountSummary /
// GetAccountPasswordPolicy / ListAccountAliases on load, which is why an
// iam-lab used to fail with "Access denied to iam:GetAccountSummary".
const IAM_READONLY_ACTIONS = [
  // Account-level (IAM Dashboard load)
  'iam:GetAccountSummary', 'iam:GetAccountPasswordPolicy', 'iam:ListAccountAliases',
  'iam:GenerateCredentialReport', 'iam:GetCredentialReport',
  // Roles & policies
  'iam:ListRoles', 'iam:GetRole', 'iam:ListRolePolicies', 'iam:GetRolePolicy',
  'iam:ListAttachedRolePolicies', 'iam:ListPolicies', 'iam:GetPolicy',
  'iam:GetPolicyVersion', 'iam:ListPolicyVersions', 'iam:ListInstanceProfiles',
  'iam:ListInstanceProfilesForRole', 'iam:GetInstanceProfile', 'iam:ListRoleTags',
  // Users & groups (read-only browsing)
  'iam:ListUsers', 'iam:GetUser', 'iam:GetLoginProfile', 'iam:ListAccessKeys',
  'iam:ListUserPolicies', 'iam:GetUserPolicy', 'iam:ListAttachedUserPolicies',
  'iam:ListGroups', 'iam:GetGroup', 'iam:ListGroupsForUser', 'iam:ListGroupPolicies',
  'iam:GetGroupPolicy', 'iam:ListAttachedGroupPolicies', 'iam:ListUserTags',
  'iam:ListMFADevices', 'iam:ListVirtualMFADevices', 'iam:ListSSHPublicKeys',
  'iam:ListSigningCertificates', 'iam:ListServiceSpecificCredentials',
  // Identity providers & certs (console panels)
  'iam:ListSAMLProviders', 'iam:ListOpenIDConnectProviders', 'iam:ListServerCertificates',
];
// Execution-role management: granted only when a lab's services need to create
// and pass service roles (SageMaker, Lambda, Glue, ECS ...).
const IAM_EXECUTION_ACTIONS = [
  'iam:CreateRole', 'iam:DeleteRole', 'iam:PutRolePolicy', 'iam:DeleteRolePolicy',
  'iam:AttachRolePolicy', 'iam:DetachRolePolicy', 'iam:PassRole',
  'iam:UpdateAssumeRolePolicy', 'iam:CreateServiceLinkedRole', 'iam:DeleteServiceLinkedRole',
  'iam:CreateInstanceProfile', 'iam:DeleteInstanceProfile',
  'iam:AddRoleToInstanceProfile', 'iam:RemoveRoleFromInstanceProfile',
  'iam:CreatePolicy', 'iam:DeletePolicy', 'iam:CreatePolicyVersion', 'iam:DeletePolicyVersion',
  'iam:TagRole', 'iam:UntagRole',
];
// Belt-and-suspenders hard deny: for the DEFAULT case a student can never
// create IAM users / access keys / change the account password policy.
const IAM_DANGEROUS_DENY = [
  'iam:CreateUser', 'iam:DeleteUser', 'iam:CreateAccessKey', 'iam:DeleteAccessKey',
  'iam:CreateLoginProfile', 'iam:UpdateLoginProfile', 'iam:PutUserPolicy',
  'iam:AttachUserPolicy', 'iam:UpdateAccountPasswordPolicy',
  'iam:CreateSAMLProvider', 'iam:CreateOpenIDConnectProvider',
];

// Full IAM user/group lifecycle (INCLUDING access keys). Granted ONLY for labs
// that explicitly teach IAM user management (see requiresIamUserManagement) and
// that already include the iam service. Safe-ish because the sandbox is
// SCP-restricted, region-locked, budget-capped, and AWS-Nuked at lease end -
// so any keys created here only work inside this ephemeral account.
const IAM_USER_MANAGEMENT_ACTIONS = [
  'iam:CreateUser', 'iam:DeleteUser', 'iam:TagUser', 'iam:UntagUser',
  'iam:CreateLoginProfile', 'iam:UpdateLoginProfile', 'iam:DeleteLoginProfile',
  'iam:AttachUserPolicy', 'iam:DetachUserPolicy', 'iam:PutUserPolicy', 'iam:DeleteUserPolicy',
  'iam:CreateAccessKey', 'iam:DeleteAccessKey', 'iam:UpdateAccessKey',
  'iam:CreateGroup', 'iam:DeleteGroup', 'iam:AddUserToGroup', 'iam:RemoveUserFromGroup',
  'iam:PutGroupPolicy', 'iam:DeleteGroupPolicy', 'iam:AttachGroupPolicy', 'iam:DetachGroupPolicy',
];

// Even when IAM user management is allowed, these stay hard-denied - they alter
// ACCOUNT-WIDE authentication / federation, not per-user lab resources.
const IAM_ACCOUNT_HARD_DENY = [
  'iam:UpdateAccountPasswordPolicy', 'iam:DeleteAccountPasswordPolicy',
  'iam:CreateSAMLProvider', 'iam:DeleteSAMLProvider', 'iam:UpdateSAMLProvider',
  'iam:CreateOpenIDConnectProvider', 'iam:DeleteOpenIDConnectProvider',
];

// Phrases that mark a lab as explicitly teaching the IAM USER (not role)
// lifecycle. Only then do we relax the user/access-key deny. A lab that just
// needs iam:PassRole for a service role contains none of these, so it stays
// locked down - least privilege by default.
const IAM_USER_INTENT = [
  'iam user', 'create user', 'create an iam user', 'create a user', 'new iam user',
  'delete user', 'user account', 'access key', 'login profile',
  'programmatic access', 'add user', 'iam group',
];
function requiresIamUserManagement(docText) {
  const hay = String(docText || '').toLowerCase();
  return IAM_USER_INTENT.some((p) => hay.indexOf(p) !== -1);
}

// Baseline services EVERY lab receives regardless of what the document says.
// KEEP THIS LIST MINIMAL - anything added here is granted even to labs that
// have no use for it, which breaks least privilege.
// CloudFormation so the student can deploy/inspect their own stack;
// CloudWatch + Logs so they can debug. Nothing else belongs here.
// EC2 connectivity (ec2-instance-connect / ssm / ssmmessages / ec2messages) is
// deliberately NOT here - it hangs off `ec2` in SERVICE_DEPENDENCIES so only
// EC2 labs get it.
// cloudshell is safe to grant universally: CloudShell runs AS the student's
// existing role, so it adds NO new AWS permissions - it only changes HOW they
// call the APIs they already have. Without it "run this in the AWS CLI" labs
// fail because the student cannot open a shell at all. Allowed by the ISB SCP.
const BASELINE_SERVICES = [
  'cloudformation',
  'cloudwatch',
  'logs',
  'cloudshell',
];

function response(statusCode, body) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
    body: JSON.stringify(body),
  };
}

function newId() {
  return 'ailab-' + Math.random().toString(36).slice(2, 12);
}

function extractJSON(text) {
  const cleaned = text.replace(/```\w*\s*/g, '').trim();
  try { return JSON.parse(cleaned); } catch (_) { /* fall through */ }
  const start = cleaned.indexOf('{');
  if (start === -1) return null;
  let depth = 0, inString = false, escape = false;
  for (let i = start; i < cleaned.length; i++) {
    const c = cleaned[i];
    if (escape) { escape = false; continue; }
    if (c === '\\') { escape = true; continue; }
    if (c === '"') inString = !inString;
    if (inString) continue;
    if (c === '{') depth++;
    if (c === '}') {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(cleaned.substring(start, i + 1)); }
        catch (_) { return null; }
      }
    }
  }
  return null;
}

function findForbiddenResources(yaml) {
  return FORBIDDEN_RESOURCE_SUBSTRINGS.filter(
    (sub) => yaml.includes('AWS::' + sub),
  );
}

// Strip patterns the AI consistently gets wrong despite the system prompt.
// LLMs are unreliable about negative instructions, so we sanitize the output
// before validation/deploy. Each pattern documents what it fixes.
function sanitizeTemplate(yaml) {
  var t = yaml;
  // 1. Remove KeyName: '' / KeyName: "" lines. EC2 rejects empty string.
  //    AI keeps inserting this despite the rule.
  t = t.replace(/^[ \t]*KeyName:\s*(?:''|"")\s*(?:#.*)?$\r?\n?/gm, '');
  // 2. Collapse duplicate top-level "Parameters:" / "Outputs:" blocks.
  //    If the AI emits "Parameters: {}" followed later by a real
  //    "Parameters:" block, drop the empty placeholder.
  t = t.replace(/^Parameters:\s*\{\s*\}\s*\r?\n/gm, '');
  t = t.replace(/^Outputs:\s*\{\s*\}\s*\r?\n/gm, '');
  // 3. Fix invalid SSM AMI reference syntax. AI invents multiple bad
  //    variants — this unified regex catches all of them and converts to
  //    the proper CFN dynamic reference:
  //      '{{resolve:ssm:/path/to/param}}'
  //
  //    Matches:
  //      !Ref 'AWS::SSM::Parameter::Value[/path]'   (square brackets)
  //      !Ref 'AWS::SSM::Parameter::Value[/path]'   (typo'd colons)
  //      !Ref 'AWS::SSM::Parameter:/path'           (single colon, no Value)
  //      !Ref 'AWS::SSM::Parameter::/path'          (extra colon)
  t = t.replace(
    /!Ref\s+['"]AWS::SSM::Parameter(?:::Value)?:?\[?(\/[^'"\]]+)\]?['"]/g,
    "'{{resolve:ssm:$1}}'"
  );
  // 4. Type-only variant (no path embedded in the ARN). Default to AL2023.
  //    This is a fallback - the AI shouldn't really emit this for AMIs.
  t = t.replace(
    /!Ref\s+['"]AWS::SSM::Parameter::Value<AWS::EC2::Image::Id>['"]/g,
    "'{{resolve:ssm:/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64}}'"
  );
  // 5. Fix Tags placed at resource level instead of inside Properties.
  //    AI sometimes forgets Properties: for simple resources like
  //    InternetGateway. Pattern: Type line directly followed by Tags
  //    at the same indent (no Properties block between).
  //    Before:  <4sp>Type: AWS::X\n<4sp>Tags:
  //    After:   <4sp>Type: AWS::X\n<4sp>Properties:\n<6sp>Tags:
  t = t.replace(
    /^( {4})Type:(\s+AWS::[^\n]+)\n( {4})Tags:/gm,
    '$1Type:$2\n$1Properties:\n$1  Tags:'
  );
  // 6. Replace hardcoded AvailabilityZone with Fn::Select dynamic lookup.
  //    AI sometimes uses an AZ from the wrong region (e.g., "us-east-1a"
  //    when deploying in ap-south-1). Using !Select [0, !GetAZs ''] makes
  //    CloudFormation pick the first AZ of WHICHEVER region is deploying.
  //    This sidesteps the entire region-mismatch problem.
  t = t.replace(
    /^( *)AvailabilityZone:\s*['"]?([a-z]{2}-[a-z]+-\d+[a-z])['"]?\s*(?:#[^\n]*)?$/gm,
    "$1AvailabilityZone: !Select [0, !GetAZs '']"
  );
  return t;
}

// Detect templates that try to use default-VPC patterns. ISB sandboxes
// often have NO default VPC, AND we want every lab to create its own
// networking so AWS Nuke can cleanly tear it all down without touching
// account-level defaults. Returns an array of problems (empty if clean).
function detectDefaultVpcUsage(yaml) {
  var problems = [];
  var hasEc2Instance = /Type:\s*AWS::EC2::Instance\b/.test(yaml);
  var hasVpc = /Type:\s*AWS::EC2::VPC\b/.test(yaml);
  // SecurityGroups (plural, with GroupName) only works in default VPC.
  // SecurityGroupIds (with !Ref) is what we want.
  var usesGroupNameStyle = /^\s*SecurityGroups:\s*\n\s*-\s*['"]?[A-Za-z0-9_-]+['"]?\s*$/m.test(yaml);
  if (hasEc2Instance && !hasVpc) {
    problems.push('Template has EC2::Instance but no EC2::VPC - the lab will fail in sandboxes without a default VPC. The lab must create its own VPC, subnet, IGW, and route table.');
  }
  if (usesGroupNameStyle) {
    problems.push('Template uses SecurityGroups property (with GroupName) which only works with the default VPC. Use SecurityGroupIds (with !Ref) or NetworkInterfaces[].GroupSet instead.');
  }
  return problems;
}

function computeCacheKey(document, prompt) {
  return createHash('sha256')
    .update(document)
    .update(' ')
    .update(prompt)
    .digest('hex');
}

async function findCachedTemplate(cacheKey) {
  if (CACHE_TTL_SECONDS <= 0) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  const out = await ddb.send(new QueryCommand({
    TableName: TABLE_NAME,
    IndexName: CACHE_INDEX,
    KeyConditionExpression: 'cacheKey = :k',
    FilterExpression: 'cacheExpiresAt > :n',
    ExpressionAttributeValues: { ':k': cacheKey, ':n': nowSec },
    Limit: 1,
  }));
  const hit = (out.Items || [])[0];
  if (!hit) return null;
  return {
    template: hit.template,
    explanation: hit.explanation,
    resourceTypes: hit.resourceTypes,
  };
}

// Reusable assume-role helper. Returns just credentials so callers can
// build whichever AWS client they need (CFN, IAM, etc.) without reassuming.
async function assumeIntoSandbox(sandboxAccountId, roleName) {
  const role = roleName || DEPLOYER_ROLE_NAME;
  const roleArn = 'arn:aws:iam::' + sandboxAccountId + ':role/' + role;
  const assumed = await sts.send(new AssumeRoleCommand({
    RoleArn: roleArn,
    RoleSessionName: 'AILabBuilder',
    ExternalId: sandboxAccountId,
    DurationSeconds: 3600,
  }));
  const creds = assumed.Credentials;
  if (!creds) throw new Error('AssumeRole returned no credentials');
  return {
    accessKeyId: creds.AccessKeyId,
    secretAccessKey: creds.SecretAccessKey,
    sessionToken: creds.SessionToken,
  };
}

// Try the primary role name first; on failure, try the fallback (dual
// blueprint) role name. Returns { credentials, usedRoleName } so callers
// can remember which name worked and reuse it for related IAM calls.
// Lets one Lambda serve sandboxes deployed with either the standalone
// Blueprints (AILabBlueprint / AIPermissionsBlueprint) OR the dual one
// (AIDualBlueprint), without the WebUI having to know which is which.
async function assumeWithFallback(sandboxAccountId, primaryRoleName, fallbackRoleName) {
  try {
    const credentials = await assumeIntoSandbox(sandboxAccountId, primaryRoleName);
    return { credentials, usedRoleName: primaryRoleName };
  } catch (primaryErr) {
    if (!fallbackRoleName || fallbackRoleName === primaryRoleName) {
      throw primaryErr;
    }
    console.log('Primary role ' + primaryRoleName + ' failed, trying fallback ' + fallbackRoleName);
    try {
      const credentials = await assumeIntoSandbox(sandboxAccountId, fallbackRoleName);
      return { credentials, usedRoleName: fallbackRoleName };
    } catch (fallbackErr) {
      // Surface the primary error to keep messages familiar; include the
      // fallback in the suffix so the operator can see both were tried.
      var msg = (primaryErr.message || String(primaryErr)) +
                ' (fallback ' + fallbackRoleName + ' also failed: ' +
                (fallbackErr.message || String(fallbackErr)) + ')';
      var combined = new Error(msg);
      throw combined;
    }
  }
}

async function cfnForSandbox(sandboxAccountId) {
  // Full mode: try AILabDeployerRole first, fall back to DualLabDeployerRole.
  const r = await assumeWithFallback(
    sandboxAccountId, DEPLOYER_ROLE_NAME, DUAL_DEPLOYER_ROLE_NAME);
  return new CloudFormationClient({ credentials: r.credentials });
}

async function iamForSandbox(sandboxAccountId, roleName) {
  const credentials = await assumeIntoSandbox(sandboxAccountId, roleName);
  return new IAMClient({ credentials });
}

// Map a CFN resource type like "AWS::EC2::Instance" to one or more IAM
// service prefixes (e.g. "ec2"). Returns an array because some services
// like Cognito have multiple IAM prefixes for related resource types.
function resourceTypeToServices(resourceType) {
  const match = resourceType.match(/^AWS::([A-Za-z0-9]+)::/);
  if (!match) return [];
  const cfnService = match[1].toLowerCase();
  if (SERVICE_DENYLIST.has(cfnService)) return [];
  const override = SERVICE_NAME_OVERRIDES[cfnService];
  // Cognito IdentityPool needs cognito-identity, UserPool needs cognito-idp.
  // We can't tell from "AWS::Cognito::*" alone, so grant both.
  if (cfnService === 'cognito') return ['cognito-idp', 'cognito-identity', 'cognito-sync'];
  return [override || cfnService];
}

function resourceTypesToServices(resourceTypes) {
  const services = new Set(BASELINE_SERVICES);
  for (const rt of resourceTypes) {
    for (const svc of resourceTypeToServices(rt)) services.add(svc);
  }
  const withDeps = expandDependencies(Array.from(services)).filter((s) => !SERVICE_DENYLIST.has(s));
  return Array.from(new Set(withDeps)).sort();
}

// Extract resource types from generated YAML directly. We don't trust the
// AI's claimed resourceTypes list 100% — better to read what's actually
// in the template. Both are unioned in the calling code.
function extractResourceTypesFromYaml(yaml) {
  const types = new Set();
  const re = /^\s*Type:\s*['"]?(AWS::[A-Za-z0-9:]+)['"]?\s*$/gm;
  let m;
  while ((m = re.exec(yaml)) !== null) types.add(m[1]);
  return Array.from(types);
}

// Build a single Allow statement with all required service prefixes.
// IAM limits: per-role total inline policy size is 10240 bytes; this
// policy is ~50-300 bytes for typical labs.
function buildLabPolicy(services, opts) {
  const allowIamUsers = !!(opts && opts.allowIamUsers);
  const svc = new Set(services);
  // Grant service:* for everything except iam/sts (handled specially below).
  const wildcard = services.filter((s) => s !== 'iam' && s !== 'sts');
  const statements = [];
  if (wildcard.length > 0) {
    statements.push({
      Sid: 'LabScopedAccess',
      Effect: 'Allow',
      Action: wildcard.map((s) => s + ':*'),
      Resource: '*',
    });
  }
  // Baseline read-only IAM so the console can list/inspect roles & policies.
  statements.push({ Sid: 'IamReadOnly', Effect: 'Allow', Action: IAM_READONLY_ACTIONS, Resource: '*' });
  // If any service in this lab needs to create/pass execution roles (SageMaker,
  // Lambda, Glue, ECS ...), grant scoped execution-role management.
  if (svc.has('iam')) {
    statements.push({ Sid: 'IamExecutionRoleManagement', Effect: 'Allow', Action: IAM_EXECUTION_ACTIONS, Resource: '*' });
    if (allowIamUsers) {
      // Lab explicitly teaches IAM user management -> grant full user/group
      // lifecycle (incl. access keys), but keep account-wide auth/federation
      // changes denied.
      statements.push({ Sid: 'IamUserManagement', Effect: 'Allow', Action: IAM_USER_MANAGEMENT_ACTIONS, Resource: '*' });
      statements.push({ Sid: 'DenyAccountWideIam', Effect: 'Deny', Action: IAM_ACCOUNT_HARD_DENY, Resource: '*' });
    } else {
      // Default: hard-deny user/access-key creation.
      statements.push({ Sid: 'DenyDangerousIam', Effect: 'Deny', Action: IAM_DANGEROUS_DENY, Resource: '*' });
    }
  }
  // STS identity lookup (never full sts:*): needed by SageMaker/console.
  if (svc.has('sts')) {
    statements.push({ Sid: 'StsIdentity', Effect: 'Allow', Action: ['sts:GetCallerIdentity', 'sts:GetSessionToken'], Resource: '*' });
  }
  return JSON.stringify({ Version: '2012-10-17', Statement: statements });
}

// IAM caps the TOTAL size of all inline policies on a single role at 10,240
// bytes. Every grant writes a lab-<labId> policy, so repeated grants against
// the same sandbox used to pile up until IAM rejected them with
// "Maximum policy size of 10240 bytes exceeded for role LabPermsRole".
// A sandbox is leased to one student working one lab at a time, so the newest
// grant supersedes earlier ones: drop every other lab-* policy first.
async function prunePreviousLabPolicies(iam, roleName, keepPolicyName) {
  const stale = [];
  let marker;
  do {
    const page = await iam.send(new ListRolePoliciesCommand({
      RoleName: roleName,
      Marker: marker,
    }));
    (page.PolicyNames || []).forEach((n) => {
      if (n.startsWith('lab-') && n !== keepPolicyName) stale.push(n);
    });
    marker = page.IsTruncated ? page.Marker : undefined;
  } while (marker);
  for (const name of stale) {
    try {
      await iam.send(new DeleteRolePolicyCommand({
        RoleName: roleName,
        PolicyName: name,
      }));
    } catch (e) {
      // Non-fatal - keep pruning the rest. If the role is still over the size
      // limit, the PutRolePolicy below surfaces the real error to the caller.
      console.warn('prune failed for ' + name + ': ' + (e && e.message));
    }
  }
  return stale;
}

// Attach per-lab inline policy to AILabAccessRole in the sandbox.
// PolicyName format: lab-<labId>. Earlier lab-* policies are pruned first so
// the role never exceeds the IAM inline-policy size limit.
async function attachLabPolicy(sandboxAccountId, labId, resourceTypes) {
  const services = resourceTypesToServices(resourceTypes);
  const policyDocument = buildLabPolicy(services);
  // Try AILabDeployerRole first (standalone AILabBlueprint), fall back to
  // DualLabDeployerRole (AIDualBlueprint). Whichever assume works tells us
  // which student access role to write the policy to.
  const r = await assumeWithFallback(
    sandboxAccountId, DEPLOYER_ROLE_NAME, DUAL_DEPLOYER_ROLE_NAME);
  const iam = new IAMClient({ credentials: r.credentials });
  const accessRoleName = (r.usedRoleName === DUAL_DEPLOYER_ROLE_NAME)
    ? DUAL_ACCESS_ROLE_NAME : ACCESS_ROLE_NAME;
  const policyName = 'lab-' + labId;
  const pruned = await prunePreviousLabPolicies(iam, accessRoleName, policyName);
  await iam.send(new PutRolePolicyCommand({
    RoleName: accessRoleName,
    PolicyName: policyName,
    PolicyDocument: policyDocument,
  }));
  return { services, policyDocument, accessRoleName, pruned };
}

// Keywords that indicate a service is EXPLICITLY required by the lab document.
// Used to (a) force-include services the student named that the model missed,
// and (b) strip compute/database services the model hallucinated. Matching is
// word-boundary, case-insensitive, over the document + additional notes.
const SERVICE_KEYWORDS = {
  ec2: ['ec2', 'vpc', 'subnet', 'security group', 'key pair', 'keypair',
    'elastic ip', 'internet gateway', 'route table', 'nat gateway',
    'ec2 instance', 'ebs', 'virtual machine', 'auto scaling'],
  lambda: ['lambda'],
  dynamodb: ['dynamodb', 'dynamo'],
  s3: ['s3', 'bucket'],
  rds: ['rds', 'aurora', 'mysql', 'postgres', 'postgresql', 'mariadb', 'relational database'],
  ecs: ['ecs', 'fargate', 'container service', 'express mode'],
  ecr: ['ecr', 'container registry', 'image repository', 'docker image'],
  eks: ['eks', 'kubernetes', 'k8s'],
  codebuild: ['codebuild', 'code build', 'build project'],
  codepipeline: ['codepipeline', 'code pipeline'],
  codecommit: ['codecommit'],
  sns: ['sns'],
  sqs: ['sqs', 'message queue'],
  apigateway: ['api gateway', 'apigateway', 'rest api', 'http api'],
  iam: ['iam'],
  cognito: ['cognito', 'user pool', 'identity pool'],
  sagemaker: ['sagemaker', 'sage maker'],
  bedrock: ['bedrock'],
  glue: ['glue'],
  athena: ['athena'],
  kinesis: ['kinesis'],
  firehose: ['firehose'],
  redshift: ['redshift'],
  elasticache: ['elasticache', 'redis', 'memcached'],
  cloudfront: ['cloudfront'],
  route53: ['route 53', 'route53', 'hosted zone'],
  states: ['step function', 'state machine'],
  efs: ['efs', 'elastic file system'],
  elasticbeanstalk: ['beanstalk'],
};

// Compute + stateful data services the model loves to invent ("serverless" ->
// lambda, "store data" -> dynamodb). These are granted ONLY when the document
// names them explicitly; otherwise they are dropped as hallucinations.
const INFER_REQUIRES_EXPLICIT = new Set([
  'ec2', 'lambda', 'ecs', 'eks', 'fargate', 'batch', 'lightsail', 'apprunner',
  'elasticbeanstalk', 'dynamodb', 'rds', 'elasticache', 'documentdb', 'neptune',
  'redshift', 'memorydb', 'timestream',
]);

// Short tokens that MUST match as whole words - substring matching would
// false-positive on common English (e.g. "weeks"->eks, "towards"->rds,
// "specs"->ecs, "chefs"->efs, "webserver"->ebs, "redistribute"->redis).
// Everything else matches by substring, which deliberately ALSO catches
// plurals ("Lambdas" -> lambda) and concatenated AWS managed-policy names
// ("AmazonAPIGatewayAdministrator" -> apigateway, "AmazonSNSFullAccess" ->
// sns, "IAMFullAccess" -> iam) - the forms that broke the fan-out lab.
const BOUNDARY_ONLY_KEYWORDS = new Set(['rds', 'eks', 'ecs', 'ecr', 'efs', 'ebs', 'redis']);

// Which services does the lab text name outright? Matching is tolerant on
// purpose: a MISSED explicit service means a broken lab, which is worse than a
// rare minor over-grant, so distinctive tokens use substring matching.
function detectExplicitServices(text) {
  const hay = String(text || '').toLowerCase();
  const found = new Set();
  for (const svc of Object.keys(SERVICE_KEYWORDS)) {
    for (const kw of SERVICE_KEYWORDS[svc]) {
      const hit = BOUNDARY_ONLY_KEYWORDS.has(kw)
        ? new RegExp('\\b' + kw + '\\b').test(hay)
        : hay.indexOf(kw) !== -1;
      if (hit) { found.add(svc); break; }
    }
  }
  return found;
}

// Lowercase + collapse whitespace, for grounding comparisons.
function normalizeText(s) {
  return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Pull IAM service prefixes straight out of action strings in the document
// ("iam:PassRole" -> iam, "s3:GetObject" -> s3). Fully generic, no table -
// anything the doc spells out as an IAM action is unambiguously required.
function extractActionPrefixes(text) {
  const out = new Set();
  const re = /\b([a-z][a-z0-9-]{1,30}):[A-Za-z*]/g;
  const hay = String(text || '');
  let m;
  while ((m = re.exec(hay)) !== null) out.add(m[1].toLowerCase());
  return out;
}

// Does the document literally contain this service prefix as a token? Short /
// ambiguous prefixes use word boundaries (BOUNDARY_ONLY_KEYWORDS). This is the
// GENERIC compute/DB gate: a quote about "serverless functions" cannot smuggle
// in lambda unless the document actually names lambda.
function docContainsPrefix(text, prefix) {
  const hay = String(text || '').toLowerCase();
  const p = String(prefix || '').toLowerCase();
  if (!p) return false;
  if (BOUNDARY_ONLY_KEYWORDS.has(p) || p.length <= 3) {
    return new RegExp('\\b' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(hay);
  }
  return hay.indexOf(p) !== -1;
}

// GROUNDING (the production-grade, keyword-free anti-hallucination step).
// The model returns [{service, quote}]. Keep a service only if its cited quote
// actually appears in the document. A fabricated service ("store data" ->
// dynamodb) cannot cite a real quote, so it is dropped - for ANY service, with
// no per-service configuration. Items returned as bare strings, or objects
// without a quote (older prompt / non-compliant model), are kept and left to
// reconcileServices to gate. Returns a plain array of lowercase prefixes.
function groundServices(raw, docText) {
  const norm = normalizeText(docText);
  const kept = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (typeof item === 'string') { kept.push(item.toLowerCase().trim()); continue; }
    if (!item || typeof item !== 'object') continue;
    const svc = String(item.service || '').toLowerCase().trim();
    if (!svc) continue;
    const quote = normalizeText(item.quote);
    if (!quote || norm.indexOf(quote) !== -1) kept.push(svc);
    // else: quote not found in document -> ungrounded -> dropped
  }
  return kept;
}

// Reconcile the (already grounded) service list against the document.
// FLOOR: add services the document names outright - via keyword detection AND
//        generic IAM-action extraction ("iam:PassRole" -> iam).
// CEILING: a compute/DB service survives only if the document literally names
//        its prefix (generic docContainsPrefix, NOT a hand-maintained list) -
//        this is what stops "OpenFaaS serverless" from pulling in lambda while
//        still allowing "AWSLambda_FullAccess" through.
function reconcileServices(aiServices, docText) {
  const explicit = detectExplicitServices(docText);
  extractActionPrefixes(docText).forEach((p) => explicit.add(p));
  const out = new Set(aiServices);
  explicit.forEach((s) => out.add(s));
  for (const s of Array.from(out)) {
    if (INFER_REQUIRES_EXPLICIT.has(s) && !explicit.has(s) && !docContainsPrefix(docText, s)) {
      out.delete(s);
    }
  }
  return Array.from(out);
}

// Friendly / logical service names -> the real IAM prefix(es). Some AWS
// services do not have a "<name>:*" prefix: Cognito is cognito-idp +
// cognito-identity, Step Functions is states, etc. Without this a lab that
// needs Cognito would get the INVALID action "cognito:*" and grant nothing.
// Only prefixes present in the ISB SCP allowlist are listed here.
const SERVICE_ALIASES = {
  cognito: ['cognito-idp', 'cognito-identity'],
  stepfunctions: ['states'],
  'step-functions': ['states'],
  sfn: ['states'],
  apigatewayv2: ['apigateway'],
};

// Replace any logical/alias service name with its real IAM prefix(es).
function expandAliases(services) {
  const out = new Set();
  for (const s of services) {
    const real = SERVICE_ALIASES[s];
    if (real) real.forEach((x) => out.add(x));
    else out.add(s);
  }
  return Array.from(out);
}

// Permissions-only mode: clean a list of IAM service prefixes returned by
// Bedrock, reconcile it against the document text (see reconcileServices),
// resolve aliases to real IAM prefixes, expand dependencies, and union with
// BASELINE_SERVICES so the student always gets the console/logs minimum.
function filterAndExpandServices(services, docText) {
  const cleaned = (services || [])
    .map((s) => String(s || '').toLowerCase().trim())
    .filter((s) => /^[a-z0-9-]{2,32}$/.test(s))
    .filter((s) => !SERVICE_DENYLIST.has(s));
  const reconciled = reconcileServices(cleaned, docText || '');
  const aliased = expandAliases(reconciled);
  const withDeps = expandDependencies(aliased).filter((s) => !SERVICE_DENYLIST.has(s));
  return Array.from(new Set(withDeps.concat(BASELINE_SERVICES))).sort();
}

// Permissions-only mode: attach a policy built directly from a service-prefix
// list (no CFN template, no resource-type-to-service mapping).
// Tries the standalone AIPermissionsBlueprint roles first (AIPermsDeployerRole
// + LabPermsRole). On failure, falls back to the dual Blueprint roles
// (DualPermsDeployerRole + LabDualPermsRole). Returns which access role
// it actually wrote to, so the caller can record it for cleanup.
async function attachServicesPolicy(sandboxAccountId, labId, services, opts) {
  const policyDocument = buildLabPolicy(services, opts);
  const r = await assumeWithFallback(
    sandboxAccountId, PERMS_DEPLOYER_ROLE_NAME, DUAL_PERMS_DEPLOYER_ROLE_NAME);
  const iam = new IAMClient({ credentials: r.credentials });
  const accessRoleName = (r.usedRoleName === DUAL_PERMS_DEPLOYER_ROLE_NAME)
    ? DUAL_PERMS_ACCESS_ROLE_NAME : PERMS_ACCESS_ROLE_NAME;
  const policyName = 'lab-' + labId;
  const pruned = await prunePreviousLabPolicies(iam, accessRoleName, policyName);
  await iam.send(new PutRolePolicyCommand({
    RoleName: accessRoleName,
    PolicyName: policyName,
    PolicyDocument: policyDocument,
  }));
  return { services, policyDocument, accessRoleName, pruned };
}

// Permissions-only mode: ask Bedrock to read the lab document and return a
// JSON list of IAM service prefixes the student will need to build the lab
// manually. No CFN. No resource types.
async function generateServiceList(document, prompt, labId) {
  const command = new InvokeModelCommand({
    modelId: MODEL_ID,
    contentType: 'application/json',
    accept: 'application/json',
    body: JSON.stringify({
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: 1024,
      temperature: 0.1,
      system: PERMISSIONS_SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: 'LAB DOCUMENT:\n' + document +
                 (prompt ? '\n\nADDITIONAL NOTES: ' + prompt : '') +
                 '\n\nLab id: ' + labId + '. Return the JSON object now.',
      }],
    }),
  });
  const out = await bedrock.send(command);
  const body = JSON.parse(new TextDecoder().decode(out.body));
  const text = (body.content && body.content[0] && body.content[0].text) || '';
  const parsed = extractJSON(text);
  if (!parsed || !Array.isArray(parsed.services)) {
    throw new Error('AI did not return a usable services list');
  }
  return parsed;
}

// Remove per-lab inline policy. Called from DELETE /ai-lab/{id}.
// Best-effort: silently swallows errors (role/policy may already be gone
// if the sandbox was cleaned up by AWS Nuke at lease end).
// Tries the primary deployer role; if that fails, falls back to the dual
// blueprint's deployer role. Same try-fallback pattern as the create path.
async function detachLabPolicy(sandboxAccountId, labId, primaryDeployerRole, fallbackDeployerRole, accessRole) {
  try {
    const r = await assumeWithFallback(
      sandboxAccountId, primaryDeployerRole, fallbackDeployerRole);
    const iam = new IAMClient({ credentials: r.credentials });
    await iam.send(new DeleteRolePolicyCommand({
      RoleName: accessRole,
      PolicyName: 'lab-' + labId,
    }));
  } catch (err) {
    console.log('detachLabPolicy error (continuing):', err);
  }
}

async function generateTemplate(document, prompt, labId) {
  const command = new InvokeModelCommand({
    modelId: MODEL_ID,
    contentType: 'application/json',
    accept: 'application/json',
    body: JSON.stringify({
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: 4096,
      temperature: 0.2,
      system: SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: 'LAB DOCUMENT:\n' + document + '\n\nSTUDENT REQUEST: ' + prompt +
                 '\n\nLab id: ' + labId + '. Generate the JSON object now.',
      }],
    }),
  });
  const out = await bedrock.send(command);
  const body = JSON.parse(new TextDecoder().decode(out.body));
  const text = (body.content && body.content[0] && body.content[0].text) || '';
  const parsed = extractJSON(text);
  if (!parsed || typeof parsed.template !== 'string') {
    throw new Error('AI did not return a usable template');
  }
  return parsed;
}

async function saveLab(lab) {
  await ddb.send(new PutCommand({ TableName: TABLE_NAME, Item: lab }));
}

async function getLab(id) {
  const out = await ddb.send(new GetCommand({
    TableName: TABLE_NAME, Key: { id },
  }));
  return out.Item || null;
}

async function refreshStackStatus(lab) {
  if (!lab.stackName || !lab.sandboxAccountId) return lab;
  try {
    const cfn = await cfnForSandbox(lab.sandboxAccountId);
    const out = await cfn.send(new DescribeStacksCommand({
      StackName: lab.stackName,
    }));
    const stack = out.Stacks && out.Stacks[0];
    if (!stack) return lab;
    lab.stackStatus = stack.StackStatus;
    const s = stack.StackStatus || '';
    if (s.endsWith('_COMPLETE') && !s.startsWith('ROLLBACK') && !s.startsWith('DELETE')) {
      lab.status = 'deployed';
    } else if (s.indexOf('FAILED') !== -1 || s.startsWith('ROLLBACK')) {
      lab.status = 'failed';
      lab.errorMessage = stack.StackStatusReason || lab.errorMessage;
    }
    lab.outputs = stack.Outputs || [];
    await saveLab(lab);
  } catch (err) {
    console.log('refreshStackStatus error:', err);
  }
  return lab;
}

// ===================================================================
// LAB COMPLETION VERIFICATION ("cross-validation")
// ===================================================================
// Flow: when a lab is created we ask Bedrock to read the lab document and
// produce a list of objective, machine-checkable completion criteria. At
// verify time we assume into the student's sandbox (read-only) and run each
// check against their real AWS resources, returning pass/fail per check.

// Supported check types the engine knows how to execute. The system prompt
// below constrains Bedrock to ONLY emit these types so every generated check
// is runnable. Anything else is reported as "manual review".
const SUPPORTED_CHECK_TYPES = [
  's3_bucket_exists', 's3_object_exists', 'ec2_instance_running',
  'ec2_instance_exists', 'vpc_exists', 'lambda_function_exists',
  'dynamodb_table_exists', 'rds_instance_available', 'sns_topic_exists',
  'sqs_queue_exists', 'log_group_exists', 'cfn_stack_complete',
];

const CHECKS_SYSTEM_PROMPT =
  'You are an AWS lab grader. Read the lab document (a problem statement a ' +
  'student must complete by building AWS resources) and output ONLY a JSON ' +
  'object describing objective completion checks. Format:\n' +
  '{"checks":[{"id":"chk1","title":"short human label","type":"<one supported type>",' +
  '"params":{...},"hint":"what the student should do to pass"}]}\n\n' +
  'Use ONLY these check types and params:\n' +
  '- s3_bucket_exists {nameContains?, exactName?, minObjects?}\n' +
  '- s3_bucket_versioning_enabled {nameContains?, exactName?}\n' +
  '- s3_object_exists {bucketNameContains?, exactBucket?, keyContains?, minObjects?}\n' +
  '- ec2_instance_running {minCount?, instanceType?, nameContains?}\n' +
  '- ec2_instance_exists {minCount?, nameContains?}\n' +
  '- vpc_exists {minCount?, excludeDefault?}\n' +
  '- lambda_function_exists {nameContains?}\n' +
  '- dynamodb_table_exists {nameContains?, exactName?}\n' +
  '- rds_instance_available {minCount?, engine?}\n' +
  '- sns_topic_exists {nameContains?}\n' +
  '- sqs_queue_exists {nameContains?}\n' +
  '- log_group_exists {nameContains?}\n' +
  '- cfn_stack_complete {nameContains?}\n' +
  '- api_gateway_rest_api_exists {nameContains?, exactName?}\n' +
  '- api_gateway_deployment_exists {nameContains?, exactName?}\n' +
  '- iam_role_exists {nameContains?, exactName?, serviceAccess?}\n' +
  '- bedrock_agent_exists {nameContains?}\n' +
  '- sagemaker_endpoint_exists {nameContains?, status?}\n' +
  '- sagemaker_model_exists {nameContains?}\n' +
  '- sagemaker_training_job_completed {nameContains?}\n' +
  '- cloudwatch_alarm_exists {nameContains?}\n' +
  '- cloudwatch_dashboard_exists {nameContains?}\n' +
  '- resource_exists {service, resourceType?, nameContains?}  ' +
  '(GENERIC fallback — use this for ANY AWS resource not covered by a type ' +
  'above; e.g. {"service":"kinesis","resourceType":"stream"} or ' +
  '{"service":"secretsmanager"}. Prefer a specific type when one exists.)\n\n' +
  'CRITICAL naming rule: each student works in their OWN isolated AWS sandbox ' +
  'account, so you must NOT require resource names to contain any lab id or ' +
  'guess a name. Do NOT set nameContains/exactName just to match a lab id. ' +
  'Only set nameContains/exactName when the lab DOCUMENT itself gives a ' +
  'specific required name. Otherwise omit them and just check the resource ' +
  'EXISTS by type.\n' +
  'For "create an IAM role that can access/invoke <service>" (e.g. Bedrock), ' +
  'use iam_role_exists with {"serviceAccess":"<service-prefix>"} (e.g. ' +
  '"bedrock") and NO nameContains — it passes when any role grants that ' +
  'service, regardless of the role name.\n' +
  'Rules: derive checks ONLY from what the lab asks the student to build. ' +
  'Prefer 3-8 checks. Use ONLY the types listed above (never invent a type). ' +
  'Do NOT require objects in a bucket (minObjects or s3_object_exists) UNLESS ' +
  'the lab EXPLICITLY says to upload/store files. For "enable versioning" use ' +
  's3_bucket_versioning_enabled. Each check must test exactly ONE requirement. ' +
  'Return JSON only.';

// Ask Bedrock to derive completion checks from the lab document.
async function generateChecks(document, prompt, labId) {
  const command = new InvokeModelCommand({
    modelId: MODEL_ID,
    contentType: 'application/json',
    accept: 'application/json',
    body: JSON.stringify({
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: 1500,
      temperature: 0.1,
      system: CHECKS_SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: 'LAB DOCUMENT:\n' + document +
          (prompt ? '\n\nSTUDENT REQUEST: ' + prompt : '') +
          '\n\nLab id: ' + labId + '. Return the JSON checks object now.',
      }],
    }),
  });
  const out = await bedrock.send(command);
  const body = JSON.parse(new TextDecoder().decode(out.body));
  const text = (body.content && body.content[0] && body.content[0].text) || '';
  const parsed = extractJSON(text);
  if (!parsed || !Array.isArray(parsed.checks)) {
    throw new Error('AI did not return a usable checks list');
  }
  // Normalize + cap to 15 to bound execution time.
  return parsed.checks.slice(0, 15).map((c, i) => ({
    id: c.id || ('chk' + (i + 1)),
    title: String(c.title || c.description || ('Check ' + (i + 1))).slice(0, 200),
    type: String(c.type || 'unknown'),
    params: (c.params && typeof c.params === 'object') ? c.params : {},
    hint: c.hint ? String(c.hint).slice(0, 300) : undefined,
  }));
}

function ci(haystack, needle) {
  if (!needle) return true; // empty matcher = wildcard
  return String(haystack || '').toLowerCase().indexOf(String(needle).toLowerCase()) !== -1;
}

function makeClients(creds) {
  const cfg = { credentials: creds };
  return {
    s3: new S3Client(cfg),
    ec2: new EC2Client(cfg),
    lambda: new LambdaClient(cfg),
    ddb: new DynamoDBClient(cfg),
    rds: new RDSClient(cfg),
    sns: new SNSClient(cfg),
    sqs: new SQSClient(cfg),
    logs: new CloudWatchLogsClient(cfg),
    cfn: new CloudFormationClient(cfg),
    apigw: new APIGatewayClient(cfg),
    iam: new IAMClient(cfg),
    bedrockagent: new BedrockAgentClient(cfg),
    sagemaker: new SageMakerClient(cfg),
    cw: new CloudWatchClient(cfg),
    tagging: new ResourceGroupsTaggingAPIClient(cfg),
  };
}

// name-token -> Resource Groups Tagging API service prefix (where they differ).
const TAG_SERVICE_MAP = {
  stepfunctions: 'states', sfn: 'states', statemachine: 'states',
  apigatewayv2: 'apigateway', cloudwatchlogs: 'logs',
};

// Build a "service" or "service:type" filter for the Tagging API from a check
// type name (e.g. "sagemaker_endpoint_exists" -> "sagemaker:endpoint") or from
// explicit {service, resourceType} params.
function inferTagFilter(typeName, params) {
  if (params && params.service) {
    return params.resourceType ? params.service + ':' + params.resourceType : params.service;
  }
  const t = String(typeName || '').toLowerCase()
    .replace(/_(exists|running|available|complete|completed|active|enabled|created|deployed|configured|present)$/, '');
  const parts = t.split('_').filter(Boolean);
  if (!parts.length) return null;
  let service = TAG_SERVICE_MAP[parts[0]] || parts[0];
  const resourceType = parts.length > 1 ? parts.slice(1).join('') : undefined;
  return resourceType ? service + ':' + resourceType : service;
}

// Generic existence check via the Resource Groups Tagging API. Covers most
// taggable AWS resources by service[:type], so an unknown check type still
// gets a real pass/fail instead of "manual".
async function genericResourceCheck(clients, check) {
  const p = check.params || {};
  const filter = inferTagFilter(check.type, p);
  if (!filter) return { passed: false, detail: 'Could not determine what to verify for "' + check.type + '"' };
  const service = filter.split(':')[0];
  const tries = filter.indexOf(':') !== -1 ? [filter, service] : [filter];
  try {
    for (const f of tries) {
      const out = await clients.tagging.send(new GetResourcesCommand({ ResourceTypeFilters: [f], ResourcesPerPage: 50 }));
      let list = out.ResourceTagMappingList || [];
      if (p.nameContains) list = list.filter((r) => ci(r.ResourceARN, p.nameContains));
      if (list.length > 0) return { passed: true, detail: list.length + ' ' + f + ' resource(s) found' };
    }
    return { passed: false, detail: 'No "' + filter + '" resource found in the sandbox' };
  } catch (e) {
    return { passed: false, detail: 'Could not verify "' + filter + '": ' + (e.message || e) };
  }
}

// Map the many check-type names the AI invents to the canonical types the
// engine implements, so equivalent checks don't fall through to "manual".
function normalizeCheckType(t) {
  const aliases = {
    api_gateway_exists: 'api_gateway_rest_api_exists',
    apigateway_rest_api_exists: 'api_gateway_rest_api_exists',
    rest_api_exists: 'api_gateway_rest_api_exists',
    api_gateway_integration_exists: 'api_gateway_rest_api_exists',
    api_gateway_stage_exists: 'api_gateway_deployment_exists',
    bedrock_bot_exists: 'bedrock_agent_exists',
    bedrock_chatbot_exists: 'bedrock_agent_exists',
    iam_role_with_service_access: 'iam_role_exists',
    sagemaker_endpoint: 'sagemaker_endpoint_exists',
    sagemaker_realtime_endpoint_exists: 'sagemaker_endpoint_exists',
    sagemaker_model: 'sagemaker_model_exists',
    sagemaker_training_job_exists: 'sagemaker_training_job_completed',
    cloudwatch_alarm: 'cloudwatch_alarm_exists',
    alarm_exists: 'cloudwatch_alarm_exists',
    cloudwatch_dashboard: 'cloudwatch_dashboard_exists',
    dashboard_exists: 'cloudwatch_dashboard_exists',
  };
  return aliases[t] || t;
}

// Does an IAM role grant a given service (via inline or attached policies)?
async function roleGrantsService(iam, roleName, service) {
  const svc = String(service).toLowerCase().replace(/:.*$/, '');
  const grants = (doc) => {
    try {
      const parsed = typeof doc === 'string' ? JSON.parse(decodeURIComponent(doc)) : doc;
      const stmts = Array.isArray(parsed.Statement) ? parsed.Statement : [parsed.Statement];
      for (const st of stmts) {
        if (!st || st.Effect !== 'Allow') continue;
        const actions = Array.isArray(st.Action) ? st.Action : [st.Action];
        if (actions.some((a) => a === '*' || String(a).toLowerCase().startsWith(svc + ':'))) return true;
      }
    } catch (e) { /* ignore malformed */ }
    return false;
  };
  try {
    const inline = await iam.send(new ListRolePoliciesCommand({ RoleName: roleName }));
    for (const pn of (inline.PolicyNames || [])) {
      const gp = await iam.send(new GetRolePolicyCommand({ RoleName: roleName, PolicyName: pn }));
      if (grants(gp.PolicyDocument)) return true;
    }
    const attached = await iam.send(new ListAttachedRolePoliciesCommand({ RoleName: roleName }));
    for (const ap of (attached.AttachedPolicies || [])) {
      if (ci(ap.PolicyName, svc)) return true; // e.g. "AmazonBedrockFullAccess"
      try {
        const pol = await iam.send(new GetPolicyCommand({ PolicyArn: ap.PolicyArn }));
        const ver = pol.Policy && pol.Policy.DefaultVersionId;
        if (ver) {
          const pv = await iam.send(new GetPolicyVersionCommand({ PolicyArn: ap.PolicyArn, VersionId: ver }));
          if (grants(pv.PolicyVersion && pv.PolicyVersion.Document)) return true;
        }
      } catch (e) { /* skip */ }
    }
  } catch (e) { /* role gone / no access */ }
  return false;
}

// Execute a single check. Returns { passed, detail, manual? }.
async function runOneCheck(clients, check) {
  const p = check.params || {};
  switch (normalizeCheckType(check.type)) {
    case 'api_gateway_rest_api_exists': {
      const out = await clients.apigw.send(new GetRestApisCommand({ limit: 500 }));
      let apis = out.items || [];
      if (p.exactName) apis = apis.filter((a) => a.name === p.exactName);
      else if (p.nameContains) apis = apis.filter((a) => ci(a.name, p.nameContains));
      return { passed: apis.length > 0, detail: apis.length + ' matching API Gateway REST API(s)' };
    }
    case 'api_gateway_deployment_exists': {
      const out = await clients.apigw.send(new GetRestApisCommand({ limit: 500 }));
      let apis = out.items || [];
      if (p.exactName) apis = apis.filter((a) => a.name === p.exactName);
      else if (p.nameContains) apis = apis.filter((a) => ci(a.name, p.nameContains));
      for (const api of apis) {
        try {
          const st = await clients.apigw.send(new GetStagesCommand({ restApiId: api.id }));
          if ((st.item || []).length > 0) return { passed: true, detail: 'API ' + api.name + ' has a deployed stage' };
        } catch (e) { /* next api */ }
      }
      return { passed: false, detail: apis.length ? 'API exists but has no deployed stage' : 'No matching API Gateway REST API' };
    }
    case 'iam_role_exists': {
      const out = await clients.iam.send(new ListRolesCommand({ MaxItems: 500 }));
      const allRoles = (out.Roles || []).map((r) => r.RoleName);
      let candidates = allRoles;
      if (p.exactName) candidates = allRoles.filter((n) => n === p.exactName);
      else if (p.nameContains) candidates = allRoles.filter((n) => ci(n, p.nameContains));
      if (p.serviceAccess) {
        const pool = candidates.length ? candidates : allRoles;
        for (const role of pool) {
          if (await roleGrantsService(clients.iam, role, p.serviceAccess)) {
            return { passed: true, detail: 'Role ' + role + ' grants ' + p.serviceAccess + ' access' };
          }
        }
        return { passed: false, detail: 'No IAM role found granting ' + p.serviceAccess + ' access' };
      }
      return { passed: candidates.length > 0, detail: candidates.length + ' matching IAM role(s)' };
    }
    case 'bedrock_agent_exists': {
      try {
        const out = await clients.bedrockagent.send(new ListAgentsCommand({ maxResults: 100 }));
        let agents = out.agentSummaries || [];
        if (p.nameContains) agents = agents.filter((a) => ci(a.agentName, p.nameContains));
        return { passed: agents.length > 0, detail: agents.length + ' Bedrock agent(s)' };
      } catch (e) {
        return { passed: false, detail: 'Could not list Bedrock agents: ' + (e.message || e) };
      }
    }
    case 's3_bucket_exists': {
      const out = await clients.s3.send(new ListBucketsCommand({}));
      let names = (out.Buckets || []).map((b) => b.Name);
      if (p.exactName) names = names.filter((n) => n === p.exactName);
      else if (p.nameContains) names = names.filter((n) => ci(n, p.nameContains));
      if (names.length === 0) return { passed: false, detail: 'No matching S3 bucket found' };
      if (p.minObjects) {
        try {
          const objs = await clients.s3.send(new ListObjectsV2Command({ Bucket: names[0], MaxKeys: 1000 }));
          const count = objs.KeyCount || 0;
          return { passed: count >= p.minObjects, detail: 'Bucket ' + names[0] + ' has ' + count + ' object(s)' };
        } catch (e) { return { passed: false, detail: 'Bucket ' + names[0] + ' found but could not list objects: ' + (e.message || e) }; }
      }
      return { passed: true, detail: 'Found bucket ' + names[0] };
    }
    case 's3_bucket_versioning_enabled': {
      const out = await clients.s3.send(new ListBucketsCommand({}));
      let names = (out.Buckets || []).map((b) => b.Name);
      if (p.exactName) names = names.filter((n) => n === p.exactName);
      else if (p.nameContains) names = names.filter((n) => ci(n, p.nameContains));
      if (names.length === 0) return { passed: false, detail: 'No matching S3 bucket found' };
      for (const bucket of names) {
        try {
          const v = await clients.s3.send(new GetBucketVersioningCommand({ Bucket: bucket }));
          if (v.Status === 'Enabled') return { passed: true, detail: 'Bucket ' + bucket + ' has versioning enabled' };
        } catch (e) { /* try next matching bucket */ }
      }
      return { passed: false, detail: 'Matching bucket found, but versioning is not enabled on it' };
    }
    case 's3_object_exists': {
      const out = await clients.s3.send(new ListBucketsCommand({}));
      let names = (out.Buckets || []).map((b) => b.Name);
      if (p.exactBucket) names = names.filter((n) => n === p.exactBucket);
      else if (p.bucketNameContains) names = names.filter((n) => ci(n, p.bucketNameContains));
      const need = p.minObjects || 1;
      for (const bucket of names) {
        try {
          const objs = await clients.s3.send(new ListObjectsV2Command({ Bucket: bucket, MaxKeys: 1000 }));
          let keys = (objs.Contents || []).map((o) => o.Key);
          if (p.keyContains) keys = keys.filter((k) => ci(k, p.keyContains));
          if (keys.length >= need) return { passed: true, detail: bucket + ' has ' + keys.length + ' matching object(s)' };
        } catch (e) { /* skip buckets we can't read (region) */ }
      }
      return { passed: false, detail: 'No matching object found in candidate bucket(s)' };
    }
    case 'ec2_instance_running':
    case 'ec2_instance_exists': {
      const out = await clients.ec2.send(new DescribeInstancesCommand({ MaxResults: 1000 }));
      let instances = [];
      for (const r of (out.Reservations || [])) for (const inst of (r.Instances || [])) instances.push(inst);
      const wantRunning = check.type === 'ec2_instance_running';
      instances = instances.filter((inst) => {
        const state = inst.State && inst.State.Name;
        if (wantRunning) { if (state !== 'running') return false; }
        else if (state === 'terminated') return false;
        if (p.instanceType && inst.InstanceType !== p.instanceType) return false;
        if (p.nameContains) {
          const nameTag = (inst.Tags || []).find((t) => t.Key === 'Name');
          if (!ci(nameTag && nameTag.Value, p.nameContains)) return false;
        }
        return true;
      });
      const min = p.minCount || 1;
      return { passed: instances.length >= min, detail: instances.length + ' matching instance(s) (need ' + min + ')' };
    }
    case 'vpc_exists': {
      const out = await clients.ec2.send(new DescribeVpcsCommand({}));
      let vpcs = out.Vpcs || [];
      if (p.excludeDefault) vpcs = vpcs.filter((v) => !v.IsDefault);
      const min = p.minCount || 1;
      return { passed: vpcs.length >= min, detail: vpcs.length + ' VPC(s) (need ' + min + ')' };
    }
    case 'lambda_function_exists': {
      const out = await clients.lambda.send(new ListFunctionsCommand({ MaxItems: 50 }));
      let fns = (out.Functions || []).map((f) => f.FunctionName);
      if (p.nameContains) fns = fns.filter((n) => ci(n, p.nameContains));
      return { passed: fns.length > 0, detail: fns.length + ' matching Lambda function(s)' };
    }
    case 'dynamodb_table_exists': {
      const out = await clients.ddb.send(new ListTablesCommand({ Limit: 100 }));
      let tables = out.TableNames || [];
      if (p.exactName) tables = tables.filter((n) => n === p.exactName);
      else if (p.nameContains) tables = tables.filter((n) => ci(n, p.nameContains));
      return { passed: tables.length > 0, detail: tables.length + ' matching DynamoDB table(s)' };
    }
    case 'rds_instance_available': {
      const out = await clients.rds.send(new DescribeDBInstancesCommand({}));
      let dbs = out.DBInstances || [];
      dbs = dbs.filter((d) => d.DBInstanceStatus === 'available');
      if (p.engine) dbs = dbs.filter((d) => ci(d.Engine, p.engine));
      const min = p.minCount || 1;
      return { passed: dbs.length >= min, detail: dbs.length + ' available RDS instance(s) (need ' + min + ')' };
    }
    case 'sns_topic_exists': {
      const out = await clients.sns.send(new ListTopicsCommand({}));
      let arns = (out.Topics || []).map((t) => t.TopicArn);
      if (p.nameContains) arns = arns.filter((a) => ci(a, p.nameContains));
      return { passed: arns.length > 0, detail: arns.length + ' matching SNS topic(s)' };
    }
    case 'sqs_queue_exists': {
      const out = await clients.sqs.send(new ListQueuesCommand({}));
      let urls = out.QueueUrls || [];
      if (p.nameContains) urls = urls.filter((u) => ci(u, p.nameContains));
      return { passed: urls.length > 0, detail: urls.length + ' matching SQS queue(s)' };
    }
    case 'log_group_exists': {
      const out = await clients.logs.send(new DescribeLogGroupsCommand({ limit: 50 }));
      let groups = (out.logGroups || []).map((g) => g.logGroupName);
      if (p.nameContains) groups = groups.filter((n) => ci(n, p.nameContains));
      return { passed: groups.length > 0, detail: groups.length + ' matching log group(s)' };
    }
    case 'cfn_stack_complete': {
      const out = await clients.cfn.send(new ListStacksCommand({
        StackStatusFilter: ['CREATE_COMPLETE', 'UPDATE_COMPLETE', 'UPDATE_ROLLBACK_COMPLETE'],
      }));
      let stacks = (out.StackSummaries || []).map((s) => s.StackName);
      if (p.nameContains) stacks = stacks.filter((n) => ci(n, p.nameContains));
      return { passed: stacks.length > 0, detail: stacks.length + ' completed stack(s)' };
    }
    case 'sagemaker_endpoint_exists': {
      const out = await clients.sagemaker.send(new ListEndpointsCommand({ MaxResults: 100 }));
      let eps = out.Endpoints || [];
      if (p.nameContains) eps = eps.filter((e) => ci(e.EndpointName, p.nameContains));
      if (p.status) eps = eps.filter((e) => e.EndpointStatus === p.status);
      return { passed: eps.length > 0, detail: eps.length + ' SageMaker endpoint(s)' };
    }
    case 'sagemaker_model_exists': {
      const out = await clients.sagemaker.send(new ListModelsCommand({ MaxResults: 100 }));
      let models = out.Models || [];
      if (p.nameContains) models = models.filter((m) => ci(m.ModelName, p.nameContains));
      return { passed: models.length > 0, detail: models.length + ' SageMaker model(s)' };
    }
    case 'sagemaker_training_job_completed': {
      const out = await clients.sagemaker.send(new ListTrainingJobsCommand({ MaxResults: 100, StatusEquals: 'Completed' }));
      let jobs = out.TrainingJobSummaries || [];
      if (p.nameContains) jobs = jobs.filter((j) => ci(j.TrainingJobName, p.nameContains));
      return { passed: jobs.length > 0, detail: jobs.length + ' completed training job(s)' };
    }
    case 'cloudwatch_alarm_exists': {
      const out = await clients.cw.send(new DescribeAlarmsCommand({ MaxRecords: 100 }));
      let alarms = [...(out.MetricAlarms || []), ...(out.CompositeAlarms || [])];
      if (p.nameContains) alarms = alarms.filter((a) => ci(a.AlarmName, p.nameContains));
      return { passed: alarms.length > 0, detail: alarms.length + ' CloudWatch alarm(s)' };
    }
    case 'cloudwatch_dashboard_exists': {
      const out = await clients.cw.send(new ListDashboardsCommand({}));
      let d = out.DashboardEntries || [];
      if (p.nameContains) d = d.filter((x) => ci(x.DashboardName, p.nameContains));
      return { passed: d.length > 0, detail: d.length + ' CloudWatch dashboard(s)' };
    }
    case 'resource_exists':
      return await genericResourceCheck(clients, check);
    default:
      // Unknown type → best-effort via the Resource Groups Tagging API so it
      // still returns a real pass/fail instead of "[MANUAL]".
      return await genericResourceCheck(clients, check);
  }
}

// Verify a lab: ensure checks exist (generate from the doc if missing),
// assume read-only into the sandbox, run every check, persist + return.
async function verifyLab(lab) {
  let checks = lab.checks;
  if (!checks || !checks.length) {
    try {
      checks = await generateChecks(lab.documentExcerpt || '', lab.prompt || '', lab.id);
      lab.checks = checks;
      await saveLab(lab);
    } catch (err) {
      return { lab, verification: { error: 'Could not generate completion checks: ' + (err.message || String(err)), results: [], passed: 0, total: 0, percent: 0 } };
    }
  }

  const isPerms = lab.mode === 'permissions-only';
  const primary = isPerms ? PERMS_DEPLOYER_ROLE_NAME : DEPLOYER_ROLE_NAME;
  const fallback = isPerms ? DUAL_PERMS_DEPLOYER_ROLE_NAME : DUAL_DEPLOYER_ROLE_NAME;
  let creds;
  try {
    const r = await assumeWithFallback(lab.sandboxAccountId, primary, fallback);
    creds = r.credentials;
  } catch (err) {
    return { lab, verification: { error: 'Could not access the sandbox account to verify. The deployer role may lack read permissions (update the Blueprint) or the lease may have ended. Original error: ' + (err.message || String(err)), results: [], passed: 0, total: checks.length, percent: 0 } };
  }

  const clients = makeClients(creds);
  const results = [];
  for (const chk of checks) {
    let res;
    try { res = await runOneCheck(clients, chk); }
    catch (err) { res = { passed: false, detail: 'Check error: ' + (err.message || String(err)) }; }
    results.push({
      id: chk.id, title: chk.title, type: chk.type, hint: chk.hint,
      passed: !!res.passed, detail: res.detail || '', manual: !!res.manual,
    });
  }
  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  const percent = total ? Math.round((passed / total) * 100) : 0;
  const verification = { passed, total, percent, results, verifiedAt: new Date().toISOString() };
  lab.verification = verification;
  lab.lastVerifiedAt = verification.verifiedAt;
  await saveLab(lab);
  return { lab, verification };
}

exports.handler = async (event) => {
  const method = event.httpMethod;
  const path = event.path;
  const pathParams = event.pathParameters || {};
  const queryParams = event.queryStringParameters || {};

  try {
    // POST /ai-lab/generate
    if (method === 'POST' && path === '/ai-lab/generate') {
      const body = JSON.parse(event.body || '{}');
      const document = body.document;
      const prompt = body.prompt;
      const name = body.name;
      const sandboxAccountId = body.sandboxAccountId;

      if (!document || !prompt || !sandboxAccountId) {
        return response(400, {
          error: 'document, prompt, and sandboxAccountId are required',
        });
      }
      if (!/^\d{12}$/.test(sandboxAccountId)) {
        return response(400, {
          error: 'sandboxAccountId must be a 12-digit AWS account ID',
        });
      }
      if (typeof document !== 'string' || document.length > MAX_DOCUMENT_CHARS) {
        return response(400, {
          error: 'document must be a string under ' + MAX_DOCUMENT_CHARS + ' characters',
        });
      }

      const id = newId();
      const cacheKey = computeCacheKey(document, prompt);

      const cached = await findCachedTemplate(cacheKey);
      let result, wasCached = false;
      if (cached) {
        result = cached;
        wasCached = true;
      } else {
        result = await generateTemplate(document, prompt, id);
      }

      // Sanitize AI-generated YAML: strip patterns the AI consistently gets
      // wrong (KeyName: '', empty duplicate Parameters blocks, etc.).
      // Done BEFORE forbidden check so the cleaned template is what we
      // deploy and cache.
      result.template = sanitizeTemplate(result.template);

      // Detect default-VPC anti-patterns. ISB sandboxes have no default VPC.
      // Fail fast with a clear error if the AI tried to use defaults.
      var defaultVpcProblems = detectDefaultVpcUsage(result.template);
      if (defaultVpcProblems.length > 0) {
        return response(400, {
          error: 'Generated template would fail in ISB sandbox (no default VPC). Try a more specific prompt that asks for a VPC, subnet, IGW, route table, and security group.',
          problems: defaultVpcProblems,
          template: result.template,
        });
      }

      const forbidden = findForbiddenResources(result.template);
      if (forbidden.length > 0) {
        return response(400, {
          error: 'Generated template contains forbidden resource types',
          forbidden,
          template: result.template,
        });
      }

      let cfn;
      try {
        cfn = await cfnForSandbox(sandboxAccountId);
      } catch (err) {
        return response(403, {
          error: 'Failed to assume AILabDeployerRole in sandbox account. ' +
                 'Is the AI Lab Deployer Blueprint attached to this lease? ' +
                 'Original error: ' + (err.message || String(err)),
        });
      }

      try {
        await cfn.send(new ValidateTemplateCommand({
          TemplateBody: result.template,
        }));
      } catch (err) {
        return response(400, {
          error: 'CloudFormation validation failed: ' + (err.message || String(err)),
          template: result.template,
        });
      }

      let stack;
      try {
        stack = await cfn.send(new CreateStackCommand({
          StackName: id,
          TemplateBody: result.template,
          OnFailure: 'DELETE',
          Capabilities: ['CAPABILITY_IAM', 'CAPABILITY_NAMED_IAM'],
          Tags: [
            { Key: 'AILabId', Value: id },
            { Key: 'GeneratedBy', Value: 'AI' },
            { Key: 'SandboxAccount', Value: sandboxAccountId },
          ],
        }));
      } catch (err) {
        return response(500, {
          error: 'Deploy failed: ' + (err.message || String(err)),
          template: result.template,
        });
      }

      // OPTION B: union the AI's claimed resourceTypes with what we
      // actually find in the YAML, then attach a scoped IAM policy to
      // AILabAccessRole so the student can use exactly these services.
      // If this fails, we still keep the deployed stack — the student
      // can see it via the Lambda's status check, but won't have console
      // access. The error message says how to recover.
      const claimedTypes = result.resourceTypes || [];
      const yamlTypes = extractResourceTypesFromYaml(result.template);
      const allTypes = Array.from(new Set(claimedTypes.concat(yamlTypes)));
      let policyServices = [];
      let policyAttachError = null;
      let accessRoleName = ACCESS_ROLE_NAME;
      try {
        const r = await attachLabPolicy(sandboxAccountId, id, allTypes);
        policyServices = r.services;
        accessRoleName = r.accessRoleName;
      } catch (err) {
        policyAttachError = err.message || String(err);
        console.error('attachLabPolicy failed:', err);
      }

      const lab = {
        id,
        name: name || ('Lab ' + id.slice(-6)),
        prompt,
        documentExcerpt: document.slice(0, 500),
        template: result.template,
        explanation: result.explanation || '',
        resourceTypes: allTypes,
        status: 'deploying',
        stackName: id,
        stackId: stack.StackId,
        sandboxAccountId,
        createdAt: new Date().toISOString(),
        cacheKey,
        cacheExpiresAt: Math.floor(Date.now() / 1000) + CACHE_TTL_SECONDS,
        cached: wasCached,
        // Option B fields - tells the student what they can do
        grantedServices: policyServices,
        policyAttachError: policyAttachError,
        accessPolicyName: 'lab-' + id,
        // Which access role the policy was actually attached to. Lets DELETE
        // detach from the correct role (LabAIRole vs LabDualAIRole) without
        // re-detecting which Blueprint the sandbox has.
        accessRoleName: accessRoleName,
      };
      // Generate completion checks from the full lab document (best-effort —
      // a failure here must not block lab creation; verify can regenerate).
      try {
        lab.checks = await generateChecks(document, prompt, id);
      } catch (err) {
        lab.checksError = err.message || String(err);
        console.error('generateChecks failed (generate):', err);
      }
      await saveLab(lab);
      return response(200, { lab });
    }

    // POST /ai-lab/permissions
    // Policy-only mode. Used by the "AI Permissions Sandbox" lease template.
    // No CFN. Just asks Bedrock what services the lab needs, then attaches an
    // inline policy with those service prefixes to LabAIRole in the sandbox.
    // The student then builds the infrastructure manually in the console.
    if (method === 'POST' && path === '/ai-lab/permissions') {
      const body = JSON.parse(event.body || '{}');
      const document = body.document;
      const prompt = body.prompt || '';
      const name = body.name;
      const sandboxAccountId = body.sandboxAccountId;

      if (!document || !sandboxAccountId) {
        return response(400, {
          error: 'document and sandboxAccountId are required',
        });
      }
      if (!/^\d{12}$/.test(sandboxAccountId)) {
        return response(400, {
          error: 'sandboxAccountId must be a 12-digit AWS account ID',
        });
      }
      if (typeof document !== 'string' || document.length > MAX_DOCUMENT_CHARS) {
        return response(400, {
          error: 'document must be a string under ' + MAX_DOCUMENT_CHARS + ' characters',
        });
      }

      const id = newId();
      let result;
      try {
        result = await generateServiceList(document, prompt, id);
      } catch (err) {
        return response(500, {
          error: 'Failed to generate services list: ' + (err.message || String(err)),
        });
      }

      const docText = document + ' ' + (prompt || '');
      const grounded = groundServices(result.services || [], docText);
      const services = filterAndExpandServices(grounded, docText);
      const allowIamUsers = requiresIamUserManagement(docText);
      if (services.length === 0) {
        return response(400, {
          error: 'AI did not identify any usable AWS services for this lab.',
          rawServices: result.services || [],
        });
      }

      let attached;
      try {
        attached = await attachServicesPolicy(sandboxAccountId, id, services, { allowIamUsers });
      } catch (err) {
        return response(403, {
          error: 'Failed to attach IAM policy. Tried ' + PERMS_DEPLOYER_ROLE_NAME +
                 ' and ' + DUAL_PERMS_DEPLOYER_ROLE_NAME + '. Is either the AI ' +
                 'Permissions Blueprint or the AI Dual Blueprint attached to this lease? ' +
                 'Original error: ' + (err.message || String(err)),
        });
      }

      const lab = {
        id,
        name: name || ('Permissions Lab ' + id.slice(-6)),
        mode: 'permissions-only',
        prompt,
        documentExcerpt: document.slice(0, 500),
        explanation: result.explanation || '',
        grantedServices: attached.services,
        policyDocument: attached.policyDocument,
        accessPolicyName: 'lab-' + id,
        // Which role the policy was actually attached to (LabPermsRole vs
        // LabDualPermsRole). DELETE uses this to detach from the right one.
        accessRoleName: attached.accessRoleName,
        sandboxAccountId,
        status: 'granted',
        createdAt: new Date().toISOString(),
      };
      // Generate completion checks from the lab document (best-effort).
      // Most relevant for permissions-only labs, where the student builds
      // the infrastructure by hand and we verify what they created.
      try {
        lab.checks = await generateChecks(document, prompt, id);
      } catch (err) {
        lab.checksError = err.message || String(err);
        console.error('generateChecks failed (permissions):', err);
      }
      await saveLab(lab);
      return response(200, { lab });
    }

    // GET /ai-lab
    if (method === 'GET' && path === '/ai-lab') {
      const out = await ddb.send(new ScanCommand({ TableName: TABLE_NAME }));
      return response(200, { labs: out.Items || [] });
    }

    // GET /ai-lab/{id}
    if (method === 'GET' && pathParams.id) {
      let lab = await getLab(pathParams.id);
      if (!lab) return response(404, { error: 'AI lab not found' });
      // ?verify=true runs the completion checks against the sandbox account.
      if (queryParams.verify === 'true') {
        const v = await verifyLab(lab);
        return response(200, { lab: v.lab, verification: v.verification });
      }
      if (lab.status === 'deploying' || queryParams.refresh === 'true') {
        lab = await refreshStackStatus(lab);
      }
      return response(200, { lab });
    }

    // DELETE /ai-lab/{id}
    if (method === 'DELETE' && pathParams.id) {
      const lab = await getLab(pathParams.id);
      if (!lab) return response(404, { error: 'AI lab not found' });
      // Full-mode labs have a CFN stack to tear down. Permissions-only labs
      // do not — they just have the inline policy on LabPermsRole.
      if (lab.stackName && lab.sandboxAccountId) {
        try {
          const cfn = await cfnForSandbox(lab.sandboxAccountId);
          await cfn.send(new DeleteStackCommand({ StackName: lab.stackName }));
        } catch (err) {
          console.log('Stack delete error (continuing):', err);
        }
      }
      // Detach the inline policy. The role pair depends on the lab's mode:
      //   permissions-only → AIPermsDeployerRole + LabPermsRole
      //   full mode        → AILabDeployerRole + LabAIRole
      // Use the access role name recorded on the lab (set during create);
      // for legacy records without accessRoleName, fall back to mode default.
      if (lab.sandboxAccountId) {
        var isPerms = lab.mode === 'permissions-only';
        var primaryDeployer = isPerms ? PERMS_DEPLOYER_ROLE_NAME : DEPLOYER_ROLE_NAME;
        var fallbackDeployer = isPerms ? DUAL_PERMS_DEPLOYER_ROLE_NAME : DUAL_DEPLOYER_ROLE_NAME;
        var accessRole = lab.accessRoleName ||
          (isPerms ? PERMS_ACCESS_ROLE_NAME : ACCESS_ROLE_NAME);
        await detachLabPolicy(lab.sandboxAccountId, lab.id, primaryDeployer, fallbackDeployer, accessRole);
      }
      await ddb.send(new DeleteCommand({
        TableName: TABLE_NAME, Key: { id: lab.id },
      }));
      return response(200, { message: 'AI lab deleted' });
    }

    return response(404, { error: 'Not found: ' + method + ' ' + path });
  } catch (err) {
    console.error('AI Lab Builder error:', err);
    return response(500, { error: err.message || String(err) });
  }
};
