/**
 * Lambda handler for AI-powered SCP generation using Amazon Bedrock
 * 
 * Endpoints:
 * - POST /admin/scp-templates/generate - Generate SCP from prompt
 * - POST /admin/scp-templates/validate - Validate SCP JSON
 */

import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';

const bedrock = new BedrockRuntimeClient({ region: process.env.AWS_REGION || 'us-east-1' });

function response(statusCode: number, body: unknown): APIGatewayProxyResult {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
    body: JSON.stringify(body),
  };
}

// Comprehensive list of AWS services for validation
const AWS_SERVICES = [
  'a4b', 'access-analyzer', 'account', 'acm', 'acm-pca', 'airflow', 'amplify', 'amplifybackend',
  'apigateway', 'appconfig', 'appflow', 'application-autoscaling', 'applicationinsights',
  'appmesh', 'apprunner', 'appstream', 'appsync', 'aps', 'athena', 'auditmanager',
  'autoscaling', 'autoscaling-plans', 'backup', 'batch', 'bedrock', 'billingconductor',
  'braket', 'budgets', 'ce', 'chime', 'cloud9', 'cloudformation', 'cloudfront', 'cloudhsm',
  'cloudsearch', 'cloudtrail', 'cloudwatch', 'codeartifact', 'codebuild', 'codecommit',
  'codedeploy', 'codeguru', 'codeguru-profiler', 'codeguru-reviewer', 'codepipeline',
  'codestar', 'cognito-identity', 'cognito-idp', 'cognito-sync', 'comprehend', 'config',
  'connect', 'cur', 'databrew', 'dataexchange', 'datapipeline', 'datasync', 'dax', 'detective',
  'devicefarm', 'devops-guru', 'directconnect', 'discovery', 'dlm', 'dms', 'docdb', 'drs',
  'ds', 'dynamodb', 'ebs', 'ec2', 'ec2-instance-connect', 'ecr', 'ecs', 'eks', 'elastic-inference',
  'elasticache', 'elasticbeanstalk', 'elasticfilesystem', 'elasticloadbalancing', 'elasticmapreduce',
  'elastictranscoder', 'emr-containers', 'emr-serverless', 'es', 'events', 'evidently', 'finspace',
  'firehose', 'fis', 'fms', 'forecast', 'frauddetector', 'fsx', 'gamelift', 'glacier', 'globalaccelerator',
  'glue', 'grafana', 'greengrass', 'groundstation', 'guardduty', 'health', 'healthlake', 'honeycode',
  'iam', 'identitystore', 'imagebuilder', 'importexport', 'inspector', 'inspector2', 'iot', 'iot-data',
  'iot1click', 'iotanalytics', 'iotdeviceadvisor', 'iotevents', 'iotfleethub', 'iotfleetwise',
  'iotsitewise', 'iotthingsgraph', 'iottwinmaker', 'iotwireless', 'ivs', 'kafka', 'kafkaconnect',
  'kendra', 'kinesis', 'kinesisanalytics', 'kinesisvideo', 'kms', 'lakeformation', 'lambda', 'lex',
  'license-manager', 'lightsail', 'location', 'logs', 'lookoutequipment', 'lookoutmetrics',
  'lookoutvision', 'machinelearning', 'macie', 'macie2', 'managedblockchain', 'marketplace',
  'mediaconnect', 'mediaconvert', 'medialive', 'mediapackage', 'mediastore', 'mediatailor',
  'memorydb', 'mgn', 'mgh', 'migrationhub-orchestrator', 'mobile', 'mq', 'mturk', 'neptune',
  'network-firewall', 'networkmanager', 'nimble', 'oam', 'omics', 'opsworks', 'opsworks-cm',
  'organizations', 'outposts', 'panorama', 'personalize', 'pi', 'pinpoint', 'pipes', 'polly',
  'pricing', 'proton', 'qldb', 'quicksight', 'ram', 'rbin', 'rds', 'rds-data', 'redshift',
  'redshift-data', 'redshift-serverless', 'rekognition', 'resiliencehub', 'resource-explorer-2',
  'resource-groups', 'robomaker', 'rolesanywhere', 'route53', 'route53-recovery-cluster',
  'route53-recovery-control-config', 'route53-recovery-readiness', 'route53domains',
  'route53resolver', 'rum', 's3', 's3-object-lambda', 's3-outposts', 'sagemaker', 'savingsplans',
  'scheduler', 'schemas', 'sdb', 'secretsmanager', 'securityhub', 'serverlessrepo', 'servicecatalog',
  'servicediscovery', 'servicequotas', 'ses', 'sesv2', 'shield', 'signer', 'simspaceweaver',
  'sms', 'snowball', 'sns', 'sqs', 'ssm', 'ssm-contacts', 'ssm-incidents', 'sso', 'sso-admin',
  'states', 'storagegateway', 'sts', 'support', 'swf', 'synthetics', 'textract', 'timestream',
  'transcribe', 'transfer', 'translate', 'trustedadvisor', 'voiceid', 'vpc-lattice', 'waf',
  'waf-regional', 'wafv2', 'wellarchitected', 'wisdom', 'workdocs', 'worklink', 'workmail',
  'workspaces', 'workspaces-web', 'xray'
];

// High-risk services that should typically be restricted in sandboxes
const HIGH_RISK_SERVICES = [
  'organizations', 'account', 'iam', 'sts', 'sso', 'sso-admin', 'identitystore',
  'directconnect', 'globalaccelerator', 'route53domains', 'servicequotas',
  'support', 'trustedadvisor', 'billing', 'budgets', 'ce', 'cur', 'purchase-orders',
  'savingsplans', 'aws-marketplace', 'license-manager'
];

// Expensive services that may need cost controls
const EXPENSIVE_SERVICES = [
  'ec2', 'rds', 'redshift', 'elasticache', 'es', 'opensearch', 'sagemaker',
  'emr', 'elasticmapreduce', 'eks', 'ecs', 'fargate', 'lambda', 'bedrock',
  'comprehend', 'rekognition', 'textract', 'transcribe', 'translate', 'polly',
  'kendra', 'personalize', 'forecast', 'frauddetector', 'lookoutmetrics'
];

// Valid AWS regions
const AWS_REGIONS = [
  'us-east-1', 'us-east-2', 'us-west-1', 'us-west-2',
  'af-south-1', 'ap-east-1', 'ap-south-1', 'ap-south-2',
  'ap-southeast-1', 'ap-southeast-2', 'ap-southeast-3', 'ap-southeast-4',
  'ap-northeast-1', 'ap-northeast-2', 'ap-northeast-3',
  'ca-central-1', 'eu-central-1', 'eu-central-2',
  'eu-west-1', 'eu-west-2', 'eu-west-3', 'eu-south-1', 'eu-south-2',
  'eu-north-1', 'il-central-1', 'me-south-1', 'me-central-1',
  'sa-east-1'
];

// Valid condition operators
const CONDITION_OPERATORS = [
  'StringEquals', 'StringNotEquals', 'StringEqualsIgnoreCase', 'StringNotEqualsIgnoreCase',
  'StringLike', 'StringNotLike', 'NumericEquals', 'NumericNotEquals', 'NumericLessThan',
  'NumericLessThanEquals', 'NumericGreaterThan', 'NumericGreaterThanEquals',
  'DateEquals', 'DateNotEquals', 'DateLessThan', 'DateLessThanEquals',
  'DateGreaterThan', 'DateGreaterThanEquals', 'Bool', 'BinaryEquals',
  'IpAddress', 'NotIpAddress', 'ArnEquals', 'ArnNotEquals', 'ArnLike', 'ArnNotLike',
  'Null', 'ForAllValues:StringEquals', 'ForAllValues:StringLike',
  'ForAnyValue:StringEquals', 'ForAnyValue:StringLike',
  'StringEqualsIfExists', 'StringNotEqualsIfExists', 'StringLikeIfExists',
  'ArnEqualsIfExists', 'ArnLikeIfExists', 'BoolIfExists', 'NumericEqualsIfExists'
];

// Common condition keys
const COMMON_CONDITION_KEYS = [
  'aws:RequestedRegion', 'aws:PrincipalArn', 'aws:PrincipalAccount', 'aws:PrincipalOrgID',
  'aws:PrincipalOrgPaths', 'aws:PrincipalTag', 'aws:PrincipalType', 'aws:RequestTag',
  'aws:ResourceTag', 'aws:TagKeys', 'aws:SourceArn', 'aws:SourceAccount',
  'aws:SourceIp', 'aws:SourceVpc', 'aws:SourceVpce', 'aws:VpcSourceIp',
  'aws:CurrentTime', 'aws:EpochTime', 'aws:MultiFactorAuthPresent', 'aws:MultiFactorAuthAge',
  'aws:SecureTransport', 'aws:UserAgent', 'aws:Referer', 'aws:CalledVia',
  'aws:CalledViaFirst', 'aws:CalledViaLast', 'aws:ViaAWSService'
];

const SCP_SYSTEM_PROMPT = `You are an expert AWS Service Control Policy (SCP) architect with deep knowledge of AWS security best practices, IAM policy language, and organizational security controls.

## Your Role
Generate production-ready AWS SCP policies that are secure, well-structured, and follow AWS best practices.

## SCP Fundamentals
1. SCPs are permission boundaries - they LIMIT what actions can be performed, they don't GRANT permissions
2. SCPs use the IAM policy language with Version "2012-10-17"
3. SCPs apply to all principals in the affected accounts EXCEPT the management account
4. The effective permissions are the intersection of SCPs and IAM policies

## Policy Structure Requirements
1. Always include "Version": "2012-10-17"
2. Use an array of Statement objects
3. Each statement MUST have: Effect, Action, Resource
4. Each statement SHOULD have: Sid (descriptive identifier)
5. Use Condition blocks for fine-grained control

## Best Practices for SCPs
1. Use DENY statements (Allow statements in SCPs are rarely useful)
2. Always include "Resource": "*" for deny statements (SCPs don't support resource-level restrictions well)
3. Use descriptive Sid values like "DenyNonApprovedRegions" or "PreventRootUserActions"
4. Group related restrictions in single statements when possible
5. Use conditions to create exceptions (e.g., exclude admin roles from restrictions)
6. Consider using NotAction for "deny everything except" patterns

## Common SCP Patterns

### Region Restriction
{
  "Sid": "DenyNonApprovedRegions",
  "Effect": "Deny",
  "NotAction": ["cloudfront:*", "iam:*", "route53:*", "support:*", "budgets:*"],
  "Resource": "*",
  "Condition": {
    "StringNotEquals": {
      "aws:RequestedRegion": ["us-east-1", "us-west-2"]
    }
  }
}

### Prevent Root User Actions
{
  "Sid": "DenyRootUser",
  "Effect": "Deny",
  "Action": "*",
  "Resource": "*",
  "Condition": {
    "StringLike": {
      "aws:PrincipalArn": "arn:aws:iam::*:root"
    }
  }
}

### Protect CloudTrail
{
  "Sid": "ProtectCloudTrail",
  "Effect": "Deny",
  "Action": ["cloudtrail:DeleteTrail", "cloudtrail:StopLogging", "cloudtrail:UpdateTrail"],
  "Resource": "*"
}

### Require Tags
{
  "Sid": "RequireCostCenterTag",
  "Effect": "Deny",
  "Action": ["ec2:RunInstances"],
  "Resource": "arn:aws:ec2:*:*:instance/*",
  "Condition": {
    "Null": {
      "aws:RequestTag/CostCenter": "true"
    }
  }
}

## Important Considerations
1. Global services (IAM, Route53, CloudFront, etc.) should be excluded from region restrictions
2. Some actions are not SCP-controllable (e.g., some billing actions)
3. Use NotAction carefully - it denies everything NOT in the list
4. Test SCPs in a non-production OU first
5. Always have a break-glass mechanism for emergencies

## High-Risk Services to Consider Restricting
- organizations:* (prevent org modifications)
- account:* (prevent account settings changes)
- iam:CreateUser, iam:CreateAccessKey (prevent credential creation)
- ec2:*Vpc*, ec2:*Subnet* (prevent network changes)
- directconnect:* (prevent direct connect setup)

## Output Format
Return ONLY a valid JSON object with these fields:
{
  "policy": { /* The complete SCP policy */ },
  "explanation": "Brief description of what this policy does",
  "recommendations": ["Optional suggestions for improving security"]
}`;

// Helper to extract balanced JSON from text
function extractJSON(text: string): object | null {
  // Remove markdown code blocks if present
  let cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
  
  // Try direct parse first
  try {
    return JSON.parse(cleaned);
  } catch {
    // Continue with extraction
  }

  // Find the first { and try to find its matching }
  const start = cleaned.indexOf('{');
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = start; i < cleaned.length; i++) {
    const char = cleaned[i];

    if (escape) {
      escape = false;
      continue;
    }

    if (char === '\\') {
      escape = true;
      continue;
    }

    if (char === '"' && !escape) {
      inString = !inString;
      continue;
    }

    if (!inString) {
      if (char === '{') depth++;
      if (char === '}') {
        depth--;
        if (depth === 0) {
          const jsonStr = cleaned.substring(start, i + 1);
          try {
            return JSON.parse(jsonStr);
          } catch {
            return null;
          }
        }
      }
    }
  }

  return null;
}

async function generateSCP(prompt: string, options?: { 
  includeExamples?: boolean;
  strictMode?: boolean;
  targetRegions?: string[];
}): Promise<{ policy: object; explanation: string; recommendations?: string[] }> {
  
  // Build context-aware prompt
  let contextInfo = '';
  if (options?.targetRegions?.length) {
    contextInfo += `\nTarget regions for this policy: ${options.targetRegions.join(', ')}`;
  }
  if (options?.strictMode) {
    contextInfo += '\nUse strict security settings - deny by default where possible.';
  }

  // Simplified prompt that asks for just the policy first
  const userPrompt = `Generate an AWS SCP policy for: ${prompt}${contextInfo}

IMPORTANT: Respond with ONLY a JSON object in this exact format, no other text:
{"policy":{"Version":"2012-10-17","Statement":[...]},"explanation":"...","recommendations":["..."]}`;

  try {
    const command = new InvokeModelCommand({
      modelId: 'anthropic.claude-3-haiku-20240307-v1:0',
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify({
        anthropic_version: 'bedrock-2023-05-31',
        max_tokens: 4096,
        temperature: 0.1,
        system: `You are an AWS SCP expert. Generate valid Service Control Policies. 
CRITICAL: Return ONLY valid JSON, no markdown, no explanations outside JSON.
SCPs use Deny statements with Version "2012-10-17". Include Sid for each statement.
For region restrictions, use aws:RequestedRegion condition and exclude global services with NotAction.`,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });

    const result = await bedrock.send(command);
    const responseBody = JSON.parse(new TextDecoder().decode(result.body));
    const content = responseBody.content[0].text;

    console.log('Bedrock raw response:', content.substring(0, 500));

    // Extract JSON using balanced bracket matching
    const parsed = extractJSON(content) as { policy?: object; explanation?: string; recommendations?: string[] } | null;

    if (!parsed) {
      console.error('Failed to extract JSON from:', content.substring(0, 1000));
      throw new Error('Could not parse JSON from AI response');
    }

    // Handle case where AI returns just the policy without wrapper
    if (parsed && 'Version' in parsed && 'Statement' in parsed) {
      return {
        policy: parsed,
        explanation: 'Generated SCP policy',
        recommendations: [],
      };
    }

    if (!parsed.policy) {
      console.error('Parsed but no policy field:', JSON.stringify(parsed).substring(0, 500));
      throw new Error('AI response missing policy field');
    }

    return {
      policy: parsed.policy,
      explanation: parsed.explanation || 'Generated SCP policy',
      recommendations: parsed.recommendations || [],
    };
  } catch (error) {
    console.error('Bedrock error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    throw new Error(`Failed to generate SCP: ${errorMessage}`);
  }
}

interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  info: string[];
  securityScore: number;
  suggestions: string[];
}

function validateAction(action: string, stmtPrefix: string, errors: string[], warnings: string[]): void {
  if (action === '*') return; // Wildcard is valid
  
  if (!action.includes(':')) {
    errors.push(`${stmtPrefix}: Action "${action}" must be in format "service:action" or "service:*"`);
    return;
  }

  const [service, actionName] = action.split(':');
  
  // Check if service is valid
  if (!AWS_SERVICES.includes(service.toLowerCase()) && service !== '*') {
    warnings.push(`${stmtPrefix}: Service "${service}" may not be a valid AWS service`);
  }

  // Check action format
  if (actionName && !actionName.match(/^[A-Za-z*]+$/)) {
    warnings.push(`${stmtPrefix}: Action "${actionName}" has unusual characters`);
  }
}

function validateCondition(condition: unknown, stmtPrefix: string, errors: string[], warnings: string[], info: string[]): void {
  if (!condition || typeof condition !== 'object') {
    errors.push(`${stmtPrefix}: Condition must be an object`);
    return;
  }

  const cond = condition as Record<string, unknown>;
  
  for (const [operator, keys] of Object.entries(cond)) {
    // Validate operator
    if (!CONDITION_OPERATORS.includes(operator)) {
      warnings.push(`${stmtPrefix}: Condition operator "${operator}" may not be valid`);
    }

    if (!keys || typeof keys !== 'object') {
      errors.push(`${stmtPrefix}: Condition operator "${operator}" must have key-value pairs`);
      continue;
    }

    const keyValues = keys as Record<string, unknown>;
    for (const [key, value] of Object.entries(keyValues)) {
      // Check for common condition keys
      const baseKey = key.split('/')[0];
      if (!COMMON_CONDITION_KEYS.some(k => k === baseKey || key.startsWith(baseKey))) {
        info.push(`${stmtPrefix}: Using condition key "${key}"`);
      }

      // Validate region values
      if (key === 'aws:RequestedRegion') {
        const regions = Array.isArray(value) ? value : [value];
        for (const region of regions) {
          if (typeof region === 'string' && !AWS_REGIONS.includes(region)) {
            warnings.push(`${stmtPrefix}: Region "${region}" may not be a valid AWS region`);
          }
        }
      }

      // Check for empty values
      if (value === '' || (Array.isArray(value) && value.length === 0)) {
        errors.push(`${stmtPrefix}: Condition key "${key}" has empty value`);
      }
    }
  }
}

function validateResource(resource: unknown, stmtPrefix: string, errors: string[], warnings: string[]): void {
  const resources = Array.isArray(resource) ? resource : [resource];
  
  for (const res of resources) {
    if (typeof res !== 'string') {
      errors.push(`${stmtPrefix}: Resource must be a string or array of strings`);
      continue;
    }

    if (res === '*') continue; // Wildcard is valid

    // Validate ARN format
    if (!res.startsWith('arn:')) {
      warnings.push(`${stmtPrefix}: Resource "${res}" should be an ARN or "*"`);
    } else {
      const arnParts = res.split(':');
      if (arnParts.length < 6) {
        errors.push(`${stmtPrefix}: Invalid ARN format: "${res}"`);
      }
    }
  }
}

function calculateSecurityScore(policy: Record<string, unknown>, statements: Record<string, unknown>[]): number {
  let score = 100;
  
  // Deduct for Allow statements (SCPs should use Deny)
  const allowCount = statements.filter(s => s.Effect === 'Allow').length;
  score -= allowCount * 15;

  // Deduct for missing Sids
  const missingSids = statements.filter(s => !s.Sid).length;
  score -= missingSids * 5;

  // Deduct for overly broad actions
  for (const stmt of statements) {
    const actions = Array.isArray(stmt.Action) ? stmt.Action : [stmt.Action];
    if (actions.includes('*')) {
      score -= 10;
    }
  }

  // Deduct for missing conditions on deny statements
  const denyWithoutCondition = statements.filter(s => s.Effect === 'Deny' && !s.Condition).length;
  score -= denyWithoutCondition * 3;

  // Bonus for using NotAction (shows sophistication)
  const hasNotAction = statements.some(s => s.NotAction);
  if (hasNotAction) score += 5;

  // Bonus for protecting high-risk services
  for (const stmt of statements) {
    if (stmt.Effect === 'Deny') {
      const actions = Array.isArray(stmt.Action) ? stmt.Action : (stmt.Action ? [stmt.Action] : []);
      for (const action of actions) {
        if (typeof action === 'string') {
          const service = action.split(':')[0];
          if (HIGH_RISK_SERVICES.includes(service)) {
            score += 2;
          }
        }
      }
    }
  }

  return Math.max(0, Math.min(100, score));
}

function generateSuggestions(statements: Record<string, unknown>[]): string[] {
  const suggestions: string[] = [];

  // Check for region restrictions
  const hasRegionRestriction = statements.some(s => {
    const cond = s.Condition as Record<string, Record<string, unknown>> | undefined;
    return cond && Object.values(cond).some(v => v && v['aws:RequestedRegion']);
  });
  if (!hasRegionRestriction) {
    suggestions.push('Consider adding region restrictions to limit where resources can be created');
  }

  // Check for root user protection
  const hasRootProtection = statements.some(s => {
    const cond = s.Condition as Record<string, Record<string, unknown>> | undefined;
    if (!cond) return false;
    return JSON.stringify(cond).includes('root');
  });
  if (!hasRootProtection) {
    suggestions.push('Consider adding protection against root user actions');
  }

  // Check for CloudTrail protection
  const hasCloudTrailProtection = statements.some(s => {
    const actions = Array.isArray(s.Action) ? s.Action : [s.Action];
    return actions.some((a: unknown) => typeof a === 'string' && a.includes('cloudtrail'));
  });
  if (!hasCloudTrailProtection) {
    suggestions.push('Consider protecting CloudTrail from being disabled or deleted');
  }

  // Check for high-risk service restrictions
  const restrictedServices = new Set<string>();
  for (const stmt of statements) {
    if (stmt.Effect === 'Deny') {
      const actions = Array.isArray(stmt.Action) ? stmt.Action : (stmt.Action ? [stmt.Action] : []);
      for (const action of actions) {
        if (typeof action === 'string') {
          restrictedServices.add(action.split(':')[0]);
        }
      }
    }
  }
  
  const unrestricted = HIGH_RISK_SERVICES.filter(s => !restrictedServices.has(s));
  if (unrestricted.length > 0 && unrestricted.length <= 5) {
    suggestions.push(`Consider restricting these high-risk services: ${unrestricted.slice(0, 3).join(', ')}`);
  }

  // Check for MFA requirements
  const hasMFARequirement = statements.some(s => {
    const cond = s.Condition as Record<string, Record<string, unknown>> | undefined;
    return cond && JSON.stringify(cond).includes('MultiFactorAuth');
  });
  if (!hasMFARequirement) {
    suggestions.push('Consider requiring MFA for sensitive operations');
  }

  return suggestions.slice(0, 5); // Limit to 5 suggestions
}

function validateSCP(policy: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const info: string[] = [];
  let securityScore = 0;
  let suggestions: string[] = [];

  // Check if it's an object
  if (!policy || typeof policy !== 'object') {
    errors.push('Policy must be a JSON object');
    return { valid: false, errors, warnings, info, securityScore: 0, suggestions: [] };
  }

  const p = policy as Record<string, unknown>;

  // Check for unexpected top-level fields
  const validTopLevelFields = ['Version', 'Id', 'Statement'];
  for (const key of Object.keys(p)) {
    if (!validTopLevelFields.includes(key)) {
      warnings.push(`Unexpected top-level field: "${key}"`);
    }
  }

  // Check Version
  if (!p.Version) {
    errors.push('Missing required field: Version');
  } else if (p.Version !== '2012-10-17') {
    if (p.Version === '2008-10-17') {
      warnings.push('Version "2008-10-17" is outdated. Use "2012-10-17"');
    } else {
      errors.push(`Invalid Version: "${p.Version}". Must be "2012-10-17"`);
    }
  }

  // Check Id (optional but validate if present)
  if (p.Id !== undefined && typeof p.Id !== 'string') {
    errors.push('Id must be a string');
  }

  // Check Statement
  if (!p.Statement) {
    errors.push('Missing required field: Statement');
    return { valid: false, errors, warnings, info, securityScore: 0, suggestions: [] };
  }
  
  if (!Array.isArray(p.Statement)) {
    errors.push('Statement must be an array');
    return { valid: false, errors, warnings, info, securityScore: 0, suggestions: [] };
  }

  const statements = p.Statement as Record<string, unknown>[];
  
  if (statements.length === 0) {
    errors.push('Statement array cannot be empty');
    return { valid: false, errors, warnings, info, securityScore: 0, suggestions: [] };
  }

  // Check policy size (SCP limit is 5120 bytes)
  const policySize = JSON.stringify(policy).length;
  if (policySize > 5120) {
    errors.push(`Policy size (${policySize} bytes) exceeds SCP limit of 5120 bytes`);
  } else if (policySize > 4000) {
    warnings.push(`Policy size (${policySize} bytes) is approaching SCP limit of 5120 bytes`);
  }
  info.push(`Policy size: ${policySize} bytes (limit: 5120)`);

  // Track Sids for uniqueness
  const sids = new Set<string>();

  statements.forEach((stmt, index) => {
    const stmtPrefix = `Statement[${index}]`;
    const validStatementFields = ['Sid', 'Effect', 'Principal', 'NotPrincipal', 'Action', 'NotAction', 'Resource', 'NotResource', 'Condition'];

    // Check for unexpected fields
    for (const key of Object.keys(stmt)) {
      if (!validStatementFields.includes(key)) {
        warnings.push(`${stmtPrefix}: Unexpected field "${key}"`);
      }
    }

    // Check Sid
    if (stmt.Sid) {
      if (typeof stmt.Sid !== 'string') {
        errors.push(`${stmtPrefix}: Sid must be a string`);
      } else {
        if (sids.has(stmt.Sid)) {
          errors.push(`${stmtPrefix}: Duplicate Sid "${stmt.Sid}"`);
        }
        sids.add(stmt.Sid);
        
        // Check Sid format
        if (!stmt.Sid.match(/^[A-Za-z0-9]+$/)) {
          warnings.push(`${stmtPrefix}: Sid should contain only alphanumeric characters`);
        }
      }
    } else {
      warnings.push(`${stmtPrefix}: Consider adding a Sid for better readability`);
    }

    // Check Effect
    if (!stmt.Effect) {
      errors.push(`${stmtPrefix}: Missing required field: Effect`);
    } else if (stmt.Effect !== 'Allow' && stmt.Effect !== 'Deny') {
      errors.push(`${stmtPrefix}: Effect must be "Allow" or "Deny"`);
    } else if (stmt.Effect === 'Allow') {
      warnings.push(`${stmtPrefix}: SCPs typically use Deny statements. Allow in SCPs only limits the maximum permissions.`);
    }

    // Check Principal (SCPs should not have Principal)
    if (stmt.Principal !== undefined) {
      warnings.push(`${stmtPrefix}: SCPs should not include Principal. SCPs apply to all principals in the account.`);
    }
    if (stmt.NotPrincipal !== undefined) {
      warnings.push(`${stmtPrefix}: SCPs should not include NotPrincipal.`);
    }

    // Check Action/NotAction
    const hasAction = stmt.Action !== undefined;
    const hasNotAction = stmt.NotAction !== undefined;
    
    if (!hasAction && !hasNotAction) {
      errors.push(`${stmtPrefix}: Must have either Action or NotAction`);
    } else if (hasAction && hasNotAction) {
      errors.push(`${stmtPrefix}: Cannot have both Action and NotAction`);
    } else {
      const actionField = hasAction ? 'Action' : 'NotAction';
      const actions = Array.isArray(stmt[actionField]) ? stmt[actionField] : [stmt[actionField]];
      
      if (actions.length === 0) {
        errors.push(`${stmtPrefix}: ${actionField} cannot be empty`);
      }
      
      for (const action of actions) {
        if (typeof action !== 'string') {
          errors.push(`${stmtPrefix}: ${actionField} must be a string or array of strings`);
        } else {
          validateAction(action, stmtPrefix, errors, warnings);
        }
      }

      // Info about NotAction usage
      if (hasNotAction) {
        info.push(`${stmtPrefix}: Uses NotAction - denies all actions EXCEPT those listed`);
      }
    }

    // Check Resource/NotResource
    const hasResource = stmt.Resource !== undefined;
    const hasNotResource = stmt.NotResource !== undefined;
    
    if (!hasResource && !hasNotResource) {
      errors.push(`${stmtPrefix}: Must have either Resource or NotResource`);
    } else if (hasResource && hasNotResource) {
      errors.push(`${stmtPrefix}: Cannot have both Resource and NotResource`);
    } else {
      const resourceField = hasResource ? 'Resource' : 'NotResource';
      validateResource(stmt[resourceField], stmtPrefix, errors, warnings);
      
      // SCP best practice: Resource should typically be "*"
      const resources = Array.isArray(stmt[resourceField]) ? stmt[resourceField] : [stmt[resourceField]];
      if (!resources.includes('*') && stmt.Effect === 'Deny') {
        info.push(`${stmtPrefix}: Consider using Resource: "*" for Deny statements in SCPs`);
      }
    }

    // Check Condition
    if (stmt.Condition !== undefined) {
      validateCondition(stmt.Condition, stmtPrefix, errors, warnings, info);
    }
  });

  // Calculate security score and generate suggestions
  if (errors.length === 0) {
    securityScore = calculateSecurityScore(p, statements);
    suggestions = generateSuggestions(statements);
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    info,
    securityScore,
    suggestions,
  };
}

// SCP Simulation types and functions
interface TestCase {
  action: string;
  resource?: string;
  region?: string;
  conditions?: Record<string, string>;
  description?: string;
}

interface SimulationResult {
  testCase: TestCase;
  decision: 'ALLOW' | 'DENY' | 'IMPLICIT_DENY';
  matchedStatement?: string;
  reason: string;
}

function matchesAction(stmtActions: string | string[], testAction: string): boolean {
  const actions = Array.isArray(stmtActions) ? stmtActions : [stmtActions];
  const [testService, testOp] = testAction.split(':');
  
  for (const action of actions) {
    if (action === '*') return true;
    const [service, op] = action.split(':');
    
    // Service match
    if (service !== '*' && service.toLowerCase() !== testService.toLowerCase()) continue;
    
    // Operation match with wildcard support
    if (op === '*') return true;
    if (op.includes('*')) {
      const regex = new RegExp('^' + op.replace(/\*/g, '.*') + '$', 'i');
      if (regex.test(testOp)) return true;
    } else if (op.toLowerCase() === testOp.toLowerCase()) {
      return true;
    }
  }
  return false;
}

function matchesResource(stmtResources: string | string[], testResource: string): boolean {
  const resources = Array.isArray(stmtResources) ? stmtResources : [stmtResources];
  
  for (const resource of resources) {
    if (resource === '*') return true;
    if (resource.includes('*')) {
      const regex = new RegExp('^' + resource.replace(/\*/g, '.*') + '$');
      if (regex.test(testResource)) return true;
    } else if (resource === testResource) {
      return true;
    }
  }
  return false;
}

function evaluateCondition(condition: Record<string, Record<string, unknown>>, testCase: TestCase): boolean {
  for (const [operator, keys] of Object.entries(condition)) {
    for (const [key, value] of Object.entries(keys)) {
      const values = Array.isArray(value) ? value : [value];
      
      // Get test value based on condition key
      let testValue: string | undefined;
      if (key === 'aws:RequestedRegion') {
        testValue = testCase.region;
      } else if (key.startsWith('ec2:InstanceType')) {
        testValue = testCase.conditions?.instanceType;
      } else if (testCase.conditions) {
        testValue = testCase.conditions[key];
      }

      if (!testValue) continue; // Can't evaluate without test value

      // Evaluate based on operator
      switch (operator) {
        case 'StringEquals':
          if (!values.includes(testValue)) return false;
          break;
        case 'StringNotEquals':
          if (values.includes(testValue)) return false;
          break;
        case 'StringLike':
          const matchesLike = values.some(v => {
            if (typeof v !== 'string') return false;
            const regex = new RegExp('^' + v.replace(/\*/g, '.*') + '$');
            return regex.test(testValue!);
          });
          if (!matchesLike) return false;
          break;
        case 'StringNotLike':
          const matchesNotLike = values.some(v => {
            if (typeof v !== 'string') return false;
            const regex = new RegExp('^' + v.replace(/\*/g, '.*') + '$');
            return regex.test(testValue!);
          });
          if (matchesNotLike) return false;
          break;
      }
    }
  }
  return true;
}

function simulateSCP(policy: Record<string, unknown>, testCases: TestCase[]): SimulationResult[] {
  const results: SimulationResult[] = [];
  const statements = (policy.Statement || []) as Record<string, unknown>[];

  for (const testCase of testCases) {
    let decision: 'ALLOW' | 'DENY' | 'IMPLICIT_DENY' = 'IMPLICIT_DENY';
    let matchedStatement: string | undefined;
    let reason = 'No explicit allow or deny - implicit deny';

    for (const stmt of statements) {
      const effect = stmt.Effect as string;
      const hasAction = stmt.Action !== undefined;
      const hasNotAction = stmt.NotAction !== undefined;
      const actionField = hasAction ? stmt.Action : stmt.NotAction;
      
      // Check if action matches
      let actionMatches = matchesAction(actionField as string | string[], testCase.action);
      if (hasNotAction) actionMatches = !actionMatches;

      if (!actionMatches) continue;

      // Check resource
      const hasResource = stmt.Resource !== undefined;
      const resourceField = hasResource ? stmt.Resource : stmt.NotResource;
      const testResource = testCase.resource || '*';
      let resourceMatches = matchesResource(resourceField as string | string[], testResource);
      if (!hasResource && stmt.NotResource) resourceMatches = !resourceMatches;

      if (!resourceMatches) continue;

      // Check conditions
      if (stmt.Condition) {
        const conditionMatches = evaluateCondition(
          stmt.Condition as Record<string, Record<string, unknown>>,
          testCase
        );
        if (!conditionMatches) continue;
      }

      // Statement matches
      matchedStatement = (stmt.Sid as string) || `Statement ${statements.indexOf(stmt)}`;
      
      if (effect === 'Deny') {
        decision = 'DENY';
        reason = `Explicitly denied by ${matchedStatement}`;
        break; // Deny takes precedence
      } else if (effect === 'Allow') {
        decision = 'ALLOW';
        reason = `Allowed by ${matchedStatement}`;
        // Continue checking for denies
      }
    }

    results.push({ testCase, decision, matchedStatement, reason });
  }

  return results;
}

function summarizeSimulation(results: SimulationResult[]): {
  total: number;
  allowed: number;
  denied: number;
  implicitDeny: number;
  byService: Record<string, { allowed: number; denied: number }>;
} {
  const summary = {
    total: results.length,
    allowed: 0,
    denied: 0,
    implicitDeny: 0,
    byService: {} as Record<string, { allowed: number; denied: number }>,
  };

  for (const result of results) {
    const service = result.testCase.action.split(':')[0];
    if (!summary.byService[service]) {
      summary.byService[service] = { allowed: 0, denied: 0 };
    }

    if (result.decision === 'ALLOW') {
      summary.allowed++;
      summary.byService[service].allowed++;
    } else {
      summary.denied++;
      summary.byService[service].denied++;
      if (result.decision === 'IMPLICIT_DENY') {
        summary.implicitDeny++;
      }
    }
  }

  return summary;
}

function getDefaultTestCases(): TestCase[] {
  return [
    // EC2 actions
    { action: 'ec2:RunInstances', region: 'us-east-1', conditions: { instanceType: 't3.micro' }, description: 'Launch t3.micro in us-east-1' },
    { action: 'ec2:RunInstances', region: 'ap-south-1', conditions: { instanceType: 't3.micro' }, description: 'Launch t3.micro in ap-south-1' },
    { action: 'ec2:RunInstances', region: 'ap-south-1', conditions: { instanceType: 'm5.large' }, description: 'Launch m5.large in ap-south-1' },
    { action: 'ec2:DescribeInstances', region: 'ap-south-1', description: 'Describe EC2 instances' },
    { action: 'ec2:TerminateInstances', region: 'ap-south-1', description: 'Terminate EC2 instances' },
    { action: 'ec2:CreateVpc', region: 'ap-south-1', description: 'Create VPC' },
    
    // S3 actions
    { action: 's3:CreateBucket', region: 'ap-south-1', description: 'Create S3 bucket' },
    { action: 's3:GetObject', description: 'Get S3 object' },
    { action: 's3:PutObject', description: 'Put S3 object' },
    
    // IAM actions
    { action: 'iam:CreateUser', description: 'Create IAM user' },
    { action: 'iam:CreateRole', description: 'Create IAM role' },
    { action: 'iam:AttachUserPolicy', description: 'Attach policy to user' },
    
    // Lambda actions
    { action: 'lambda:CreateFunction', region: 'ap-south-1', description: 'Create Lambda function' },
    { action: 'lambda:InvokeFunction', region: 'ap-south-1', description: 'Invoke Lambda function' },
    
    // RDS actions
    { action: 'rds:CreateDBInstance', region: 'ap-south-1', description: 'Create RDS instance' },
    
    // DynamoDB actions
    { action: 'dynamodb:CreateTable', region: 'ap-south-1', description: 'Create DynamoDB table' },
    
    // Organizations (high-risk)
    { action: 'organizations:CreateAccount', description: 'Create AWS account' },
    { action: 'organizations:LeaveOrganization', description: 'Leave organization' },
    
    // CloudTrail (security)
    { action: 'cloudtrail:DeleteTrail', description: 'Delete CloudTrail' },
    { action: 'cloudtrail:StopLogging', description: 'Stop CloudTrail logging' },
  ];
}

// Helper to get example prompts
function getExamplePrompts(): { category: string; prompts: string[] }[] {
  return [
    {
      category: 'Region Restrictions',
      prompts: [
        'Restrict all resources to us-east-1 and us-west-2 regions only',
        'Allow only EU regions (eu-west-1, eu-central-1) for GDPR compliance',
        'Deny all actions outside of approved regions except for global services',
      ],
    },
    {
      category: 'Cost Control',
      prompts: [
        'Prevent launching EC2 instances larger than t3.large',
        'Deny creation of expensive resources like p4d or inf1 instances',
        'Block provisioned capacity for DynamoDB tables',
      ],
    },
    {
      category: 'Security',
      prompts: [
        'Prevent disabling CloudTrail or deleting logs',
        'Deny all actions by root user',
        'Require MFA for sensitive operations like IAM changes',
        'Prevent public S3 buckets and objects',
      ],
    },
    {
      category: 'Network',
      prompts: [
        'Prevent creating VPC peering connections or Transit Gateway attachments',
        'Deny Direct Connect and VPN gateway creation',
        'Block internet gateway creation except in approved VPCs',
      ],
    },
    {
      category: 'Service Restrictions',
      prompts: [
        'Block access to AWS Organizations and Account management',
        'Deny all marketplace subscriptions',
        'Restrict access to only compute, storage, and database services',
      ],
    },
  ];
}

export async function handler(
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> {
  const path = event.path;
  const method = event.httpMethod;

  try {
    // POST /admin/scp-templates/generate - Generate SCP from prompt
    if (method === 'POST' && path === '/admin/scp-templates/generate') {
      const body = JSON.parse(event.body || '{}');
      if (!body.prompt) {
        return response(400, { error: 'prompt is required' });
      }

      // Extract options from request
      const options = {
        includeExamples: body.includeExamples,
        strictMode: body.strictMode,
        targetRegions: body.targetRegions,
      };

      const result = await generateSCP(body.prompt, options);
      const validation = validateSCP(result.policy);

      return response(200, {
        policy: result.policy,
        explanation: result.explanation,
        recommendations: result.recommendations,
        validation,
      });
    }

    // POST /admin/scp-templates/validate - Validate SCP JSON
    if (method === 'POST' && path === '/admin/scp-templates/validate') {
      const body = JSON.parse(event.body || '{}');
      if (!body.policy) {
        return response(400, { error: 'policy is required' });
      }

      // Support both string and object input
      let policyObj = body.policy;
      if (typeof body.policy === 'string') {
        try {
          policyObj = JSON.parse(body.policy);
        } catch {
          return response(400, { 
            validation: {
              valid: false,
              errors: ['Invalid JSON: ' + (body.policy.substring(0, 100))],
              warnings: [],
              info: [],
              securityScore: 0,
              suggestions: [],
            }
          });
        }
      }

      const validation = validateSCP(policyObj);
      return response(200, { validation });
    }

    // GET /admin/scp-templates/examples - Get example prompts
    if (method === 'GET' && path === '/admin/scp-templates/examples') {
      return response(200, { examples: getExamplePrompts() });
    }

    // GET /admin/scp-templates/services - Get list of AWS services
    if (method === 'GET' && path === '/admin/scp-templates/services') {
      return response(200, { 
        services: AWS_SERVICES,
        highRisk: HIGH_RISK_SERVICES,
        expensive: EXPENSIVE_SERVICES,
        regions: AWS_REGIONS,
      });
    }

    // POST /admin/scp-templates/simulate - Simulate SCP against test actions
    if (method === 'POST' && path === '/admin/scp-templates/simulate') {
      const body = JSON.parse(event.body || '{}');
      if (!body.policy) {
        return response(400, { error: 'policy is required' });
      }

      let policyObj = body.policy;
      if (typeof body.policy === 'string') {
        try {
          policyObj = JSON.parse(body.policy);
        } catch {
          return response(400, { error: 'Invalid policy JSON' });
        }
      }

      const testCases = body.testCases || getDefaultTestCases();
      const results = simulateSCP(policyObj, testCases);
      return response(200, { results, summary: summarizeSimulation(results) });
    }

    return response(404, { error: 'Not found' });

  } catch (error) {
    console.error('SCP AI handler error:', error);
    return response(500, { error: error instanceof Error ? error.message : 'Internal server error' });
  }
}
