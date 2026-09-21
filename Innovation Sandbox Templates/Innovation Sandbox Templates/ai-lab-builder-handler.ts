/**
 * AI Lab Builder - readable TypeScript source (v2, cross-account).
 *
 * This is the unminified, full-feature reference for the Lambda handler that
 * is embedded as inline JavaScript inside InnovationSandbox-AILabBuilder.template.
 *
 * The template's inline JS is heavily minified (CloudFormation caps inline
 * Lambda code at 4096 chars) so it drops the list/delete endpoints. This
 * file is the source of truth if you want to extend the feature:
 *   - rebuild the .template's ZipFile block from this, OR
 *   - swap the .template's inline Code: ZipFile for an S3-hosted package
 *     ('aws lambda update-function-code --zip-file ...').
 *
 * Endpoints (full set):
 *   POST /ai-lab/generate    Generate CFN, validate, and deploy in one call.
 *                            Requires sandboxAccountId; assumes
 *                            AILabDeployerRole in that account and deploys
 *                            CFN there (NOT in the Hub account).
 *   GET  /ai-lab             List all labs in the DynamoDB table.
 *   GET  /ai-lab/{id}        Fetch one lab + refresh CFN stack status.
 *   DELETE /ai-lab/{id}      Delete the CFN stack and the DDB record.
 *
 * Required environment variables:
 *   MODEL      - Bedrock model id (e.g. anthropic.claude-3-haiku-20240307-v1:0)
 *   TABLE      - DynamoDB table name for tracking labs
 *   SYS        - System prompt for Bedrock (constructed in the template)
 *   FORBIDDEN  - Comma-separated list of "AWS::<service>::<resource>" substrings
 *                that are not allowed in generated templates.
 *
 * Required IAM (on the Lambda execution role):
 *   - bedrock:InvokeModel on the chosen foundation model
 *   - dynamodb:* on the TABLE
 *   - sts:AssumeRole on arn:aws:iam::* :role/AILabDeployerRole
 */

import { createHash } from 'crypto';
// Type-only import: @types/aws-lambda has no runtime module. Without `type`
// some TypeScript configs emit `require('aws-lambda')`, which crashes the
// Lambda cold start with "Cannot find module 'aws-lambda'".
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime';
import {
  CloudFormationClient,
  CreateStackCommand,
  DescribeStacksCommand,
  DeleteStackCommand,
  ValidateTemplateCommand,
  ListStacksCommand,
} from '@aws-sdk/client-cloudformation';
import { STSClient, AssumeRoleCommand } from '@aws-sdk/client-sts';
// Option B: per-lab inline policies attached to AILabAccessRole.
import {
  IAMClient,
  PutRolePolicyCommand,
  DeleteRolePolicyCommand,
} from '@aws-sdk/client-iam';
import { DynamoDBClient, ListTablesCommand } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  DeleteCommand,
  ScanCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
// --- Lab completion verification ("did the student finish the lab?") ---
// Read-only clients used to inspect the student's sandbox account against
// AI-generated completion checks. All bundled in the Lambda Node 20 runtime.
import { S3Client, ListBucketsCommand, ListObjectsV2Command, GetBucketVersioningCommand } from '@aws-sdk/client-s3';
import { EC2Client, DescribeInstancesCommand, DescribeVpcsCommand } from '@aws-sdk/client-ec2';
import { LambdaClient, ListFunctionsCommand } from '@aws-sdk/client-lambda';
import { RDSClient, DescribeDBInstancesCommand } from '@aws-sdk/client-rds';
import { SNSClient, ListTopicsCommand } from '@aws-sdk/client-sns';
import { SQSClient, ListQueuesCommand } from '@aws-sdk/client-sqs';
import { CloudWatchLogsClient, DescribeLogGroupsCommand } from '@aws-sdk/client-cloudwatch-logs';

const bedrock = new BedrockRuntimeClient({});
const sts = new STSClient({});
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const MODEL_ID = process.env.MODEL!;
const TABLE_NAME = process.env.TABLE!;
const CACHE_INDEX = process.env.CACHE_INDEX || 'CacheKeyIndex';
const CACHE_TTL_SECONDS =
  parseInt(process.env.CACHE_TTL_HOURS || '24', 10) * 3600;
const SYSTEM_PROMPT = process.env.SYS!;
// Permissions-only mode (the "AI Permissions Sandbox" lease template) uses a
// different system prompt that asks Bedrock for a JSON list of IAM service
// prefixes the lab needs — no CFN generation, no stack deployment.
const PERMISSIONS_SYSTEM_PROMPT = process.env.SYS_PERMISSIONS!;
const FORBIDDEN_RESOURCE_SUBSTRINGS = (process.env.FORBIDDEN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

// Hard cap on uploaded document text (chars). Bedrock Haiku can take more,
// but this stops students pasting a textbook.
const MAX_DOCUMENT_CHARS = 50_000;

// Full-mode roles (InnovationSandbox-AILabBlueprint.yaml):
//   - DEPLOYER_ROLE_NAME: cross-account role the Hub Lambda assumes to
//     deploy AI-generated CFN templates into the sandbox.
//   - ACCESS_ROLE_NAME: role the student switches into. Must start with
//     "Lab" so the ISB IDC permission sets allow sts:AssumeRole on it.
const DEPLOYER_ROLE_NAME = process.env.DEPLOYER_ROLE || 'AILabDeployerRole';
const ACCESS_ROLE_NAME = process.env.ACCESS_ROLE || 'LabAIRole';
// Permissions-only mode roles (InnovationSandbox-AIPermissionsBlueprint.yaml).
// Different roles so the two flows are fully isolated — a sandbox provisioned
// with one Blueprint can't be used with the other mode's endpoint.
const PERMS_DEPLOYER_ROLE_NAME = process.env.PERMS_DEPLOYER_ROLE || 'AIPermsDeployerRole';
const PERMS_ACCESS_ROLE_NAME = process.env.PERMS_ACCESS_ROLE || 'LabPermsRole';
// Fallback role names from the dual blueprint (AIDualBlueprint). Different
// names than the standalone Blueprints so the dual one can coexist without
// IAM role-name clashes. assumeWithFallback() tries the primary first, then
// these — so the Lambda transparently serves both single and dual sandboxes.
const DUAL_DEPLOYER_ROLE_NAME = process.env.DUAL_DEPLOYER_ROLE || 'DualLabDeployerRole';
const DUAL_ACCESS_ROLE_NAME = process.env.DUAL_ACCESS_ROLE || 'LabDualAIRole';
const DUAL_PERMS_DEPLOYER_ROLE_NAME = process.env.DUAL_PERMS_DEPLOYER_ROLE || 'DualPermsDeployerRole';
const DUAL_PERMS_ACCESS_ROLE_NAME = process.env.DUAL_PERMS_ACCESS_ROLE || 'LabDualPermsRole';

// Option B: map AWS::Service::Resource CFN type names to the IAM service
// prefix that gates them. Most service names match their IAM prefix when
// lowercased — these are the exceptions worth special-casing.
const SERVICE_NAME_OVERRIDES: Record<string, string> = {
  elasticloadbalancingv2: 'elasticloadbalancing',
  opensearchservice: 'es',
  elasticsearch: 'es',
  kinesisfirehose: 'firehose',
  serverless: 'lambda',
  docdb: 'rds',
  apigatewayv2: 'apigateway',
};

// Never grant these to a student, even as an inferred dependency.
// (iam and sts are handled specially in buildLabPolicy.)
const SERVICE_DENYLIST = new Set([
  'organizations',
  'account',
]);

// Service dependency graph: services many AWS services call internally
// (execution roles, networking, ECR, logging, ...). Auto-added so students
// don't hit AccessDenied on dependencies they never explicitly listed.
const SERVICE_DEPENDENCIES: Record<string, string[]> = {
  sagemaker: ['iam', 'ec2', 'ecr', 'logs', 'cloudwatch', 'sts', 's3', 'kms', 'application-autoscaling'],
  lambda: ['iam', 'logs', 'ec2'],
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

function expandDependencies(services: string[]): string[] {
  const out = new Set(services);
  for (const s of services) {
    const deps = SERVICE_DEPENDENCIES[s];
    if (deps) deps.forEach((d) => out.add(d));
  }
  return Array.from(out);
}

const IAM_READONLY_ACTIONS = [
  'iam:ListRoles', 'iam:GetRole', 'iam:ListRolePolicies', 'iam:GetRolePolicy',
  'iam:ListAttachedRolePolicies', 'iam:ListPolicies', 'iam:GetPolicy',
  'iam:GetPolicyVersion', 'iam:ListPolicyVersions', 'iam:ListInstanceProfiles',
  'iam:ListInstanceProfilesForRole', 'iam:GetInstanceProfile',
];
const IAM_EXECUTION_ACTIONS = [
  'iam:CreateRole', 'iam:DeleteRole', 'iam:PutRolePolicy', 'iam:DeleteRolePolicy',
  'iam:AttachRolePolicy', 'iam:DetachRolePolicy', 'iam:PassRole',
  'iam:UpdateAssumeRolePolicy', 'iam:CreateServiceLinkedRole', 'iam:DeleteServiceLinkedRole',
  'iam:CreateInstanceProfile', 'iam:DeleteInstanceProfile',
  'iam:AddRoleToInstanceProfile', 'iam:RemoveRoleFromInstanceProfile',
  'iam:CreatePolicy', 'iam:DeletePolicy', 'iam:CreatePolicyVersion', 'iam:DeletePolicyVersion',
  'iam:TagRole', 'iam:UntagRole',
];
const IAM_DANGEROUS_DENY = [
  'iam:CreateUser', 'iam:DeleteUser', 'iam:CreateAccessKey', 'iam:DeleteAccessKey',
  'iam:CreateLoginProfile', 'iam:UpdateLoginProfile', 'iam:PutUserPolicy',
  'iam:AttachUserPolicy', 'iam:UpdateAccountPasswordPolicy',
  'iam:CreateSAMLProvider', 'iam:CreateOpenIDConnectProvider',
];

// Baseline services every lab needs regardless of what the AI generated.
const BASELINE_SERVICES = [
  'cloudformation',
  'cloudwatch',
  'logs',
  'ssm',
  'ssmmessages',
  'ec2messages',
];

interface AILab {
  id: string;
  name: string;
  // 'full' (default) deploys an AI-generated CFN stack into the sandbox.
  // 'permissions-only' just attaches an IAM policy to LabAIRole — student
  // builds the infrastructure manually.
  mode?: 'full' | 'permissions-only';
  prompt: string;
  documentExcerpt: string;
  template?: string;
  explanation: string;
  resourceTypes?: string[];
  status: 'deploying' | 'deployed' | 'failed' | 'granted';
  stackName?: string;
  stackId?: string;
  stackStatus?: string;
  errorMessage?: string;
  outputs?: Array<{ OutputKey?: string; OutputValue?: string }>;
  sandboxAccountId: string;
  createdAt: string;
  // Cache fields - populated on full-mode records. The GSI lets us look up
  // recent generations by hash(document + prompt) without scanning.
  // cacheExpiresAt is the DynamoDB TTL attribute (epoch seconds).
  cacheKey?: string;
  cacheExpiresAt?: number;
  cached?: boolean; // true on responses where we reused a cached template
  // Option B: per-lab IAM policy fields
  grantedServices?: string[];
  policyAttachError?: string | null;
  policyDocument?: string;
  accessPolicyName?: string;
  // Which access role the policy was actually attached to (LabAIRole vs
  // LabDualAIRole, or LabPermsRole vs LabDualPermsRole). Lets DELETE
  // detach from the exact same role without re-detecting Blueprint type.
  accessRoleName?: string;
  // Lab completion verification ("did the student finish the lab?").
  // checks are AI-generated from the lab document at creation; verification
  // is the result of the most recent /ai-lab/{id}?verify=true run.
  checks?: LabCheck[];
  checksError?: string;
  verification?: VerificationResult;
  lastVerifiedAt?: string;
}

interface LabCheck {
  id: string;
  title: string;
  type: string;
  params: Record<string, unknown>;
  hint?: string;
}

interface CheckResult {
  id: string;
  title: string;
  type: string;
  hint?: string;
  passed: boolean;
  detail: string;
  manual: boolean;
}

interface VerificationResult {
  passed: number;
  total: number;
  percent: number;
  results: CheckResult[];
  verifiedAt: string;
  error?: string;
}

function response(
  statusCode: number,
  body: unknown,
): APIGatewayProxyResult {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
    body: JSON.stringify(body),
  };
}

function newId(): string {
  return `ailab-${Math.random().toString(36).slice(2, 12)}`;
}

// Bedrock sometimes wraps JSON in ``` fences or adds prose around it.
// Strip fences, then try direct parse, then fall back to balanced-brace
// extraction.
function extractJSON(text: string): unknown {
  const cleaned = text.replace(/```\w*\s*/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    /* fall through */
  }
  const start = cleaned.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < cleaned.length; i++) {
    const c = cleaned[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (c === '\\') {
      escape = true;
      continue;
    }
    if (c === '"') inString = !inString;
    if (inString) continue;
    if (c === '{') depth++;
    if (c === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(cleaned.substring(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function findForbiddenResources(yaml: string): string[] {
  return FORBIDDEN_RESOURCE_SUBSTRINGS.filter((sub) =>
    yaml.includes(`AWS::${sub}`),
  );
}

// Strip patterns the AI consistently gets wrong despite the system prompt.
// LLMs are unreliable about negative instructions, so we sanitize the output
// before validation/deploy.
function sanitizeTemplate(yaml: string): string {
  let t = yaml;
  // 1. Remove KeyName: '' / KeyName: "" lines. EC2 rejects empty string.
  t = t.replace(/^[ \t]*KeyName:\s*(?:''|"")\s*(?:#.*)?$\r?\n?/gm, '');
  // 2. Collapse empty placeholder "Parameters: {}" / "Outputs: {}" blocks
  //    when there's a real one elsewhere in the same template.
  t = t.replace(/^Parameters:\s*\{\s*\}\s*\r?\n/gm, '');
  t = t.replace(/^Outputs:\s*\{\s*\}\s*\r?\n/gm, '');
  // 3. Unified regex for all the broken SSM AMI reference variants the AI
  //    keeps inventing. Matches Parameter:/path, Parameter::Value[/path],
  //    Parameter::/path, etc. Converts to '{{resolve:ssm:/path}}'.
  t = t.replace(
    /!Ref\s+['"]AWS::SSM::Parameter(?:::Value)?:?\[?(\/[^'"\]]+)\]?['"]/g,
    "'{{resolve:ssm:$1}}'"
  );
  // 4. Type-only variant (no path) — fallback to AL2023.
  t = t.replace(
    /!Ref\s+['"]AWS::SSM::Parameter::Value<AWS::EC2::Image::Id>['"]/g,
    "'{{resolve:ssm:/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64}}'"
  );
  // 5. Fix Tags placed at resource level instead of inside Properties.
  //    AI sometimes forgets Properties: for simple resources. Inject it.
  t = t.replace(
    /^( {4})Type:(\s+AWS::[^\n]+)\n( {4})Tags:/gm,
    '$1Type:$2\n$1Properties:\n$1  Tags:'
  );
  // 6. Replace hardcoded AvailabilityZone with !Select [0, !GetAZs ''].
  //    AI sometimes picks an AZ from the wrong region. Dynamic lookup
  //    always returns the first AZ of whatever region is deploying.
  t = t.replace(
    /^( *)AvailabilityZone:\s*['"]?([a-z]{2}-[a-z]+-\d+[a-z])['"]?\s*(?:#[^\n]*)?$/gm,
    "$1AvailabilityZone: !Select [0, !GetAZs '']"
  );
  return t;
}

// Detect templates that try to use default-VPC patterns. ISB sandboxes
// often have no default VPC, AND we want every lab to create its own
// networking so AWS Nuke can cleanly tear it all down without touching
// account-level defaults.
function detectDefaultVpcUsage(yaml: string): string[] {
  const problems: string[] = [];
  const hasEc2Instance = /Type:\s*AWS::EC2::Instance\b/.test(yaml);
  const hasVpc = /Type:\s*AWS::EC2::VPC\b/.test(yaml);
  const usesGroupNameStyle = /^\s*SecurityGroups:\s*\n\s*-\s*['"]?[A-Za-z0-9_-]+['"]?\s*$/m.test(yaml);
  if (hasEc2Instance && !hasVpc) {
    problems.push('Template has EC2::Instance but no EC2::VPC - will fail in sandboxes without default VPC. Lab must create its own VPC, subnet, IGW, and route table.');
  }
  if (usesGroupNameStyle) {
    problems.push('Template uses SecurityGroups (with GroupName) which only works with default VPC. Use SecurityGroupIds (with !Ref) or NetworkInterfaces[].GroupSet instead.');
  }
  return problems;
}

// Cache key = sha256(document + prompt). Account id is intentionally NOT in
// the key — same document + prompt should hit the cache regardless of which
// student is asking.
function computeCacheKey(document: string, prompt: string): string {
  return createHash('sha256')
    .update(document)
    .update(' ')
    .update(prompt)
    .digest('hex');
}

// Returns the most-recent non-expired cached lab for this cacheKey, or null.
// The GSI projects everything, so we can read the cached template directly.
async function findCachedTemplate(
  cacheKey: string,
): Promise<AIResult | null> {
  if (CACHE_TTL_SECONDS <= 0) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  const out = await ddb.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      IndexName: CACHE_INDEX,
      KeyConditionExpression: 'cacheKey = :k',
      // DynamoDB TTL is best-effort (delete within ~48h of expiry), so also
      // filter on cacheExpiresAt in case TTL hasn't swept yet.
      FilterExpression: 'cacheExpiresAt > :n',
      ExpressionAttributeValues: { ':k': cacheKey, ':n': nowSec },
      // The GSI isn't time-ordered, so just take any matching hit -
      // they all came from the same input, so they all have the same
      // template text.
      Limit: 1,
    }),
  );
  const hit = (out.Items || [])[0] as AILab | undefined;
  if (!hit) return null;
  return {
    template: hit.template,
    explanation: hit.explanation,
    resourceTypes: hit.resourceTypes,
  };
}

// Reusable assume-role helper. Returns just credentials so callers can
// build whichever AWS client they need (CFN, IAM, etc.) without reassuming.
// roleName defaults to the full-mode deployer role; pass PERMS_DEPLOYER_ROLE_NAME
// for the permissions-only flow which uses a different per-sandbox role.
async function assumeIntoSandbox(
  sandboxAccountId: string,
  roleName: string = DEPLOYER_ROLE_NAME,
) {
  const roleArn = `arn:aws:iam::${sandboxAccountId}:role/${roleName}`;
  const assumed = await sts.send(
    new AssumeRoleCommand({
      RoleArn: roleArn,
      RoleSessionName: 'AILabBuilder',
      ExternalId: sandboxAccountId,
      DurationSeconds: 3600,
    }),
  );
  const creds = assumed.Credentials;
  if (!creds) throw new Error('AssumeRole returned no credentials');
  return {
    accessKeyId: creds.AccessKeyId!,
    secretAccessKey: creds.SecretAccessKey!,
    sessionToken: creds.SessionToken,
  };
}

// Try the primary role name first; on failure, try the fallback (dual
// blueprint) role name. Returns { credentials, usedRoleName } so callers
// can remember which name worked and reuse it for related IAM calls.
async function assumeWithFallback(
  sandboxAccountId: string,
  primaryRoleName: string,
  fallbackRoleName: string,
): Promise<{ credentials: Awaited<ReturnType<typeof assumeIntoSandbox>>; usedRoleName: string }> {
  try {
    const credentials = await assumeIntoSandbox(sandboxAccountId, primaryRoleName);
    return { credentials, usedRoleName: primaryRoleName };
  } catch (primaryErr) {
    if (!fallbackRoleName || fallbackRoleName === primaryRoleName) throw primaryErr;
    console.log(`Primary role ${primaryRoleName} failed, trying fallback ${fallbackRoleName}`);
    try {
      const credentials = await assumeIntoSandbox(sandboxAccountId, fallbackRoleName);
      return { credentials, usedRoleName: fallbackRoleName };
    } catch (fallbackErr) {
      throw new Error(
        (primaryErr instanceof Error ? primaryErr.message : String(primaryErr)) +
        ` (fallback ${fallbackRoleName} also failed: ` +
        (fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr)) + ')',
      );
    }
  }
}

async function cfnForSandbox(
  sandboxAccountId: string,
): Promise<CloudFormationClient> {
  const r = await assumeWithFallback(
    sandboxAccountId, DEPLOYER_ROLE_NAME, DUAL_DEPLOYER_ROLE_NAME);
  return new CloudFormationClient({ credentials: r.credentials });
}

async function iamForSandbox(
  sandboxAccountId: string,
  roleName?: string,
): Promise<IAMClient> {
  const credentials = await assumeIntoSandbox(sandboxAccountId, roleName);
  return new IAMClient({ credentials });
}

// Map a CFN resource type like "AWS::EC2::Instance" to IAM service prefixes.
// Cognito returns multiple prefixes because UserPool vs IdentityPool use
// different IAM services and we can't tell from the type name alone.
function resourceTypeToServices(resourceType: string): string[] {
  const match = resourceType.match(/^AWS::([A-Za-z0-9]+)::/);
  if (!match) return [];
  const cfnService = match[1].toLowerCase();
  if (SERVICE_DENYLIST.has(cfnService)) return [];
  if (cfnService === 'cognito') {
    return ['cognito-idp', 'cognito-identity', 'cognito-sync'];
  }
  return [SERVICE_NAME_OVERRIDES[cfnService] || cfnService];
}

function resourceTypesToServices(resourceTypes: string[]): string[] {
  const services = new Set<string>(BASELINE_SERVICES);
  for (const rt of resourceTypes) {
    for (const svc of resourceTypeToServices(rt)) services.add(svc);
  }
  const withDeps = expandDependencies(Array.from(services)).filter((s) => !SERVICE_DENYLIST.has(s));
  return Array.from(new Set(withDeps)).sort();
}

// Extract resource types from generated YAML by regex - more reliable than
// trusting the AI's claimed resourceTypes list.
function extractResourceTypesFromYaml(yaml: string): string[] {
  const types = new Set<string>();
  const re = /^\s*Type:\s*['"]?(AWS::[A-Za-z0-9:]+)['"]?\s*$/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(yaml)) !== null) types.add(m[1]);
  return Array.from(types);
}

// IAM inline policy limit per role across all named policies: 10240 bytes.
// This policy is ~50-300 bytes for typical labs, so we can fit ~30-50 labs
// per sandbox before hitting the limit.
function buildLabPolicy(services: string[]): string {
  const svc = new Set(services);
  const wildcard = services.filter((s) => s !== 'iam' && s !== 'sts');
  const statements: unknown[] = [];
  if (wildcard.length > 0) {
    statements.push({
      Sid: 'LabScopedAccess',
      Effect: 'Allow',
      Action: wildcard.map((s) => `${s}:*`),
      Resource: '*',
    });
  }
  // Baseline read-only IAM so the console can list/inspect roles & policies.
  statements.push({ Sid: 'IamReadOnly', Effect: 'Allow', Action: IAM_READONLY_ACTIONS, Resource: '*' });
  // Scoped execution-role management only when a lab's services need to create
  // and pass service roles (SageMaker, Lambda, Glue ...). Hard-deny the
  // dangerous user/account IAM actions regardless.
  if (svc.has('iam')) {
    statements.push({ Sid: 'IamExecutionRoleManagement', Effect: 'Allow', Action: IAM_EXECUTION_ACTIONS, Resource: '*' });
    statements.push({ Sid: 'DenyDangerousIam', Effect: 'Deny', Action: IAM_DANGEROUS_DENY, Resource: '*' });
  }
  if (svc.has('sts')) {
    statements.push({ Sid: 'StsIdentity', Effect: 'Allow', Action: ['sts:GetCallerIdentity', 'sts:GetSessionToken'], Resource: '*' });
  }
  return JSON.stringify({ Version: '2012-10-17', Statement: statements });
}

// Attach per-lab inline policy to the student access role. Each lab gets
// its own named policy "lab-<labId>". Try AILabDeployerRole first; on
// failure, fall back to DualLabDeployerRole. The chosen deployer tells
// us which access role to write the policy to (LabAIRole vs LabDualAIRole).
async function attachLabPolicy(
  sandboxAccountId: string,
  labId: string,
  resourceTypes: string[],
): Promise<{ services: string[]; policyDocument: string; accessRoleName: string }> {
  const services = resourceTypesToServices(resourceTypes);
  const policyDocument = buildLabPolicy(services);
  const r = await assumeWithFallback(
    sandboxAccountId, DEPLOYER_ROLE_NAME, DUAL_DEPLOYER_ROLE_NAME);
  const iam = new IAMClient({ credentials: r.credentials });
  const accessRoleName =
    r.usedRoleName === DUAL_DEPLOYER_ROLE_NAME ? DUAL_ACCESS_ROLE_NAME : ACCESS_ROLE_NAME;
  await iam.send(
    new PutRolePolicyCommand({
      RoleName: accessRoleName,
      PolicyName: `lab-${labId}`,
      PolicyDocument: policyDocument,
    }),
  );
  return { services, policyDocument, accessRoleName };
}

// Permissions-only mode: clean a list of IAM service prefixes returned by
// Bedrock. Lowercases, validates slug shape, removes denylisted services,
// dedupes, and unions with BASELINE_SERVICES so the student always gets
// the minimum needed to USE the sandbox (cloudformation, logs, ssm, etc).
function filterAndExpandServices(services: unknown[]): string[] {
  const cleaned = (services || [])
    .map((s) => String(s ?? '').toLowerCase().trim())
    .filter((s) => /^[a-z0-9-]{2,32}$/.test(s))
    .filter((s) => !SERVICE_DENYLIST.has(s));
  const withDeps = expandDependencies(cleaned).filter((s) => !SERVICE_DENYLIST.has(s));
  return Array.from(new Set([...withDeps, ...BASELINE_SERVICES])).sort();
}

// Permissions-only mode: attach a policy built directly from a service
// prefix list. Tries standalone AIPermissionsBlueprint roles first
// (AIPermsDeployerRole + LabPermsRole); on failure, falls back to dual
// Blueprint roles (DualPermsDeployerRole + LabDualPermsRole). Returns
// which access role the policy was actually written to.
async function attachServicesPolicy(
  sandboxAccountId: string,
  labId: string,
  services: string[],
): Promise<{ services: string[]; policyDocument: string; accessRoleName: string }> {
  const policyDocument = buildLabPolicy(services);
  const r = await assumeWithFallback(
    sandboxAccountId, PERMS_DEPLOYER_ROLE_NAME, DUAL_PERMS_DEPLOYER_ROLE_NAME);
  const iam = new IAMClient({ credentials: r.credentials });
  const accessRoleName =
    r.usedRoleName === DUAL_PERMS_DEPLOYER_ROLE_NAME
      ? DUAL_PERMS_ACCESS_ROLE_NAME
      : PERMS_ACCESS_ROLE_NAME;
  await iam.send(
    new PutRolePolicyCommand({
      RoleName: accessRoleName,
      PolicyName: `lab-${labId}`,
      PolicyDocument: policyDocument,
    }),
  );
  return { services, policyDocument, accessRoleName };
}

interface ServiceListResult {
  services: string[];
  explanation?: string;
}

// Permissions-only mode: ask Bedrock to read the lab document and return a
// JSON list of IAM service prefixes the student will need to build the lab
// manually. No CFN.
async function generateServiceList(
  document: string,
  prompt: string,
  labId: string,
): Promise<ServiceListResult> {
  const command = new InvokeModelCommand({
    modelId: MODEL_ID,
    contentType: 'application/json',
    accept: 'application/json',
    body: JSON.stringify({
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: 1024,
      temperature: 0.1,
      system: PERMISSIONS_SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content:
            `LAB DOCUMENT:\n${document}` +
            (prompt ? `\n\nADDITIONAL NOTES: ${prompt}` : '') +
            `\n\nLab id: ${labId}. Return the JSON object now.`,
        },
      ],
    }),
  });
  const out = await bedrock.send(command);
  const body = JSON.parse(new TextDecoder().decode(out.body));
  const text: string = body.content?.[0]?.text || '';
  const parsed = extractJSON(text) as ServiceListResult | null;
  if (!parsed || !Array.isArray(parsed.services)) {
    throw new Error('AI did not return a usable services list');
  }
  return parsed;
}

// Tries the primary deployer role; on failure falls back to the dual one.
// Same try-fallback pattern as the create path so detach works on any
// sandbox regardless of which Blueprint provisioned it.
async function detachLabPolicy(
  sandboxAccountId: string,
  labId: string,
  primaryDeployerRole: string,
  fallbackDeployerRole: string,
  accessRole: string,
): Promise<void> {
  try {
    const r = await assumeWithFallback(
      sandboxAccountId, primaryDeployerRole, fallbackDeployerRole);
    const iam = new IAMClient({ credentials: r.credentials });
    await iam.send(
      new DeleteRolePolicyCommand({
        RoleName: accessRole,
        PolicyName: `lab-${labId}`,
      }),
    );
  } catch (err) {
    // Sandbox may already have been cleaned by AWS Nuke.
    console.log('detachLabPolicy error (continuing):', err);
  }
}

interface AIResult {
  template: string;
  explanation?: string;
  resourceTypes?: string[];
}

async function generateTemplate(
  document: string,
  prompt: string,
  labId: string,
): Promise<AIResult> {
  const command = new InvokeModelCommand({
    modelId: MODEL_ID,
    contentType: 'application/json',
    accept: 'application/json',
    body: JSON.stringify({
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: 4096,
      temperature: 0.2,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: `LAB DOCUMENT:\n${document}\n\nSTUDENT REQUEST: ${prompt}\n\nLab id: ${labId}. Generate the JSON object now.`,
        },
      ],
    }),
  });

  const out = await bedrock.send(command);
  const body = JSON.parse(new TextDecoder().decode(out.body));
  const text: string = body.content?.[0]?.text || '';

  const parsed = extractJSON(text) as AIResult | null;
  if (!parsed || typeof parsed.template !== 'string') {
    throw new Error('AI did not return a usable template');
  }
  return parsed;
}

async function saveLab(lab: AILab): Promise<void> {
  await ddb.send(new PutCommand({ TableName: TABLE_NAME, Item: lab }));
}

async function getLab(id: string): Promise<AILab | null> {
  const out = await ddb.send(
    new GetCommand({ TableName: TABLE_NAME, Key: { id } }),
  );
  return (out.Item as AILab) || null;
}

async function refreshStackStatus(lab: AILab): Promise<AILab> {
  if (!lab.stackName || !lab.sandboxAccountId) return lab;
  try {
    const cfn = await cfnForSandbox(lab.sandboxAccountId);
    const out = await cfn.send(
      new DescribeStacksCommand({ StackName: lab.stackName }),
    );
    const stack = out.Stacks?.[0];
    if (!stack) return lab;

    lab.stackStatus = stack.StackStatus;
    if (
      stack.StackStatus?.endsWith('_COMPLETE') &&
      !stack.StackStatus.startsWith('ROLLBACK') &&
      !stack.StackStatus.startsWith('DELETE')
    ) {
      lab.status = 'deployed';
    } else if (
      stack.StackStatus?.includes('FAILED') ||
      stack.StackStatus?.startsWith('ROLLBACK')
    ) {
      lab.status = 'failed';
      lab.errorMessage = stack.StackStatusReason || lab.errorMessage;
    }
    lab.outputs = stack.Outputs || [];
    await saveLab(lab);
  } catch (err) {
    // Stack might be gone, or the sandbox lease ended and the role was
    // wiped by Nuke — leave the DDB record as-is.
    console.log('refreshStackStatus error:', err);
  }
  return lab;
}

// ===================================================================
// LAB COMPLETION VERIFICATION ("cross-validation")
// ===================================================================
// When a lab is created, Bedrock reads the lab document and produces a list
// of objective, machine-checkable completion criteria. At verify time we
// assume read-only into the student's sandbox and run each check against
// their real AWS resources, returning pass/fail per check.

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
  '- cfn_stack_complete {nameContains?}\n\n' +
  'Rules: derive checks ONLY from what the lab asks the student to build. ' +
  'Prefer 3-8 checks. Keep params loose (use nameContains over exactName ' +
  'unless the doc gives an exact name) so reasonable student naming still ' +
  'passes. Do NOT require objects in a bucket (minObjects or s3_object_exists) ' +
  'UNLESS the lab EXPLICITLY says to upload, put, or store files/objects — ' +
  'creating or configuring a bucket does NOT require any objects. For ' +
  '"enable versioning" use s3_bucket_versioning_enabled, never minObjects. ' +
  'Each check must test exactly ONE requirement. Do not invent resources the ' +
  'lab does not ask for. Return JSON only.';

// Ask Bedrock to derive completion checks from the lab document.
async function generateChecks(
  document: string,
  prompt: string,
  labId: string,
): Promise<LabCheck[]> {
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
  const text: string = body.content?.[0]?.text || '';
  const parsed = extractJSON(text) as { checks?: unknown[] } | null;
  if (!parsed || !Array.isArray(parsed.checks)) {
    throw new Error('AI did not return a usable checks list');
  }
  return parsed.checks.slice(0, 15).map((raw, i) => {
    const c = (raw || {}) as Record<string, unknown>;
    return {
      id: (c.id as string) || `chk${i + 1}`,
      title: String(c.title || c.description || `Check ${i + 1}`).slice(0, 200),
      type: String(c.type || 'unknown'),
      params: (c.params && typeof c.params === 'object') ? c.params as Record<string, unknown> : {},
      hint: c.hint ? String(c.hint).slice(0, 300) : undefined,
    };
  });
}

function ci(haystack: unknown, needle: unknown): boolean {
  if (!needle) return true; // empty matcher = wildcard
  return String(haystack || '').toLowerCase().indexOf(String(needle).toLowerCase()) !== -1;
}

type SandboxCreds = Awaited<ReturnType<typeof assumeIntoSandbox>>;

function makeClients(creds: SandboxCreds) {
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
  };
}

// Execute a single check. Returns { passed, detail, manual? }.
async function runOneCheck(
  clients: ReturnType<typeof makeClients>,
  check: LabCheck,
): Promise<{ passed: boolean; detail: string; manual?: boolean }> {
  const p = (check.params || {}) as Record<string, any>;
  switch (check.type) {
    case 's3_bucket_exists': {
      const out = await clients.s3.send(new ListBucketsCommand({}));
      let names = (out.Buckets || []).map((b) => b.Name as string);
      if (p.exactName) names = names.filter((n) => n === p.exactName);
      else if (p.nameContains) names = names.filter((n) => ci(n, p.nameContains));
      if (names.length === 0) return { passed: false, detail: 'No matching S3 bucket found' };
      if (p.minObjects) {
        try {
          const objs = await clients.s3.send(new ListObjectsV2Command({ Bucket: names[0], MaxKeys: 1000 }));
          const count = objs.KeyCount || 0;
          return { passed: count >= p.minObjects, detail: `Bucket ${names[0]} has ${count} object(s)` };
        } catch (e: any) { return { passed: false, detail: `Bucket ${names[0]} found but could not list objects: ${e.message || e}` }; }
      }
      return { passed: true, detail: `Found bucket ${names[0]}` };
    }
    case 's3_bucket_versioning_enabled': {
      const out = await clients.s3.send(new ListBucketsCommand({}));
      let names = (out.Buckets || []).map((b) => b.Name as string);
      if (p.exactName) names = names.filter((n) => n === p.exactName);
      else if (p.nameContains) names = names.filter((n) => ci(n, p.nameContains));
      if (names.length === 0) return { passed: false, detail: 'No matching S3 bucket found' };
      for (const bucket of names) {
        try {
          const v = await clients.s3.send(new GetBucketVersioningCommand({ Bucket: bucket }));
          if (v.Status === 'Enabled') return { passed: true, detail: `Bucket ${bucket} has versioning enabled` };
        } catch (e) { /* try next matching bucket */ }
      }
      return { passed: false, detail: 'Matching bucket found, but versioning is not enabled on it' };
    }
    case 's3_object_exists': {
      const out = await clients.s3.send(new ListBucketsCommand({}));
      let names = (out.Buckets || []).map((b) => b.Name as string);
      if (p.exactBucket) names = names.filter((n) => n === p.exactBucket);
      else if (p.bucketNameContains) names = names.filter((n) => ci(n, p.bucketNameContains));
      const need = p.minObjects || 1;
      for (const bucket of names) {
        try {
          const objs = await clients.s3.send(new ListObjectsV2Command({ Bucket: bucket, MaxKeys: 1000 }));
          let keys = (objs.Contents || []).map((o) => o.Key as string);
          if (p.keyContains) keys = keys.filter((k) => ci(k, p.keyContains));
          if (keys.length >= need) return { passed: true, detail: `${bucket} has ${keys.length} matching object(s)` };
        } catch (e) { /* skip buckets we can't read (region) */ }
      }
      return { passed: false, detail: 'No matching object found in candidate bucket(s)' };
    }
    case 'ec2_instance_running':
    case 'ec2_instance_exists': {
      const out = await clients.ec2.send(new DescribeInstancesCommand({ MaxResults: 1000 }));
      let instances: any[] = [];
      for (const r of (out.Reservations || [])) for (const inst of (r.Instances || [])) instances.push(inst);
      const wantRunning = check.type === 'ec2_instance_running';
      instances = instances.filter((inst) => {
        const state = inst.State && inst.State.Name;
        if (wantRunning) { if (state !== 'running') return false; }
        else if (state === 'terminated') return false;
        if (p.instanceType && inst.InstanceType !== p.instanceType) return false;
        if (p.nameContains) {
          const nameTag = (inst.Tags || []).find((t: any) => t.Key === 'Name');
          if (!ci(nameTag && nameTag.Value, p.nameContains)) return false;
        }
        return true;
      });
      const min = p.minCount || 1;
      return { passed: instances.length >= min, detail: `${instances.length} matching instance(s) (need ${min})` };
    }
    case 'vpc_exists': {
      const out = await clients.ec2.send(new DescribeVpcsCommand({}));
      let vpcs = out.Vpcs || [];
      if (p.excludeDefault) vpcs = vpcs.filter((v) => !v.IsDefault);
      const min = p.minCount || 1;
      return { passed: vpcs.length >= min, detail: `${vpcs.length} VPC(s) (need ${min})` };
    }
    case 'lambda_function_exists': {
      const out = await clients.lambda.send(new ListFunctionsCommand({ MaxItems: 50 }));
      let fns = (out.Functions || []).map((f) => f.FunctionName as string);
      if (p.nameContains) fns = fns.filter((n) => ci(n, p.nameContains));
      return { passed: fns.length > 0, detail: `${fns.length} matching Lambda function(s)` };
    }
    case 'dynamodb_table_exists': {
      const out = await clients.ddb.send(new ListTablesCommand({ Limit: 100 }));
      let tables = out.TableNames || [];
      if (p.exactName) tables = tables.filter((n) => n === p.exactName);
      else if (p.nameContains) tables = tables.filter((n) => ci(n, p.nameContains));
      return { passed: tables.length > 0, detail: `${tables.length} matching DynamoDB table(s)` };
    }
    case 'rds_instance_available': {
      const out = await clients.rds.send(new DescribeDBInstancesCommand({}));
      let dbs = out.DBInstances || [];
      dbs = dbs.filter((d) => d.DBInstanceStatus === 'available');
      if (p.engine) dbs = dbs.filter((d) => ci(d.Engine, p.engine));
      const min = p.minCount || 1;
      return { passed: dbs.length >= min, detail: `${dbs.length} available RDS instance(s) (need ${min})` };
    }
    case 'sns_topic_exists': {
      const out = await clients.sns.send(new ListTopicsCommand({}));
      let arns = (out.Topics || []).map((t) => t.TopicArn as string);
      if (p.nameContains) arns = arns.filter((a) => ci(a, p.nameContains));
      return { passed: arns.length > 0, detail: `${arns.length} matching SNS topic(s)` };
    }
    case 'sqs_queue_exists': {
      const out = await clients.sqs.send(new ListQueuesCommand({}));
      let urls = out.QueueUrls || [];
      if (p.nameContains) urls = urls.filter((u) => ci(u, p.nameContains));
      return { passed: urls.length > 0, detail: `${urls.length} matching SQS queue(s)` };
    }
    case 'log_group_exists': {
      const out = await clients.logs.send(new DescribeLogGroupsCommand({ limit: 50 }));
      let groups = (out.logGroups || []).map((g) => g.logGroupName as string);
      if (p.nameContains) groups = groups.filter((n) => ci(n, p.nameContains));
      return { passed: groups.length > 0, detail: `${groups.length} matching log group(s)` };
    }
    case 'cfn_stack_complete': {
      const out = await clients.cfn.send(new ListStacksCommand({
        StackStatusFilter: ['CREATE_COMPLETE', 'UPDATE_COMPLETE', 'UPDATE_ROLLBACK_COMPLETE'],
      }));
      let stacks = (out.StackSummaries || []).map((s) => s.StackName as string);
      if (p.nameContains) stacks = stacks.filter((n) => ci(n, p.nameContains));
      return { passed: stacks.length > 0, detail: `${stacks.length} completed stack(s)` };
    }
    default:
      return { passed: false, detail: `Unsupported check type "${check.type}" — needs manual review`, manual: true };
  }
}

// Verify a lab: ensure checks exist (generate from the doc if missing),
// assume read-only into the sandbox, run every check, persist + return.
async function verifyLab(lab: AILab): Promise<{ lab: AILab; verification: VerificationResult }> {
  let checks = lab.checks;
  if (!checks || !checks.length) {
    try {
      checks = await generateChecks(lab.documentExcerpt || '', lab.prompt || '', lab.id);
      lab.checks = checks;
      await saveLab(lab);
    } catch (err) {
      return { lab, verification: { error: 'Could not generate completion checks: ' + (err instanceof Error ? err.message : String(err)), results: [], passed: 0, total: 0, percent: 0, verifiedAt: new Date().toISOString() } };
    }
  }

  const isPerms = lab.mode === 'permissions-only';
  const primary = isPerms ? PERMS_DEPLOYER_ROLE_NAME : DEPLOYER_ROLE_NAME;
  const fallback = isPerms ? DUAL_PERMS_DEPLOYER_ROLE_NAME : DUAL_DEPLOYER_ROLE_NAME;
  let creds: SandboxCreds;
  try {
    const r = await assumeWithFallback(lab.sandboxAccountId, primary, fallback);
    creds = r.credentials;
  } catch (err) {
    return { lab, verification: { error: 'Could not access the sandbox account to verify. The deployer role may lack read permissions (update the Blueprint) or the lease may have ended. Original error: ' + (err instanceof Error ? err.message : String(err)), results: [], passed: 0, total: checks.length, percent: 0, verifiedAt: new Date().toISOString() } };
  }

  const clients = makeClients(creds);
  const results: CheckResult[] = [];
  for (const chk of checks) {
    let res: { passed: boolean; detail: string; manual?: boolean };
    try { res = await runOneCheck(clients, chk); }
    catch (err) { res = { passed: false, detail: 'Check error: ' + (err instanceof Error ? err.message : String(err)) }; }
    results.push({
      id: chk.id, title: chk.title, type: chk.type, hint: chk.hint,
      passed: !!res.passed, detail: res.detail || '', manual: !!res.manual,
    });
  }
  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  const percent = total ? Math.round((passed / total) * 100) : 0;
  const verification: VerificationResult = { passed, total, percent, results, verifiedAt: new Date().toISOString() };
  lab.verification = verification;
  lab.lastVerifiedAt = verification.verifiedAt;
  await saveLab(lab);
  return { lab, verification };
}

export async function handler(
  event: APIGatewayProxyEvent,
): Promise<APIGatewayProxyResult> {
  const method = event.httpMethod;
  const path = event.path;
  const pathParams = event.pathParameters || {};
  const queryParams = event.queryStringParameters || {};

  try {
    // POST /ai-lab/generate - generate + validate + deploy in one call
    if (method === 'POST' && path === '/ai-lab/generate') {
      const body = JSON.parse(event.body || '{}');
      const { document, prompt, name, sandboxAccountId } = body;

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
          error: `document must be a string under ${MAX_DOCUMENT_CHARS} characters`,
        });
      }

      const id = newId();
      const cacheKey = computeCacheKey(document, prompt);

      // CACHE LOOKUP: skip Bedrock entirely if we have a non-expired
      // template for the same document + prompt. Different sandbox can
      // still hit the cache — the template is account-agnostic.
      const cached = await findCachedTemplate(cacheKey);
      let result: AIResult;
      let wasCached = false;
      if (cached) {
        result = cached;
        wasCached = true;
      } else {
        result = await generateTemplate(document, prompt, id);
      }

      // Sanitize AI-generated YAML BEFORE forbidden check + deploy.
      // The AI consistently emits known-bad patterns (KeyName: '',
      // duplicate Parameters blocks) regardless of the system prompt.
      result.template = sanitizeTemplate(result.template);

      // Detect default-VPC anti-patterns. ISB sandboxes have no default VPC.
      const defaultVpcProblems = detectDefaultVpcUsage(result.template);
      if (defaultVpcProblems.length > 0) {
        return response(400, {
          error: 'Generated template would fail in ISB sandbox (no default VPC). Try a more specific prompt that asks for a VPC, subnet, IGW, route table, and security group.',
          problems: defaultVpcProblems,
          template: result.template,
        });
      }

      // Hard-fail on forbidden resource types BEFORE deploying anything.
      // We re-check even for cached templates in case FORBIDDEN env var
      // was tightened since the cache was written.
      const forbidden = findForbiddenResources(result.template);
      if (forbidden.length > 0) {
        return response(400, {
          error: 'Generated template contains forbidden resource types',
          forbidden,
          template: result.template,
        });
      }

      // Assume into the sandbox account
      let cfn: CloudFormationClient;
      try {
        cfn = await cfnForSandbox(sandboxAccountId);
      } catch (err) {
        return response(403, {
          error:
            'Failed to assume AILabDeployerRole in sandbox account. ' +
            'Is InnovationSandbox-AILabBlueprint deployed as a Blueprint ' +
            'on the lease template? Original error: ' +
            (err instanceof Error ? err.message : String(err)),
        });
      }

      // Validate the CFN syntax (inside the sandbox account, since CFN
      // validation can reference account-specific values)
      try {
        await cfn.send(
          new ValidateTemplateCommand({ TemplateBody: result.template }),
        );
      } catch (err) {
        return response(400, {
          error:
            'CloudFormation validation failed: ' +
            (err instanceof Error ? err.message : String(err)),
          template: result.template,
        });
      }

      // Deploy into the sandbox
      let stack;
      try {
        stack = await cfn.send(
          new CreateStackCommand({
            StackName: id,
            TemplateBody: result.template,
            OnFailure: 'DELETE',
            Capabilities: ['CAPABILITY_IAM', 'CAPABILITY_NAMED_IAM'],
            Tags: [
              { Key: 'AILabId', Value: id },
              { Key: 'GeneratedBy', Value: 'AI' },
              { Key: 'SandboxAccount', Value: sandboxAccountId },
            ],
          }),
        );
      } catch (err) {
        return response(500, {
          error:
            'Deploy failed: ' +
            (err instanceof Error ? err.message : String(err)),
          template: result.template,
        });
      }

      // OPTION B: union the AI's claimed resourceTypes with what we
      // actually find in the YAML, then attach a scoped IAM policy to
      // AILabAccessRole. If this fails, we still keep the deployed
      // stack — the student can see it via the Lambda status check
      // but won't have console access. policyAttachError tells them.
      const claimedTypes = result.resourceTypes || [];
      const yamlTypes = extractResourceTypesFromYaml(result.template);
      const allTypes = Array.from(new Set([...claimedTypes, ...yamlTypes]));
      let policyServices: string[] = [];
      let policyAttachError: string | null = null;
      let accessRoleName: string = ACCESS_ROLE_NAME;
      try {
        const r = await attachLabPolicy(sandboxAccountId, id, allTypes);
        policyServices = r.services;
        accessRoleName = r.accessRoleName;
      } catch (err) {
        policyAttachError = err instanceof Error ? err.message : String(err);
        console.error('attachLabPolicy failed:', err);
      }

      const lab: AILab = {
        id,
        name: name || `Lab ${id.slice(-6)}`,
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
        cacheExpiresAt:
          Math.floor(Date.now() / 1000) + CACHE_TTL_SECONDS,
        cached: wasCached,
        grantedServices: policyServices,
        policyAttachError,
        accessPolicyName: `lab-${id}`,
        accessRoleName,
      };
      // Generate completion checks from the full lab document (best-effort —
      // a failure here must not block lab creation; verify can regenerate).
      try {
        lab.checks = await generateChecks(document, prompt, id);
      } catch (err) {
        lab.checksError = err instanceof Error ? err.message : String(err);
        console.error('generateChecks failed (generate):', err);
      }
      await saveLab(lab);
      return response(200, { lab });
    }

    // POST /ai-lab/permissions
    // Permissions-only mode. Used by the "AI Permissions Sandbox" lease
    // template. No CFN. Just asks Bedrock what services the lab needs, then
    // attaches an inline policy with those service prefixes to LabAIRole in
    // the sandbox. Student builds the infrastructure manually in the console.
    if (method === 'POST' && path === '/ai-lab/permissions') {
      const body = JSON.parse(event.body || '{}');
      const { document, name, sandboxAccountId } = body;
      const prompt: string = body.prompt || '';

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
          error: `document must be a string under ${MAX_DOCUMENT_CHARS} characters`,
        });
      }

      const id = newId();
      let result: ServiceListResult;
      try {
        result = await generateServiceList(document, prompt, id);
      } catch (err) {
        return response(500, {
          error:
            'Failed to generate services list: ' +
            (err instanceof Error ? err.message : String(err)),
        });
      }

      const services = filterAndExpandServices(result.services || []);
      if (services.length === 0) {
        return response(400, {
          error: 'AI did not identify any usable AWS services for this lab.',
          rawServices: result.services || [],
        });
      }

      let attached: { services: string[]; policyDocument: string; accessRoleName: string };
      try {
        attached = await attachServicesPolicy(sandboxAccountId, id, services);
      } catch (err) {
        return response(403, {
          error:
            `Failed to attach IAM policy. Tried ${PERMS_DEPLOYER_ROLE_NAME} ` +
            `and ${DUAL_PERMS_DEPLOYER_ROLE_NAME}. Is either the AI Permissions ` +
            'Blueprint or the AI Dual Blueprint attached to this lease? ' +
            'Original error: ' +
            (err instanceof Error ? err.message : String(err)),
        });
      }

      const lab: AILab = {
        id,
        name: name || `Permissions Lab ${id.slice(-6)}`,
        mode: 'permissions-only',
        prompt,
        documentExcerpt: document.slice(0, 500),
        explanation: result.explanation || '',
        grantedServices: attached.services,
        policyDocument: attached.policyDocument,
        accessPolicyName: `lab-${id}`,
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
        lab.checksError = err instanceof Error ? err.message : String(err);
        console.error('generateChecks failed (permissions):', err);
      }
      await saveLab(lab);
      return response(200, { lab });
    }

    // GET /ai-lab - list everything (handy for debugging)
    if (method === 'GET' && path === '/ai-lab') {
      const out = await ddb.send(new ScanCommand({ TableName: TABLE_NAME }));
      return response(200, { labs: out.Items || [] });
    }

    // GET /ai-lab/{id} - fetch + refresh status, or run completion checks
    if (method === 'GET' && pathParams.id) {
      let lab = await getLab(pathParams.id);
      if (!lab) return response(404, { error: 'AI lab not found' });
      // ?verify=true runs the completion checks against the sandbox account.
      if (queryParams.verify === 'true') {
        const v = await verifyLab(lab);
        return response(200, { lab: v.lab, verification: v.verification });
      }
      if (
        lab.status === 'deploying' ||
        queryParams.refresh === 'true'
      ) {
        lab = await refreshStackStatus(lab);
      }
      return response(200, { lab });
    }

    // DELETE /ai-lab/{id} - tear down the stack and remove the record
    if (method === 'DELETE' && pathParams.id) {
      const lab = await getLab(pathParams.id);
      if (!lab) return response(404, { error: 'AI lab not found' });

      // Full-mode labs have a CFN stack to tear down. Permissions-only labs
      // do not — they just have the inline policy on LabPermsRole.
      if (lab.stackName && lab.sandboxAccountId) {
        try {
          const cfn = await cfnForSandbox(lab.sandboxAccountId);
          await cfn.send(
            new DeleteStackCommand({ StackName: lab.stackName }),
          );
        } catch (err) {
          // Sandbox might already be cleaned up by ISB lifecycle. Don't
          // block the local record deletion on that.
          console.log('Stack delete error (continuing):', err);
        }
      }
      // Detach the inline policy. Pass primary + fallback deployer roles so
      // the helper tries both Blueprints. Use the access role we recorded
      // during create (works for both standalone and dual blueprints).
      if (lab.sandboxAccountId) {
        const isPerms = lab.mode === 'permissions-only';
        const primaryDeployer = isPerms ? PERMS_DEPLOYER_ROLE_NAME : DEPLOYER_ROLE_NAME;
        const fallbackDeployer = isPerms ? DUAL_PERMS_DEPLOYER_ROLE_NAME : DUAL_DEPLOYER_ROLE_NAME;
        const accessRole = lab.accessRoleName ||
          (isPerms ? PERMS_ACCESS_ROLE_NAME : ACCESS_ROLE_NAME);
        await detachLabPolicy(
          lab.sandboxAccountId, lab.id, primaryDeployer, fallbackDeployer, accessRole,
        );
      }

      await ddb.send(
        new DeleteCommand({ TableName: TABLE_NAME, Key: { id: lab.id } }),
      );
      return response(200, { message: 'AI lab deleted' });
    }

    return response(404, { error: `Not found: ${method} ${path}` });
  } catch (err) {
    console.error('AI Lab Builder error:', err);
    return response(500, {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
