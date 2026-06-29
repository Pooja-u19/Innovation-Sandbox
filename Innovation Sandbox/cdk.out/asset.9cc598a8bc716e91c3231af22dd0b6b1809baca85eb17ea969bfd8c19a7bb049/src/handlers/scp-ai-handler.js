"use strict";
/**
 * Lambda handler for AI-powered SCP generation using Amazon Bedrock
 *
 * Endpoints:
 * - POST /admin/scp-templates/generate - Generate SCP from prompt
 * - POST /admin/scp-templates/validate - Validate SCP JSON
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.handler = handler;
const client_bedrock_runtime_1 = require("@aws-sdk/client-bedrock-runtime");
const bedrock = new client_bedrock_runtime_1.BedrockRuntimeClient({ region: process.env.AWS_REGION || 'us-east-1' });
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
function extractJSON(text) {
    // Remove markdown code blocks if present
    let cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
    // Try direct parse first
    try {
        return JSON.parse(cleaned);
    }
    catch {
        // Continue with extraction
    }
    // Find the first { and try to find its matching }
    const start = cleaned.indexOf('{');
    if (start === -1)
        return null;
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
            if (char === '{')
                depth++;
            if (char === '}') {
                depth--;
                if (depth === 0) {
                    const jsonStr = cleaned.substring(start, i + 1);
                    try {
                        return JSON.parse(jsonStr);
                    }
                    catch {
                        return null;
                    }
                }
            }
        }
    }
    return null;
}
async function generateSCP(prompt, options) {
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
        const command = new client_bedrock_runtime_1.InvokeModelCommand({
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
        const parsed = extractJSON(content);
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
    }
    catch (error) {
        console.error('Bedrock error:', error);
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        throw new Error(`Failed to generate SCP: ${errorMessage}`);
    }
}
function validateAction(action, stmtPrefix, errors, warnings) {
    if (action === '*')
        return; // Wildcard is valid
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
function validateCondition(condition, stmtPrefix, errors, warnings, info) {
    if (!condition || typeof condition !== 'object') {
        errors.push(`${stmtPrefix}: Condition must be an object`);
        return;
    }
    const cond = condition;
    for (const [operator, keys] of Object.entries(cond)) {
        // Validate operator
        if (!CONDITION_OPERATORS.includes(operator)) {
            warnings.push(`${stmtPrefix}: Condition operator "${operator}" may not be valid`);
        }
        if (!keys || typeof keys !== 'object') {
            errors.push(`${stmtPrefix}: Condition operator "${operator}" must have key-value pairs`);
            continue;
        }
        const keyValues = keys;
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
function validateResource(resource, stmtPrefix, errors, warnings) {
    const resources = Array.isArray(resource) ? resource : [resource];
    for (const res of resources) {
        if (typeof res !== 'string') {
            errors.push(`${stmtPrefix}: Resource must be a string or array of strings`);
            continue;
        }
        if (res === '*')
            continue; // Wildcard is valid
        // Validate ARN format
        if (!res.startsWith('arn:')) {
            warnings.push(`${stmtPrefix}: Resource "${res}" should be an ARN or "*"`);
        }
        else {
            const arnParts = res.split(':');
            if (arnParts.length < 6) {
                errors.push(`${stmtPrefix}: Invalid ARN format: "${res}"`);
            }
        }
    }
}
function calculateSecurityScore(policy, statements) {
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
    if (hasNotAction)
        score += 5;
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
function generateSuggestions(statements) {
    const suggestions = [];
    // Check for region restrictions
    const hasRegionRestriction = statements.some(s => {
        const cond = s.Condition;
        return cond && Object.values(cond).some(v => v && v['aws:RequestedRegion']);
    });
    if (!hasRegionRestriction) {
        suggestions.push('Consider adding region restrictions to limit where resources can be created');
    }
    // Check for root user protection
    const hasRootProtection = statements.some(s => {
        const cond = s.Condition;
        if (!cond)
            return false;
        return JSON.stringify(cond).includes('root');
    });
    if (!hasRootProtection) {
        suggestions.push('Consider adding protection against root user actions');
    }
    // Check for CloudTrail protection
    const hasCloudTrailProtection = statements.some(s => {
        const actions = Array.isArray(s.Action) ? s.Action : [s.Action];
        return actions.some((a) => typeof a === 'string' && a.includes('cloudtrail'));
    });
    if (!hasCloudTrailProtection) {
        suggestions.push('Consider protecting CloudTrail from being disabled or deleted');
    }
    // Check for high-risk service restrictions
    const restrictedServices = new Set();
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
        const cond = s.Condition;
        return cond && JSON.stringify(cond).includes('MultiFactorAuth');
    });
    if (!hasMFARequirement) {
        suggestions.push('Consider requiring MFA for sensitive operations');
    }
    return suggestions.slice(0, 5); // Limit to 5 suggestions
}
function validateSCP(policy) {
    const errors = [];
    const warnings = [];
    const info = [];
    let securityScore = 0;
    let suggestions = [];
    // Check if it's an object
    if (!policy || typeof policy !== 'object') {
        errors.push('Policy must be a JSON object');
        return { valid: false, errors, warnings, info, securityScore: 0, suggestions: [] };
    }
    const p = policy;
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
    }
    else if (p.Version !== '2012-10-17') {
        if (p.Version === '2008-10-17') {
            warnings.push('Version "2008-10-17" is outdated. Use "2012-10-17"');
        }
        else {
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
    const statements = p.Statement;
    if (statements.length === 0) {
        errors.push('Statement array cannot be empty');
        return { valid: false, errors, warnings, info, securityScore: 0, suggestions: [] };
    }
    // Check policy size (SCP limit is 5120 bytes)
    const policySize = JSON.stringify(policy).length;
    if (policySize > 5120) {
        errors.push(`Policy size (${policySize} bytes) exceeds SCP limit of 5120 bytes`);
    }
    else if (policySize > 4000) {
        warnings.push(`Policy size (${policySize} bytes) is approaching SCP limit of 5120 bytes`);
    }
    info.push(`Policy size: ${policySize} bytes (limit: 5120)`);
    // Track Sids for uniqueness
    const sids = new Set();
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
            }
            else {
                if (sids.has(stmt.Sid)) {
                    errors.push(`${stmtPrefix}: Duplicate Sid "${stmt.Sid}"`);
                }
                sids.add(stmt.Sid);
                // Check Sid format
                if (!stmt.Sid.match(/^[A-Za-z0-9]+$/)) {
                    warnings.push(`${stmtPrefix}: Sid should contain only alphanumeric characters`);
                }
            }
        }
        else {
            warnings.push(`${stmtPrefix}: Consider adding a Sid for better readability`);
        }
        // Check Effect
        if (!stmt.Effect) {
            errors.push(`${stmtPrefix}: Missing required field: Effect`);
        }
        else if (stmt.Effect !== 'Allow' && stmt.Effect !== 'Deny') {
            errors.push(`${stmtPrefix}: Effect must be "Allow" or "Deny"`);
        }
        else if (stmt.Effect === 'Allow') {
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
        }
        else if (hasAction && hasNotAction) {
            errors.push(`${stmtPrefix}: Cannot have both Action and NotAction`);
        }
        else {
            const actionField = hasAction ? 'Action' : 'NotAction';
            const actions = Array.isArray(stmt[actionField]) ? stmt[actionField] : [stmt[actionField]];
            if (actions.length === 0) {
                errors.push(`${stmtPrefix}: ${actionField} cannot be empty`);
            }
            for (const action of actions) {
                if (typeof action !== 'string') {
                    errors.push(`${stmtPrefix}: ${actionField} must be a string or array of strings`);
                }
                else {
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
        }
        else if (hasResource && hasNotResource) {
            errors.push(`${stmtPrefix}: Cannot have both Resource and NotResource`);
        }
        else {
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
function matchesAction(stmtActions, testAction) {
    const actions = Array.isArray(stmtActions) ? stmtActions : [stmtActions];
    const [testService, testOp] = testAction.split(':');
    for (const action of actions) {
        if (action === '*')
            return true;
        const [service, op] = action.split(':');
        // Service match
        if (service !== '*' && service.toLowerCase() !== testService.toLowerCase())
            continue;
        // Operation match with wildcard support
        if (op === '*')
            return true;
        if (op.includes('*')) {
            const regex = new RegExp('^' + op.replace(/\*/g, '.*') + '$', 'i');
            if (regex.test(testOp))
                return true;
        }
        else if (op.toLowerCase() === testOp.toLowerCase()) {
            return true;
        }
    }
    return false;
}
function matchesResource(stmtResources, testResource) {
    const resources = Array.isArray(stmtResources) ? stmtResources : [stmtResources];
    for (const resource of resources) {
        if (resource === '*')
            return true;
        if (resource.includes('*')) {
            const regex = new RegExp('^' + resource.replace(/\*/g, '.*') + '$');
            if (regex.test(testResource))
                return true;
        }
        else if (resource === testResource) {
            return true;
        }
    }
    return false;
}
function evaluateCondition(condition, testCase) {
    for (const [operator, keys] of Object.entries(condition)) {
        for (const [key, value] of Object.entries(keys)) {
            const values = Array.isArray(value) ? value : [value];
            // Get test value based on condition key
            let testValue;
            if (key === 'aws:RequestedRegion') {
                testValue = testCase.region;
            }
            else if (key.startsWith('ec2:InstanceType')) {
                testValue = testCase.conditions?.instanceType;
            }
            else if (testCase.conditions) {
                testValue = testCase.conditions[key];
            }
            if (!testValue)
                continue; // Can't evaluate without test value
            // Evaluate based on operator
            switch (operator) {
                case 'StringEquals':
                    if (!values.includes(testValue))
                        return false;
                    break;
                case 'StringNotEquals':
                    if (values.includes(testValue))
                        return false;
                    break;
                case 'StringLike':
                    const matchesLike = values.some(v => {
                        if (typeof v !== 'string')
                            return false;
                        const regex = new RegExp('^' + v.replace(/\*/g, '.*') + '$');
                        return regex.test(testValue);
                    });
                    if (!matchesLike)
                        return false;
                    break;
                case 'StringNotLike':
                    const matchesNotLike = values.some(v => {
                        if (typeof v !== 'string')
                            return false;
                        const regex = new RegExp('^' + v.replace(/\*/g, '.*') + '$');
                        return regex.test(testValue);
                    });
                    if (matchesNotLike)
                        return false;
                    break;
            }
        }
    }
    return true;
}
function simulateSCP(policy, testCases) {
    const results = [];
    const statements = (policy.Statement || []);
    for (const testCase of testCases) {
        let decision = 'IMPLICIT_DENY';
        let matchedStatement;
        let reason = 'No explicit allow or deny - implicit deny';
        for (const stmt of statements) {
            const effect = stmt.Effect;
            const hasAction = stmt.Action !== undefined;
            const hasNotAction = stmt.NotAction !== undefined;
            const actionField = hasAction ? stmt.Action : stmt.NotAction;
            // Check if action matches
            let actionMatches = matchesAction(actionField, testCase.action);
            if (hasNotAction)
                actionMatches = !actionMatches;
            if (!actionMatches)
                continue;
            // Check resource
            const hasResource = stmt.Resource !== undefined;
            const resourceField = hasResource ? stmt.Resource : stmt.NotResource;
            const testResource = testCase.resource || '*';
            let resourceMatches = matchesResource(resourceField, testResource);
            if (!hasResource && stmt.NotResource)
                resourceMatches = !resourceMatches;
            if (!resourceMatches)
                continue;
            // Check conditions
            if (stmt.Condition) {
                const conditionMatches = evaluateCondition(stmt.Condition, testCase);
                if (!conditionMatches)
                    continue;
            }
            // Statement matches
            matchedStatement = stmt.Sid || `Statement ${statements.indexOf(stmt)}`;
            if (effect === 'Deny') {
                decision = 'DENY';
                reason = `Explicitly denied by ${matchedStatement}`;
                break; // Deny takes precedence
            }
            else if (effect === 'Allow') {
                decision = 'ALLOW';
                reason = `Allowed by ${matchedStatement}`;
                // Continue checking for denies
            }
        }
        results.push({ testCase, decision, matchedStatement, reason });
    }
    return results;
}
function summarizeSimulation(results) {
    const summary = {
        total: results.length,
        allowed: 0,
        denied: 0,
        implicitDeny: 0,
        byService: {},
    };
    for (const result of results) {
        const service = result.testCase.action.split(':')[0];
        if (!summary.byService[service]) {
            summary.byService[service] = { allowed: 0, denied: 0 };
        }
        if (result.decision === 'ALLOW') {
            summary.allowed++;
            summary.byService[service].allowed++;
        }
        else {
            summary.denied++;
            summary.byService[service].denied++;
            if (result.decision === 'IMPLICIT_DENY') {
                summary.implicitDeny++;
            }
        }
    }
    return summary;
}
function getDefaultTestCases() {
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
function getExamplePrompts() {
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
async function handler(event, context) {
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
                }
                catch {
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
                }
                catch {
                    return response(400, { error: 'Invalid policy JSON' });
                }
            }
            const testCases = body.testCases || getDefaultTestCases();
            const results = simulateSCP(policyObj, testCases);
            return response(200, { results, summary: summarizeSimulation(results) });
        }
        return response(404, { error: 'Not found' });
    }
    catch (error) {
        console.error('SCP AI handler error:', error);
        return response(500, { error: error instanceof Error ? error.message : 'Internal server error' });
    }
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoic2NwLWFpLWhhbmRsZXIuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi9zcmMvaGFuZGxlcnMvc2NwLWFpLWhhbmRsZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7Ozs7R0FNRzs7QUEwL0JILDBCQXlHQztBQWhtQ0QsNEVBQTJGO0FBRTNGLE1BQU0sT0FBTyxHQUFHLElBQUksNkNBQW9CLENBQUMsRUFBRSxNQUFNLEVBQUUsT0FBTyxDQUFDLEdBQUcsQ0FBQyxVQUFVLElBQUksV0FBVyxFQUFFLENBQUMsQ0FBQztBQUU1RixTQUFTLFFBQVEsQ0FBQyxVQUFrQixFQUFFLElBQWE7SUFDakQsT0FBTztRQUNMLFVBQVU7UUFDVixPQUFPLEVBQUU7WUFDUCxjQUFjLEVBQUUsa0JBQWtCO1lBQ2xDLDZCQUE2QixFQUFFLEdBQUc7U0FDbkM7UUFDRCxJQUFJLEVBQUUsSUFBSSxDQUFDLFNBQVMsQ0FBQyxJQUFJLENBQUM7S0FDM0IsQ0FBQztBQUNKLENBQUM7QUFFRCxvREFBb0Q7QUFDcEQsTUFBTSxZQUFZLEdBQUc7SUFDbkIsS0FBSyxFQUFFLGlCQUFpQixFQUFFLFNBQVMsRUFBRSxLQUFLLEVBQUUsU0FBUyxFQUFFLFNBQVMsRUFBRSxTQUFTLEVBQUUsZ0JBQWdCO0lBQzdGLFlBQVksRUFBRSxXQUFXLEVBQUUsU0FBUyxFQUFFLHlCQUF5QixFQUFFLHFCQUFxQjtJQUN0RixTQUFTLEVBQUUsV0FBVyxFQUFFLFdBQVcsRUFBRSxTQUFTLEVBQUUsS0FBSyxFQUFFLFFBQVEsRUFBRSxjQUFjO0lBQy9FLGFBQWEsRUFBRSxtQkFBbUIsRUFBRSxRQUFRLEVBQUUsT0FBTyxFQUFFLFNBQVMsRUFBRSxrQkFBa0I7SUFDcEYsUUFBUSxFQUFFLFNBQVMsRUFBRSxJQUFJLEVBQUUsT0FBTyxFQUFFLFFBQVEsRUFBRSxnQkFBZ0IsRUFBRSxZQUFZLEVBQUUsVUFBVTtJQUN4RixhQUFhLEVBQUUsWUFBWSxFQUFFLFlBQVksRUFBRSxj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T0FBTyxFQUFFLG1CQUFtQixDQUFDLE9BQU8sQ0FBQyxFQUFFLENBQUMsQ0FBQztRQUMzRSxDQUFDO1FBRUQsT0FBTyxRQUFRLENBQUMsR0FBRyxFQUFFLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxDQUFDLENBQUM7SUFFL0MsQ0FBQztJQUFDLE9BQU8sS0FBSyxFQUFFLENBQUM7UUFDZixPQUFPLENBQUMsS0FBSyxDQUFDLHVCQUF1QixFQUFFLEtBQUssQ0FBQyxDQUFDO1FBQzlDLE9BQU8sUUFBUSxDQUFDLEdBQUcsRUFBRSxFQUFFLEtBQUssRUFBRSxLQUFLLFlBQVksS0FBSyxDQUFDLENBQUMsQ0FBQyxLQUFLLENBQUMsT0FBTyxDQUFDLENBQUMsQ0FBQyx1QkFBdUIsRUFBRSxDQUFDLENBQUM7SUFDcEcsQ0FBQztBQUNILENBQUMiLCJzb3VyY2VzQ29udGVudCI6WyIvKipcbiAqIExhbWJkYSBoYW5kbGVyIGZvciBBSS1wb3dlcmVkIFNDUCBnZW5lcmF0aW9uIHVzaW5nIEFtYXpvbiBCZWRyb2NrXG4gKiBcbiAqIEVuZHBvaW50czpcbiAqIC0gUE9TVCAvYWRtaW4vc2NwLXRlbXBsYXRlcy9nZW5lcmF0ZSAtIEdlbmVyYXRlIFNDUCBmcm9tIHByb21wdFxuICogLSBQT1NUIC9hZG1pbi9zY3AtdGVtcGxhdGVzL3ZhbGlkYXRlIC0gVmFsaWRhdGUgU0NQIEpTT05cbiAqL1xuXG5pbXBvcnQgeyBBUElHYXRld2F5UHJveHlFdmVudCwgQVBJR2F0ZXdheVByb3h5UmVzdWx0LCBDb250ZXh0IH0gZnJvbSAnYXdzLWxhbWJkYSc7XG5pbXBvcnQgeyBCZWRyb2NrUnVudGltZUNsaWVudCwgSW52b2tlTW9kZWxDb21tYW5kIH0gZnJvbSAnQGF3cy1zZGsvY2xpZW50LWJlZHJvY2stcnVudGltZSc7XG5cbmNvbnN0IGJlZHJvY2sgPSBuZXcgQmVkcm9ja1J1bnRpbWVDbGllbnQoeyByZWdpb246IHByb2Nlc3MuZW52LkFXU19SRUdJT04gfHwgJ3VzLWVhc3QtMScgfSk7XG5cbmZ1bmN0aW9uIHJlc3BvbnNlKHN0YXR1c0NvZGU6IG51bWJlciwgYm9keTogdW5rbm93bik6IEFQSUdhdGV3YXlQcm94eVJlc3VsdCB7XG4gIHJldHVybiB7XG4gICAgc3RhdHVzQ29kZSxcbiAgICBoZWFkZXJzOiB7XG4gICAgICAnQ29udGVudC1UeXBlJzogJ2FwcGxpY2F0aW9uL2pzb24nLFxuICAgICAgJ0FjY2Vzcy1Db250cm9sLUFsbG93LU9yaWdpbic6ICcqJyxcbiAgICB9LFxuICAgIGJvZHk6IEpTT04uc3RyaW5naWZ5KGJvZHkpLFxuICB9O1xufVxuXG4vLyBDb21wcmVoZW5zaXZlIGxpc3Qgb2YgQVdTIHNlcnZpY2VzIGZvciB2YWxpZGF0aW9uXG5jb25zdCBBV1NfU0VSVklDRVMgPSBbXG4gICdhNGInLCAnYWNjZXNzLWFuYWx5emVyJywgJ2FjY291bnQnLCAnYWNtJywgJ2FjbS1wY2EnLCAnYWlyZmxvdycsICdhbXBsaWZ5JywgJ2FtcGxpZnliYWNrZW5kJyxcbiAgJ2FwaWdhdGV3YXknLCAnYXBwY29uZmlnJywgJ2FwcGZsb3cnLCAnYXBwbGljYXRpb24tYXV0b3NjYWxpbmcnLCAnYXBwbGljYXRpb25pbnNpZ2h0cycsXG4gICdhcHBtZXNoJywgJ2FwcHJ1bm5lcicsICdhcHBzdHJlYW0nLCAnYXBwc3luYycsICdhcHMnLCAnYXRoZW5hJywgJ2F1ZGl0bWFuYWdlcicsXG4gICdhdXRvc2NhbGluZycsICdhdXRvc2NhbGluZy1wbGFucycsICdiYWNrdXAnLCAnYmF0Y2gnLCAnYmVkcm9jaycsICdiaWxsaW5nY29uZHVjdG9yJyxcbiAgJ2JyYWtldCcsICdidWRnZXRzJywgJ2NlJywgJ2NoaW1lJywgJ2Nsb3VkOScsICdjbG91ZGZvcm1hdGlvbicsICdjbG91ZGZyb250JywgJ2Nsb3VkaHNtJyxcbiAgJ2Nsb3Vkc2VhcmNoJywgJ2Nsb3VkdHJhaWwnLCAnY2xvdWR3YXRjaCcsICdjb2RlYXJ0aWZhY3QnLCAnY29kZWJ1aWxkJywgJ2NvZGVjb21taXQnLFxuICAnY29kZWRlcGxveScsICdjb2RlZ3VydScsICdjb2RlZ3VydS1wcm9maWxlcicsICdjb2RlZ3VydS1yZXZpZXdlcicsICdjb2RlcGlwZWxpbmUnLFxuICAnY29kZXN0YXInLCAnY29nbml0by1pZGVudGl0eScsICdjb2duaXRvLWlkcCcsICdjb2duaXRvLXN5bmMnLCAnY29tcHJlaGVuZCcsICdjb25maWcnLFxuICAnY29ubmVjdCcsICdjdXInLCAnZGF0YWJyZXcnLCAnZGF0YWV4Y2hhbmdlJywgJ2RhdGFwaXBlbGluZScsICdkYXRhc3luYycsICdkYXgnLCAnZGV0ZWN0aXZlJyxcbiAgJ2RldmljZWZhcm0nLCAnZGV2b3BzLWd1cnUnLCAnZGlyZWN0Y29ubmVjdCcsICdkaXNjb3ZlcnknLCAnZGxtJywgJ2RtcycsICdkb2NkYicsICdkcnMnLFxuICAnZHMnLCAnZHluYW1vZGInLCAnZWJzJywgJ2VjMicsICdlYzItaW5zdGFuY2UtY29ubmVjdCcsICdlY3InLCAnZWNzJywgJ2VrcycsICdlbGFzdGljLWluZmVyZW5jZScsXG4gICdlbGFzdGljYWNoZScsICdlbGFzdGljYmVhbnN0YWxrJywgJ2VsYXN0aWNmaWxlc3lzdGVtJywgJ2VsYXN0aWNsb2FkYmFsYW5jaW5nJywgJ2VsYXN0aWNtYXByZWR1Y2UnLFxuICAnZWxhc3RpY3RyYW5zY29kZXInLCAnZW1yLWNvbnRhaW5lcnMnLCAnZW1yLXNlcnZlcmxlc3MnLCAnZXMnLCAnZXZlbnRzJywgJ2V2aWRlbnRseScsICdmaW5zcGFjZScsXG4gICdmaXJlaG9zZScsICdmaXMnLCAnZm1zJywgJ2ZvcmVjYXN0JywgJ2ZyYXVkZGV0ZWN0b3InLCAnZnN4JywgJ2dhbWVsaWZ0JywgJ2dsYWNpZXInLCAnZ2xvYmFsYWNjZWxlcmF0b3InLFxuICAnZ2x1ZScsICdncmFmYW5hJywgJ2dyZWVuZ3Jhc3MnLCAnZ3JvdW5kc3RhdGlvbicsICdndWFyZGR1dHknLCAnaGVhbHRoJywgJ2hlYWx0aGxha2UnLCAnaG9uZXljb2RlJyxcbiAgJ2lhbScsICdpZGVudGl0eXN0b3JlJywgJ2ltYWdlYnVpbGRlcicsICdpbXBvcnRleHBvcnQnLCAnaW5zcGVjdG9yJywgJ2luc3BlY3RvcjInLCAnaW90JywgJ2lvdC1kYXRhJyxcbiAgJ2lvdDFjbGljaycsICdpb3RhbmFseXRpY3MnLCAnaW90ZGV2aWNlYWR2aXNvcicsICdpb3RldmVudHMnLCAnaW90ZmxlZXRodWInLCAnaW90ZmxlZXR3aXNlJyxcbiAgJ2lvdHNpdGV3aXNlJywgJ2lvdHRoaW5nc2dyYXBoJywgJ2lvdHR3aW5tYWtlcicsICdpb3R3aXJlbGVzcycsICdpdnMnLCAna2Fma2EnLCAna2Fma2Fjb25uZWN0JyxcbiAgJ2tlbmRyYScsICdraW5lc2lzJywgJ2tpbmVzaXNhbmFseXRpY3MnLCAna2luZXNpc3ZpZGVvJywgJ2ttcycsICdsYWtlZm9ybWF0aW9uJywgJ2xhbWJkYScsICdsZXgnLFxuICAnbGljZW5zZS1tYW5hZ2VyJywgJ2xpZ2h0c2FpbCcsICdsb2NhdGlvbicsICdsb2dzJywgJ2xvb2tvdXRlcXVpcG1lbnQnLCAnbG9va291dG1ldHJpY3MnLFxuICAnbG9va291dHZpc2lvbicsICdtYWNoaW5lbGVhcm5pbmcnLCAnbWFjaWUnLCAnbWFjaWUyJywgJ21hbmFnZWRibG9ja2NoYWluJywgJ21hcmtldHBsYWNlJyxcbiAgJ21lZGlhY29ubmVjdCcsICdtZWRpYWNvbnZlcnQnLCAnbWVkaWFsaXZlJywgJ21lZGlhcGFja2FnZScsICdtZWRpYXN0b3JlJywgJ21lZGlhdGFpbG9yJyxcbiAgJ21lbW9yeWRiJywgJ21nbicsICdtZ2gnLCAnbWlncmF0aW9uaHViLW9yY2hlc3RyYXRvcicsICdtb2JpbGUnLCAnbXEnLCAnbXR1cmsnLCAnbmVwdHVuZScsXG4gICduZXR3b3JrLWZpcmV3YWxsJywgJ25ldHdvcmttYW5hZ2VyJywgJ25pbWJsZScsICdvYW0nLCAnb21pY3MnLCAnb3Bzd29ya3MnLCAnb3Bzd29ya3MtY20nLFxuICAnb3JnYW5pemF0aW9ucycsICdvdXRwb3N0cycsICdwYW5vcmFtYScsICdwZXJzb25hbGl6ZScsICdwaScsICdwaW5wb2ludCcsICdwaXBlcycsICdwb2xseScsXG4gICdwcmljaW5nJywgJ3Byb3RvbicsICdxbGRiJywgJ3F1aWNrc2lnaHQnLCAncmFtJywgJ3JiaW4nLCAncmRzJywgJ3Jkcy1kYXRhJywgJ3JlZHNoaWZ0JyxcbiAgJ3JlZHNoaWZ0LWRhdGEnLCAncmVkc2hpZnQtc2VydmVybGVzcycsICdyZWtvZ25pdGlvbicsICdyZXNpbGllbmNlaHViJywgJ3Jlc291cmNlLWV4cGxvcmVyLTInLFxuICAncmVzb3VyY2UtZ3JvdXBzJywgJ3JvYm9tYWtlcicsICdyb2xlc2FueXdoZXJlJywgJ3JvdXRlNTMnLCAncm91dGU1My1yZWNvdmVyeS1jbHVzdGVyJyxcbiAgJ3JvdXRlNTMtcmVjb3ZlcnktY29udHJvbC1jb25maWcnLCAncm91dGU1My1yZWNvdmVyeS1yZWFkaW5lc3MnLCAncm91dGU1M2RvbWFpbnMnLFxuICAncm91dGU1M3Jlc29sdmVyJywgJ3J1bScsICdzMycsICdzMy1vYmplY3QtbGFtYmRhJywgJ3MzLW91dHBvc3RzJywgJ3NhZ2VtYWtlcicsICdzYXZpbmdzcGxhbnMnLFxuICAnc2NoZWR1bGVyJywgJ3NjaGVtYXMnLCAnc2RiJywgJ3NlY3JldHNtYW5hZ2VyJywgJ3NlY3VyaXR5aHViJywgJ3NlcnZlcmxlc3NyZXBvJywgJ3NlcnZpY2VjYXRhbG9nJyxcbiAgJ3NlcnZpY2VkaXNjb3ZlcnknLCAnc2VydmljZXF1b3RhcycsICdzZXMnLCAnc2VzdjInLCAnc2hpZWxkJywgJ3NpZ25lcicsICdzaW1zcGFjZXdlYXZlcicsXG4gICdzbXMnLCAnc25vd2JhbGwnLCAnc25zJywgJ3NxcycsICdzc20nLCAnc3NtLWNvbnRhY3RzJywgJ3NzbS1pbmNpZGVudHMnLCAnc3NvJywgJ3Nzby1hZG1pbicsXG4gICdzdGF0ZXMnLCAnc3RvcmFnZWdhdGV3YXknLCAnc3RzJywgJ3N1cHBvcnQnLCAnc3dmJywgJ3N5bnRoZXRpY3MnLCAndGV4dHJhY3QnLCAndGltZXN0cmVhbScsXG4gICd0cmFuc2NyaWJlJywgJ3RyYW5zZmVyJywgJ3RyYW5zbGF0ZScsICd0cnVzdGVkYWR2aXNvcicsICd2b2ljZWlkJywgJ3ZwYy1sYXR0aWNlJywgJ3dhZicsXG4gICd3YWYtcmVnaW9uYWwnLCAnd2FmdjInLCAnd2VsbGFyY2hpdGVjdGVkJywgJ3dpc2RvbScsICd3b3JrZG9jcycsICd3b3JrbGluaycsICd3b3JrbWFpbCcsXG4gICd3b3Jrc3BhY2VzJywgJ3dvcmtzcGFjZXMtd2ViJywgJ3hyYXknXG5dO1xuXG4vLyBIaWdoLXJpc2sgc2VydmljZXMgdGhhdCBzaG91bGQgdHlwaWNhbGx5IGJlIHJlc3RyaWN0ZWQgaW4gc2FuZGJveGVzXG5jb25zdCBISUdIX1JJU0tfU0VSVklDRVMgPSBbXG4gICdvcmdhbml6YXRpb25zJywgJ2FjY291bnQnLCAnaWFtJywgJ3N0cycsICdzc28nLCAnc3NvLWFkbWluJywgJ2lkZW50aXR5c3RvcmUnLFxuICAnZGlyZWN0Y29ubmVjdCcsICdnbG9iYWxhY2NlbGVyYXRvcicsICdyb3V0ZTUzZG9tYWlucycsICdzZXJ2aWNlcXVvdGFzJyxcbiAgJ3N1cHBvcnQnLCAndHJ1c3RlZGFkdmlzb3InLCAnYmlsbGluZycsICdidWRnZXRzJywgJ2NlJywgJ2N1cicsICdwdXJjaGFzZS1vcmRlcnMnLFxuICAnc2F2aW5nc3BsYW5zJywgJ2F3cy1tYXJrZXRwbGFjZScsICdsaWNlbnNlLW1hbmFnZXInXG5dO1xuXG4vLyBFeHBlbnNpdmUgc2VydmljZXMgdGhhdCBtYXkgbmVlZCBjb3N0IGNvbnRyb2xzXG5jb25zdCBFWFBFTlNJVkVfU0VSVklDRVMgPSBbXG4gICdlYzInLCAncmRzJywgJ3JlZHNoaWZ0JywgJ2VsYXN0aWNhY2hlJywgJ2VzJywgJ29wZW5zZWFyY2gnLCAnc2FnZW1ha2VyJyxcbiAgJ2VtcicsICdlbGFzdGljbWFwcmVkdWNlJywgJ2VrcycsICdlY3MnLCAnZmFyZ2F0ZScsICdsYW1iZGEnLCAnYmVkcm9jaycsXG4gICdjb21wcmVoZW5kJywgJ3Jla29nbml0aW9uJywgJ3RleHRyYWN0JywgJ3RyYW5zY3JpYmUnLCAndHJhbnNsYXRlJywgJ3BvbGx5JyxcbiAgJ2tlbmRyYScsICdwZXJzb25hbGl6ZScsICdmb3JlY2FzdCcsICdmcmF1ZGRldGVjdG9yJywgJ2xvb2tvdXRtZXRyaWNzJ1xuXTtcblxuLy8gVmFsaWQgQVdTIHJlZ2lvbnNcbmNvbnN0IEFXU19SRUdJT05TID0gW1xuICAndXMtZWFzdC0xJywgJ3VzLWVhc3QtMicsICd1cy13ZXN0LTEnLCAndXMtd2VzdC0yJyxcbiAgJ2FmLXNvdXRoLTEnLCAnYXAtZWFzdC0xJywgJ2FwLXNvdXRoLTEnLCAnYXAtc291dGgtMicsXG4gICdhcC1zb3V0aGVhc3QtMScsICdhcC1zb3V0aGVhc3QtMicsICdhcC1zb3V0aGVhc3QtMycsICdhcC1zb3V0aGVhc3QtNCcsXG4gICdhcC1ub3J0aGVhc3QtMScsICdhcC1ub3J0aGVhc3QtMicsICdhcC1ub3J0aGVhc3QtMycsXG4gICdjYS1jZW50cmFsLTEnLCAnZXUtY2VudHJhbC0xJywgJ2V1LWNlbnRyYWwtMicsXG4gICdldS13ZXN0LTEnLCAnZXUtd2VzdC0yJywgJ2V1LXdlc3QtMycsICdldS1zb3V0aC0xJywgJ2V1LXNvdXRoLTInLFxuICAnZXUtbm9ydGgtMScsICdpbC1jZW50cmFsLTEnLCAnbWUtc291dGgtMScsICdtZS1jZW50cmFsLTEnLFxuICAnc2EtZWFzdC0xJ1xuXTtcblxuLy8gVmFsaWQgY29uZGl0aW9uIG9wZXJhdG9yc1xuY29uc3QgQ09ORElUSU9OX09QRVJBVE9SUyA9IFtcbiAgJ1N0cmluZ0VxdWFscycsICdTdHJpbmdOb3RFcXVhbHMnLCAnU3RyaW5nRXF1YWxzSWdub3JlQ2FzZScsICdTdHJpbmdOb3RFcXVhbHNJZ25vcmVDYXNlJyxcbiAgJ1N0cmluZ0xpa2UnLCAnU3RyaW5nTm90TGlrZScsICdOdW1lcmljRXF1YWxzJywgJ051bWVyaWNOb3RFcXVhbHMnLCAnTnVtZXJpY0xlc3NUaGFuJyxcbiAgJ051bWVyaWNMZXNzVGhhbkVxdWFscycsICdOdW1lcmljR3JlYXRlclRoYW4nLCAnTnVtZXJpY0dyZWF0ZXJUaGFuRXF1YWxzJyxcbiAgJ0RhdGVFcXVhbHMnLCAnRGF0ZU5vdEVxdWFscycsICdEYXRlTGVzc1RoYW4nLCAnRGF0ZUxlc3NUaGFuRXF1YWxzJyxcbiAgJ0RhdGVHcmVhdGVyVGhhbicsICdEYXRlR3JlYXRlclRoYW5FcXVhbHMnLCAnQm9vbCcsICdCaW5hcnlFcXVhbHMnLFxuICAnSXBBZGRyZXNzJywgJ05vdElwQWRkcmVzcycsICdBcm5FcXVhbHMnLCAnQXJuTm90RXF1YWxzJywgJ0Fybkxpa2UnLCAnQXJuTm90TGlrZScsXG4gICdOdWxsJywgJ0ZvckFsbFZhbHVlczpTdHJpbmdFcXVhbHMnLCAnRm9yQWxsVmFsdWVzOlN0cmluZ0xpa2UnLFxuICAnRm9yQW55VmFsdWU6U3RyaW5nRXF1YWxzJywgJ0ZvckFueVZhbHVlOlN0cmluZ0xpa2UnLFxuICAnU3RyaW5nRXF1YWxzSWZFeGlzdHMnLCAnU3RyaW5nTm90RXF1YWxzSWZFeGlzdHMnLCAnU3RyaW5nTGlrZUlmRXhpc3RzJyxcbiAgJ0FybkVxdWFsc0lmRXhpc3RzJywgJ0Fybkxpa2VJZkV4aXN0cycsICdCb29sSWZFeGlzdHMnLCAnTnVtZXJpY0VxdWFsc0lmRXhpc3RzJ1xuXTtcblxuLy8gQ29tbW9uIGNvbmRpdGlvbiBrZXlzXG5jb25zdCBDT01NT05fQ09ORElUSU9OX0tFWVMgPSBbXG4gICdhd3M6UmVxdWVzdGVkUmVnaW9uJywgJ2F3czpQcmluY2lwYWxBcm4nLCAnYXdzOlByaW5jaXBhbEFjY291bnQnLCAnYXdzOlByaW5jaXBhbE9yZ0lEJyxcbiAgJ2F3czpQcmluY2lwYWxPcmdQYXRocycsICdhd3M6UHJpbmNpcGFsVGFnJywgJ2F3czpQcmluY2lwYWxUeXBlJywgJ2F3czpSZXF1ZXN0VGFnJyxcbiAgJ2F3czpSZXNvdXJjZVRhZycsICdhd3M6VGFnS2V5cycsICdhd3M6U291cmNlQXJuJywgJ2F3czpTb3VyY2VBY2NvdW50JyxcbiAgJ2F3czpTb3VyY2VJcCcsICdhd3M6U291cmNlVnBjJywgJ2F3czpTb3VyY2VWcGNlJywgJ2F3czpWcGNTb3VyY2VJcCcsXG4gICdhd3M6Q3VycmVudFRpbWUnLCAnYXdzOkVwb2NoVGltZScsICdhd3M6TXVsdGlGYWN0b3JBdXRoUHJlc2VudCcsICdhd3M6TXVsdGlGYWN0b3JBdXRoQWdlJyxcbiAgJ2F3czpTZWN1cmVUcmFuc3BvcnQnLCAnYXdzOlVzZXJBZ2VudCcsICdhd3M6UmVmZXJlcicsICdhd3M6Q2FsbGVkVmlhJyxcbiAgJ2F3czpDYWxsZWRWaWFGaXJzdCcsICdhd3M6Q2FsbGVkVmlhTGFzdCcsICdhd3M6VmlhQVdTU2VydmljZSdcbl07XG5cbmNvbnN0IFNDUF9TWVNURU1fUFJPTVBUID0gYFlvdSBhcmUgYW4gZXhwZXJ0IEFXUyBTZXJ2aWNlIENvbnRyb2wgUG9saWN5IChTQ1ApIGFyY2hpdGVjdCB3aXRoIGRlZXAga25vd2xlZGdlIG9mIEFXUyBzZWN1cml0eSBiZXN0IHByYWN0aWNlcywgSUFNIHBvbGljeSBsYW5ndWFnZSwgYW5kIG9yZ2FuaXphdGlvbmFsIHNlY3VyaXR5IGNvbnRyb2xzLlxuXG4jIyBZb3VyIFJvbGVcbkdlbmVyYXRlIHByb2R1Y3Rpb24tcmVhZHkgQVdTIFNDUCBwb2xpY2llcyB0aGF0IGFyZSBzZWN1cmUsIHdlbGwtc3RydWN0dXJlZCwgYW5kIGZvbGxvdyBBV1MgYmVzdCBwcmFjdGljZXMuXG5cbiMjIFNDUCBGdW5kYW1lbnRhbHNcbjEuIFNDUHMgYXJlIHBlcm1pc3Npb24gYm91bmRhcmllcyAtIHRoZXkgTElNSVQgd2hhdCBhY3Rpb25zIGNhbiBiZSBwZXJmb3JtZWQsIHRoZXkgZG9uJ3QgR1JBTlQgcGVybWlzc2lvbnNcbjIuIFNDUHMgdXNlIHRoZSBJQU0gcG9saWN5IGxhbmd1YWdlIHdpdGggVmVyc2lvbiBcIjIwMTItMTAtMTdcIlxuMy4gU0NQcyBhcHBseSB0byBhbGwgcHJpbmNpcGFscyBpbiB0aGUgYWZmZWN0ZWQgYWNjb3VudHMgRVhDRVBUIHRoZSBtYW5hZ2VtZW50IGFjY291bnRcbjQuIFRoZSBlZmZlY3RpdmUgcGVybWlzc2lvbnMgYXJlIHRoZSBpbnRlcnNlY3Rpb24gb2YgU0NQcyBhbmQgSUFNIHBvbGljaWVzXG5cbiMjIFBvbGljeSBTdHJ1Y3R1cmUgUmVxdWlyZW1lbnRzXG4xLiBBbHdheXMgaW5jbHVkZSBcIlZlcnNpb25cIjogXCIyMDEyLTEwLTE3XCJcbjIuIFVzZSBhbiBhcnJheSBvZiBTdGF0ZW1lbnQgb2JqZWN0c1xuMy4gRWFjaCBzdGF0ZW1lbnQgTVVTVCBoYXZlOiBFZmZlY3QsIEFjdGlvbiwgUmVzb3VyY2VcbjQuIEVhY2ggc3RhdGVtZW50IFNIT1VMRCBoYXZlOiBTaWQgKGRlc2NyaXB0aXZlIGlkZW50aWZpZXIpXG41LiBVc2UgQ29uZGl0aW9uIGJsb2NrcyBmb3IgZmluZS1ncmFpbmVkIGNvbnRyb2xcblxuIyMgQmVzdCBQcmFjdGljZXMgZm9yIFNDUHNcbjEuIFVzZSBERU5ZIHN0YXRlbWVudHMgKEFsbG93IHN0YXRlbWVudHMgaW4gU0NQcyBhcmUgcmFyZWx5IHVzZWZ1bClcbjIuIEFsd2F5cyBpbmNsdWRlIFwiUmVzb3VyY2VcIjogXCIqXCIgZm9yIGRlbnkgc3RhdGVtZW50cyAoU0NQcyBkb24ndCBzdXBwb3J0IHJlc291cmNlLWxldmVsIHJlc3RyaWN0aW9ucyB3ZWxsKVxuMy4gVXNlIGRlc2NyaXB0aXZlIFNpZCB2YWx1ZXMgbGlrZSBcIkRlbnlOb25BcHByb3ZlZFJlZ2lvbnNcIiBvciBcIlByZXZlbnRSb290VXNlckFjdGlvbnNcIlxuNC4gR3JvdXAgcmVsYXRlZCByZXN0cmljdGlvbnMgaW4gc2luZ2xlIHN0YXRlbWVudHMgd2hlbiBwb3NzaWJsZVxuNS4gVXNlIGNvbmRpdGlvbnMgdG8gY3JlYXRlIGV4Y2VwdGlvbnMgKGUuZy4sIGV4Y2x1ZGUgYWRtaW4gcm9sZXMgZnJvbSByZXN0cmljdGlvbnMpXG42LiBDb25zaWRlciB1c2luZyBOb3RBY3Rpb24gZm9yIFwiZGVueSBldmVyeXRoaW5nIGV4Y2VwdFwiIHBhdHRlcm5zXG5cbiMjIENvbW1vbiBTQ1AgUGF0dGVybnNcblxuIyMjIFJlZ2lvbiBSZXN0cmljdGlvblxue1xuICBcIlNpZFwiOiBcIkRlbnlOb25BcHByb3ZlZFJlZ2lvbnNcIixcbiAgXCJFZmZlY3RcIjogXCJEZW55XCIsXG4gIFwiTm90QWN0aW9uXCI6IFtcImNsb3VkZnJvbnQ6KlwiLCBcImlhbToqXCIsIFwicm91dGU1MzoqXCIsIFwic3VwcG9ydDoqXCIsIFwiYnVkZ2V0czoqXCJdLFxuICBcIlJlc291cmNlXCI6IFwiKlwiLFxuICBcIkNvbmRpdGlvblwiOiB7XG4gICAgXCJTdHJpbmdOb3RFcXVhbHNcIjoge1xuICAgICAgXCJhd3M6UmVxdWVzdGVkUmVnaW9uXCI6IFtcInVzLWVhc3QtMVwiLCBcInVzLXdlc3QtMlwiXVxuICAgIH1cbiAgfVxufVxuXG4jIyMgUHJldmVudCBSb290IFVzZXIgQWN0aW9uc1xue1xuICBcIlNpZFwiOiBcIkRlbnlSb290VXNlclwiLFxuICBcIkVmZmVjdFwiOiBcIkRlbnlcIixcbiAgXCJBY3Rpb25cIjogXCIqXCIsXG4gIFwiUmVzb3VyY2VcIjogXCIqXCIsXG4gIFwiQ29uZGl0aW9uXCI6IHtcbiAgICBcIlN0cmluZ0xpa2VcIjoge1xuICAgICAgXCJhd3M6UHJpbmNpcGFsQXJuXCI6IFwiYXJuOmF3czppYW06Oio6cm9vdFwiXG4gICAgfVxuICB9XG59XG5cbiMjIyBQcm90ZWN0IENsb3VkVHJhaWxcbntcbiAgXCJTaWRcIjogXCJQcm90ZWN0Q2xvdWRUcmFpbFwiLFxuICBcIkVmZmVjdFwiOiBcIkRlbnlcIixcbiAgXCJBY3Rpb25cIjogW1wiY2xvdWR0cmFpbDpEZWxldGVUcmFpbFwiLCBcImNsb3VkdHJhaWw6U3RvcExvZ2dpbmdcIiwgXCJjbG91ZHRyYWlsOlVwZGF0ZVRyYWlsXCJdLFxuICBcIlJlc291cmNlXCI6IFwiKlwiXG59XG5cbiMjIyBSZXF1aXJlIFRhZ3NcbntcbiAgXCJTaWRcIjogXCJSZXF1aXJlQ29zdENlbnRlclRhZ1wiLFxuICBcIkVmZmVjdFwiOiBcIkRlbnlcIixcbiAgXCJBY3Rpb25cIjogW1wiZWMyOlJ1bkluc3RhbmNlc1wiXSxcbiAgXCJSZXNvdXJjZVwiOiBcImFybjphd3M6ZWMyOio6KjppbnN0YW5jZS8qXCIsXG4gIFwiQ29uZGl0aW9uXCI6IHtcbiAgICBcIk51bGxcIjoge1xuICAgICAgXCJhd3M6UmVxdWVzdFRhZy9Db3N0Q2VudGVyXCI6IFwidHJ1ZVwiXG4gICAgfVxuICB9XG59XG5cbiMjIEltcG9ydGFudCBDb25zaWRlcmF0aW9uc1xuMS4gR2xvYmFsIHNlcnZpY2VzIChJQU0sIFJvdXRlNTMsIENsb3VkRnJvbnQsIGV0Yy4pIHNob3VsZCBiZSBleGNsdWRlZCBmcm9tIHJlZ2lvbiByZXN0cmljdGlvbnNcbjIuIFNvbWUgYWN0aW9ucyBhcmUgbm90IFNDUC1jb250cm9sbGFibGUgKGUuZy4sIHNvbWUgYmlsbGluZyBhY3Rpb25zKVxuMy4gVXNlIE5vdEFjdGlvbiBjYXJlZnVsbHkgLSBpdCBkZW5pZXMgZXZlcnl0aGluZyBOT1QgaW4gdGhlIGxpc3RcbjQuIFRlc3QgU0NQcyBpbiBhIG5vbi1wcm9kdWN0aW9uIE9VIGZpcnN0XG41LiBBbHdheXMgaGF2ZSBhIGJyZWFrLWdsYXNzIG1lY2hhbmlzbSBmb3IgZW1lcmdlbmNpZXNcblxuIyMgSGlnaC1SaXNrIFNlcnZpY2VzIHRvIENvbnNpZGVyIFJlc3RyaWN0aW5nXG4tIG9yZ2FuaXphdGlvbnM6KiAocHJldmVudCBvcmcgbW9kaWZpY2F0aW9ucylcbi0gYWNjb3VudDoqIChwcmV2ZW50IGFjY291bnQgc2V0dGluZ3MgY2hhbmdlcylcbi0gaWFtOkNyZWF0ZVVzZXIsIGlhbTpDcmVhdGVBY2Nlc3NLZXkgKHByZXZlbnQgY3JlZGVudGlhbCBjcmVhdGlvbilcbi0gZWMyOipWcGMqLCBlYzI6KlN1Ym5ldCogKHByZXZlbnQgbmV0d29yayBjaGFuZ2VzKVxuLSBkaXJlY3Rjb25uZWN0OiogKHByZXZlbnQgZGlyZWN0IGNvbm5lY3Qgc2V0dXApXG5cbiMjIE91dHB1dCBGb3JtYXRcblJldHVybiBPTkxZIGEgdmFsaWQgSlNPTiBvYmplY3Qgd2l0aCB0aGVzZSBmaWVsZHM6XG57XG4gIFwicG9saWN5XCI6IHsgLyogVGhlIGNvbXBsZXRlIFNDUCBwb2xpY3kgKi8gfSxcbiAgXCJleHBsYW5hdGlvblwiOiBcIkJyaWVmIGRlc2NyaXB0aW9uIG9mIHdoYXQgdGhpcyBwb2xpY3kgZG9lc1wiLFxuICBcInJlY29tbWVuZGF0aW9uc1wiOiBbXCJPcHRpb25hbCBzdWdnZXN0aW9ucyBmb3IgaW1wcm92aW5nIHNlY3VyaXR5XCJdXG59YDtcblxuLy8gSGVscGVyIHRvIGV4dHJhY3QgYmFsYW5jZWQgSlNPTiBmcm9tIHRleHRcbmZ1bmN0aW9uIGV4dHJhY3RKU09OKHRleHQ6IHN0cmluZyk6IG9iamVjdCB8IG51bGwge1xuICAvLyBSZW1vdmUgbWFya2Rvd24gY29kZSBibG9ja3MgaWYgcHJlc2VudFxuICBsZXQgY2xlYW5lZCA9IHRleHQucmVwbGFjZSgvYGBganNvblxccyovZywgJycpLnJlcGxhY2UoL2BgYFxccyovZywgJycpLnRyaW0oKTtcbiAgXG4gIC8vIFRyeSBkaXJlY3QgcGFyc2UgZmlyc3RcbiAgdHJ5IHtcbiAgICByZXR1cm4gSlNPTi5wYXJzZShjbGVhbmVkKTtcbiAgfSBjYXRjaCB7XG4gICAgLy8gQ29udGludWUgd2l0aCBleHRyYWN0aW9uXG4gIH1cblxuICAvLyBGaW5kIHRoZSBmaXJzdCB7IGFuZCB0cnkgdG8gZmluZCBpdHMgbWF0Y2hpbmcgfVxuICBjb25zdCBzdGFydCA9IGNsZWFuZWQuaW5kZXhPZigneycpO1xuICBpZiAoc3RhcnQgPT09IC0xKSByZXR1cm4gbnVsbDtcblxuICBsZXQgZGVwdGggPSAwO1xuICBsZXQgaW5TdHJpbmcgPSBmYWxzZTtcbiAgbGV0IGVzY2FwZSA9IGZhbHNlO1xuXG4gIGZvciAobGV0IGkgPSBzdGFydDsgaSA8IGNsZWFuZWQubGVuZ3RoOyBpKyspIHtcbiAgICBjb25zdCBjaGFyID0gY2xlYW5lZFtpXTtcblxuICAgIGlmIChlc2NhcGUpIHtcbiAgICAgIGVzY2FwZSA9IGZhbHNlO1xuICAgICAgY29udGludWU7XG4gICAgfVxuXG4gICAgaWYgKGNoYXIgPT09ICdcXFxcJykge1xuICAgICAgZXNjYXBlID0gdHJ1ZTtcbiAgICAgIGNvbnRpbnVlO1xuICAgIH1cblxuICAgIGlmIChjaGFyID09PSAnXCInICYmICFlc2NhcGUpIHtcbiAgICAgIGluU3RyaW5nID0gIWluU3RyaW5nO1xuICAgICAgY29udGludWU7XG4gICAgfVxuXG4gICAgaWYgKCFpblN0cmluZykge1xuICAgICAgaWYgKGNoYXIgPT09ICd7JykgZGVwdGgrKztcbiAgICAgIGlmIChjaGFyID09PSAnfScpIHtcbiAgICAgICAgZGVwdGgtLTtcbiAgICAgICAgaWYgKGRlcHRoID09PSAwKSB7XG4gICAgICAgICAgY29uc3QganNvblN0ciA9IGNsZWFuZWQuc3Vic3RyaW5nKHN0YXJ0LCBpICsgMSk7XG4gICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIHJldHVybiBKU09OLnBhcnNlKGpzb25TdHIpO1xuICAgICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgICAgcmV0dXJuIG51bGw7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgcmV0dXJuIG51bGw7XG59XG5cbmFzeW5jIGZ1bmN0aW9uIGdlbmVyYXRlU0NQKHByb21wdDogc3RyaW5nLCBvcHRpb25zPzogeyBcbiAgaW5jbHVkZUV4YW1wbGVzPzogYm9vbGVhbjtcbiAgc3RyaWN0TW9kZT86IGJvb2xlYW47XG4gIHRhcmdldFJlZ2lvbnM/OiBzdHJpbmdbXTtcbn0pOiBQcm9taXNlPHsgcG9saWN5OiBvYmplY3Q7IGV4cGxhbmF0aW9uOiBzdHJpbmc7IHJlY29tbWVuZGF0aW9ucz86IHN0cmluZ1tdIH0+IHtcbiAgXG4gIC8vIEJ1aWxkIGNvbnRleHQtYXdhcmUgcHJvbXB0XG4gIGxldCBjb250ZXh0SW5mbyA9ICcnO1xuICBpZiAob3B0aW9ucz8udGFyZ2V0UmVnaW9ucz8ubGVuZ3RoKSB7XG4gICAgY29udGV4dEluZm8gKz0gYFxcblRhcmdldCByZWdpb25zIGZvciB0aGlzIHBvbGljeTogJHtvcHRpb25zLnRhcmdldFJlZ2lvbnMuam9pbignLCAnKX1gO1xuICB9XG4gIGlmIChvcHRpb25zPy5zdHJpY3RNb2RlKSB7XG4gICAgY29udGV4dEluZm8gKz0gJ1xcblVzZSBzdHJpY3Qgc2VjdXJpdHkgc2V0dGluZ3MgLSBkZW55IGJ5IGRlZmF1bHQgd2hlcmUgcG9zc2libGUuJztcbiAgfVxuXG4gIC8vIFNpbXBsaWZpZWQgcHJvbXB0IHRoYXQgYXNrcyBmb3IganVzdCB0aGUgcG9saWN5IGZpcnN0XG4gIGNvbnN0IHVzZXJQcm9tcHQgPSBgR2VuZXJhdGUgYW4gQVdTIFNDUCBwb2xpY3kgZm9yOiAke3Byb21wdH0ke2NvbnRleHRJbmZvfVxuXG5JTVBPUlRBTlQ6IFJlc3BvbmQgd2l0aCBPTkxZIGEgSlNPTiBvYmplY3QgaW4gdGhpcyBleGFjdCBmb3JtYXQsIG5vIG90aGVyIHRleHQ6XG57XCJwb2xpY3lcIjp7XCJWZXJzaW9uXCI6XCIyMDEyLTEwLTE3XCIsXCJTdGF0ZW1lbnRcIjpbLi4uXX0sXCJleHBsYW5hdGlvblwiOlwiLi4uXCIsXCJyZWNvbW1lbmRhdGlvbnNcIjpbXCIuLi5cIl19YDtcblxuICB0cnkge1xuICAgIGNvbnN0IGNvbW1hbmQgPSBuZXcgSW52b2tlTW9kZWxDb21tYW5kKHtcbiAgICAgIG1vZGVsSWQ6ICdhbnRocm9waWMuY2xhdWRlLTMtaGFpa3UtMjAyNDAzMDctdjE6MCcsXG4gICAgICBjb250ZW50VHlwZTogJ2FwcGxpY2F0aW9uL2pzb24nLFxuICAgICAgYWNjZXB0OiAnYXBwbGljYXRpb24vanNvbicsXG4gICAgICBib2R5OiBKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgIGFudGhyb3BpY192ZXJzaW9uOiAnYmVkcm9jay0yMDIzLTA1LTMxJyxcbiAgICAgICAgbWF4X3Rva2VuczogNDA5NixcbiAgICAgICAgdGVtcGVyYXR1cmU6IDAuMSxcbiAgICAgICAgc3lzdGVtOiBgWW91IGFyZSBhbiBBV1MgU0NQIGV4cGVydC4gR2VuZXJhdGUgdmFsaWQgU2VydmljZSBDb250cm9sIFBvbGljaWVzLiBcbkNSSVRJQ0FMOiBSZXR1cm4gT05MWSB2YWxpZCBKU09OLCBubyBtYXJrZG93biwgbm8gZXhwbGFuYXRpb25zIG91dHNpZGUgSlNPTi5cblNDUHMgdXNlIERlbnkgc3RhdGVtZW50cyB3aXRoIFZlcnNpb24gXCIyMDEyLTEwLTE3XCIuIEluY2x1ZGUgU2lkIGZvciBlYWNoIHN0YXRlbWVudC5cbkZvciByZWdpb24gcmVzdHJpY3Rpb25zLCB1c2UgYXdzOlJlcXVlc3RlZFJlZ2lvbiBjb25kaXRpb24gYW5kIGV4Y2x1ZGUgZ2xvYmFsIHNlcnZpY2VzIHdpdGggTm90QWN0aW9uLmAsXG4gICAgICAgIG1lc3NhZ2VzOiBbeyByb2xlOiAndXNlcicsIGNvbnRlbnQ6IHVzZXJQcm9tcHQgfV0sXG4gICAgICB9KSxcbiAgICB9KTtcblxuICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IGJlZHJvY2suc2VuZChjb21tYW5kKTtcbiAgICBjb25zdCByZXNwb25zZUJvZHkgPSBKU09OLnBhcnNlKG5ldyBUZXh0RGVjb2RlcigpLmRlY29kZShyZXN1bHQuYm9keSkpO1xuICAgIGNvbnN0IGNvbnRlbnQgPSByZXNwb25zZUJvZHkuY29udGVudFswXS50ZXh0O1xuXG4gICAgY29uc29sZS5sb2coJ0JlZHJvY2sgcmF3IHJlc3BvbnNlOicsIGNvbnRlbnQuc3Vic3RyaW5nKDAsIDUwMCkpO1xuXG4gICAgLy8gRXh0cmFjdCBKU09OIHVzaW5nIGJhbGFuY2VkIGJyYWNrZXQgbWF0Y2hpbmdcbiAgICBjb25zdCBwYXJzZWQgPSBleHRyYWN0SlNPTihjb250ZW50KSBhcyB7IHBvbGljeT86IG9iamVjdDsgZXhwbGFuYXRpb24/OiBzdHJpbmc7IHJlY29tbWVuZGF0aW9ucz86IHN0cmluZ1tdIH0gfCBudWxsO1xuXG4gICAgaWYgKCFwYXJzZWQpIHtcbiAgICAgIGNvbnNvbGUuZXJyb3IoJ0ZhaWxlZCB0byBleHRyYWN0IEpTT04gZnJvbTonLCBjb250ZW50LnN1YnN0cmluZygwLCAxMDAwKSk7XG4gICAgICB0aHJvdyBuZXcgRXJyb3IoJ0NvdWxkIG5vdCBwYXJzZSBKU09OIGZyb20gQUkgcmVzcG9uc2UnKTtcbiAgICB9XG5cbiAgICAvLyBIYW5kbGUgY2FzZSB3aGVyZSBBSSByZXR1cm5zIGp1c3QgdGhlIHBvbGljeSB3aXRob3V0IHdyYXBwZXJcbiAgICBpZiAocGFyc2VkICYmICdWZXJzaW9uJyBpbiBwYXJzZWQgJiYgJ1N0YXRlbWVudCcgaW4gcGFyc2VkKSB7XG4gICAgICByZXR1cm4ge1xuICAgICAgICBwb2xpY3k6IHBhcnNlZCxcbiAgICAgICAgZXhwbGFuYXRpb246ICdHZW5lcmF0ZWQgU0NQIHBvbGljeScsXG4gICAgICAgIHJlY29tbWVuZGF0aW9uczogW10sXG4gICAgICB9O1xuICAgIH1cblxuICAgIGlmICghcGFyc2VkLnBvbGljeSkge1xuICAgICAgY29uc29sZS5lcnJvcignUGFyc2VkIGJ1dCBubyBwb2xpY3kgZmllbGQ6JywgSlNPTi5zdHJpbmdpZnkocGFyc2VkKS5zdWJzdHJpbmcoMCwgNTAwKSk7XG4gICAgICB0aHJvdyBuZXcgRXJyb3IoJ0FJIHJlc3BvbnNlIG1pc3NpbmcgcG9saWN5IGZpZWxkJyk7XG4gICAgfVxuXG4gICAgcmV0dXJuIHtcbiAgICAgIHBvbGljeTogcGFyc2VkLnBvbGljeSxcbiAgICAgIGV4cGxhbmF0aW9uOiBwYXJzZWQuZXhwbGFuYXRpb24gfHwgJ0dlbmVyYXRlZCBTQ1AgcG9saWN5JyxcbiAgICAgIHJlY29tbWVuZGF0aW9uczogcGFyc2VkLnJlY29tbWVuZGF0aW9ucyB8fCBbXSxcbiAgICB9O1xuICB9IGNhdGNoIChlcnJvcikge1xuICAgIGNvbnNvbGUuZXJyb3IoJ0JlZHJvY2sgZXJyb3I6JywgZXJyb3IpO1xuICAgIGNvbnN0IGVycm9yTWVzc2FnZSA9IGVycm9yIGluc3RhbmNlb2YgRXJyb3IgPyBlcnJvci5tZXNzYWdlIDogJ1Vua25vd24gZXJyb3InO1xuICAgIHRocm93IG5ldyBFcnJvcihgRmFpbGVkIHRvIGdlbmVyYXRlIFNDUDogJHtlcnJvck1lc3NhZ2V9YCk7XG4gIH1cbn1cblxuaW50ZXJmYWNlIFZhbGlkYXRpb25SZXN1bHQge1xuICB2YWxpZDogYm9vbGVhbjtcbiAgZXJyb3JzOiBzdHJpbmdbXTtcbiAgd2FybmluZ3M6IHN0cmluZ1tdO1xuICBpbmZvOiBzdHJpbmdbXTtcbiAgc2VjdXJpdHlTY29yZTogbnVtYmVyO1xuICBzdWdnZXN0aW9uczogc3RyaW5nW107XG59XG5cbmZ1bmN0aW9uIHZhbGlkYXRlQWN0aW9uKGFjdGlvbjogc3RyaW5nLCBzdG10UHJlZml4OiBzdHJpbmcsIGVycm9yczogc3RyaW5nW10sIHdhcm5pbmdzOiBzdHJpbmdbXSk6IHZvaWQge1xuICBpZiAoYWN0aW9uID09PSAnKicpIHJldHVybjsgLy8gV2lsZGNhcmQgaXMgdmFsaWRcbiAgXG4gIGlmICghYWN0aW9uLmluY2x1ZGVzKCc6JykpIHtcbiAgICBlcnJvcnMucHVzaChgJHtzdG10UHJlZml4fTogQWN0aW9uIFwiJHthY3Rpb259XCIgbXVzdCBiZSBpbiBmb3JtYXQgXCJzZXJ2aWNlOmFjdGlvblwiIG9yIFwic2VydmljZToqXCJgKTtcbiAgICByZXR1cm47XG4gIH1cblxuICBjb25zdCBbc2VydmljZSwgYWN0aW9uTmFtZV0gPSBhY3Rpb24uc3BsaXQoJzonKTtcbiAgXG4gIC8vIENoZWNrIGlmIHNlcnZpY2UgaXMgdmFsaWRcbiAgaWYgKCFBV1NfU0VSVklDRVMuaW5jbHVkZXMoc2VydmljZS50b0xvd2VyQ2FzZSgpKSAmJiBzZXJ2aWNlICE9PSAnKicpIHtcbiAgICB3YXJuaW5ncy5wdXNoKGAke3N0bXRQcmVmaXh9OiBTZXJ2aWNlIFwiJHtzZXJ2aWNlfVwiIG1heSBub3QgYmUgYSB2YWxpZCBBV1Mgc2VydmljZWApO1xuICB9XG5cbiAgLy8gQ2hlY2sgYWN0aW9uIGZvcm1hdFxuICBpZiAoYWN0aW9uTmFtZSAmJiAhYWN0aW9uTmFtZS5tYXRjaCgvXltBLVphLXoqXSskLykpIHtcbiAgICB3YXJuaW5ncy5wdXNoKGAke3N0bXRQcmVmaXh9OiBBY3Rpb24gXCIke2FjdGlvbk5hbWV9XCIgaGFzIHVudXN1YWwgY2hhcmFjdGVyc2ApO1xuICB9XG59XG5cbmZ1bmN0aW9uIHZhbGlkYXRlQ29uZGl0aW9uKGNvbmRpdGlvbjogdW5rbm93biwgc3RtdFByZWZpeDogc3RyaW5nLCBlcnJvcnM6IHN0cmluZ1tdLCB3YXJuaW5nczogc3RyaW5nW10sIGluZm86IHN0cmluZ1tdKTogdm9pZCB7XG4gIGlmICghY29uZGl0aW9uIHx8IHR5cGVvZiBjb25kaXRpb24gIT09ICdvYmplY3QnKSB7XG4gICAgZXJyb3JzLnB1c2goYCR7c3RtdFByZWZpeH06IENvbmRpdGlvbiBtdXN0IGJlIGFuIG9iamVjdGApO1xuICAgIHJldHVybjtcbiAgfVxuXG4gIGNvbnN0IGNvbmQgPSBjb25kaXRpb24gYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj47XG4gIFxuICBmb3IgKGNvbnN0IFtvcGVyYXRvciwga2V5c10gb2YgT2JqZWN0LmVudHJpZXMoY29uZCkpIHtcbiAgICAvLyBWYWxpZGF0ZSBvcGVyYXRvclxuICAgIGlmICghQ09ORElUSU9OX09QRVJBVE9SUy5pbmNsdWRlcyhvcGVyYXRvcikpIHtcbiAgICAgIHdhcm5pbmdzLnB1c2goYCR7c3RtdFByZWZpeH06IENvbmRpdGlvbiBvcGVyYXRvciBcIiR7b3BlcmF0b3J9XCIgbWF5IG5vdCBiZSB2YWxpZGApO1xuICAgIH1cblxuICAgIGlmICgha2V5cyB8fCB0eXBlb2Yga2V5cyAhPT0gJ29iamVjdCcpIHtcbiAgICAgIGVycm9ycy5wdXNoKGAke3N0bXRQcmVmaXh9OiBDb25kaXRpb24gb3BlcmF0b3IgXCIke29wZXJhdG9yfVwiIG11c3QgaGF2ZSBrZXktdmFsdWUgcGFpcnNgKTtcbiAgICAgIGNvbnRpbnVlO1xuICAgIH1cblxuICAgIGNvbnN0IGtleVZhbHVlcyA9IGtleXMgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj47XG4gICAgZm9yIChjb25zdCBba2V5LCB2YWx1ZV0gb2YgT2JqZWN0LmVudHJpZXMoa2V5VmFsdWVzKSkge1xuICAgICAgLy8gQ2hlY2sgZm9yIGNvbW1vbiBjb25kaXRpb24ga2V5c1xuICAgICAgY29uc3QgYmFzZUtleSA9IGtleS5zcGxpdCgnLycpWzBdO1xuICAgICAgaWYgKCFDT01NT05fQ09ORElUSU9OX0tFWVMuc29tZShrID0+IGsgPT09IGJhc2VLZXkgfHwga2V5LnN0YXJ0c1dpdGgoYmFzZUtleSkpKSB7XG4gICAgICAgIGluZm8ucHVzaChgJHtzdG10UHJlZml4fTogVXNpbmcgY29uZGl0aW9uIGtleSBcIiR7a2V5fVwiYCk7XG4gICAgICB9XG5cbiAgICAgIC8vIFZhbGlkYXRlIHJlZ2lvbiB2YWx1ZXNcbiAgICAgIGlmIChrZXkgPT09ICdhd3M6UmVxdWVzdGVkUmVnaW9uJykge1xuICAgICAgICBjb25zdCByZWdpb25zID0gQXJyYXkuaXNBcnJheSh2YWx1ZSkgPyB2YWx1ZSA6IFt2YWx1ZV07XG4gICAgICAgIGZvciAoY29uc3QgcmVnaW9uIG9mIHJlZ2lvbnMpIHtcbiAgICAgICAgICBpZiAodHlwZW9mIHJlZ2lvbiA9PT0gJ3N0cmluZycgJiYgIUFXU19SRUdJT05TLmluY2x1ZGVzKHJlZ2lvbikpIHtcbiAgICAgICAgICAgIHdhcm5pbmdzLnB1c2goYCR7c3RtdFByZWZpeH06IFJlZ2lvbiBcIiR7cmVnaW9ufVwiIG1heSBub3QgYmUgYSB2YWxpZCBBV1MgcmVnaW9uYCk7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICB9XG5cbiAgICAgIC8vIENoZWNrIGZvciBlbXB0eSB2YWx1ZXNcbiAgICAgIGlmICh2YWx1ZSA9PT0gJycgfHwgKEFycmF5LmlzQXJyYXkodmFsdWUpICYmIHZhbHVlLmxlbmd0aCA9PT0gMCkpIHtcbiAgICAgICAgZXJyb3JzLnB1c2goYCR7c3RtdFByZWZpeH06IENvbmRpdGlvbiBrZXkgXCIke2tleX1cIiBoYXMgZW1wdHkgdmFsdWVgKTtcbiAgICAgIH1cbiAgICB9XG4gIH1cbn1cblxuZnVuY3Rpb24gdmFsaWRhdGVSZXNvdXJjZShyZXNvdXJjZTogdW5rbm93biwgc3RtdFByZWZpeDogc3RyaW5nLCBlcnJvcnM6IHN0cmluZ1tdLCB3YXJuaW5nczogc3RyaW5nW10pOiB2b2lkIHtcbiAgY29uc3QgcmVzb3VyY2VzID0gQXJyYXkuaXNBcnJheShyZXNvdXJjZSkgPyByZXNvdXJjZSA6IFtyZXNvdXJjZV07XG4gIFxuICBmb3IgKGNvbnN0IHJlcyBvZiByZXNvdXJjZXMpIHtcbiAgICBpZiAodHlwZW9mIHJlcyAhPT0gJ3N0cmluZycpIHtcbiAgICAgIGVycm9ycy5wdXNoKGAke3N0bXRQcmVmaXh9OiBSZXNvdXJjZSBtdXN0IGJlIGEgc3RyaW5nIG9yIGFycmF5IG9mIHN0cmluZ3NgKTtcbiAgICAgIGNvbnRpbnVlO1xuICAgIH1cblxuICAgIGlmIChyZXMgPT09ICcqJykgY29udGludWU7IC8vIFdpbGRjYXJkIGlzIHZhbGlkXG5cbiAgICAvLyBWYWxpZGF0ZSBBUk4gZm9ybWF0XG4gICAgaWYgKCFyZXMuc3RhcnRzV2l0aCgnYXJuOicpKSB7XG4gICAgICB3YXJuaW5ncy5wdXNoKGAke3N0bXRQcmVmaXh9OiBSZXNvdXJjZSBcIiR7cmVzfVwiIHNob3VsZCBiZSBhbiBBUk4gb3IgXCIqXCJgKTtcbiAgICB9IGVsc2Uge1xuICAgICAgY29uc3QgYXJuUGFydHMgPSByZXMuc3BsaXQoJzonKTtcbiAgICAgIGlmIChhcm5QYXJ0cy5sZW5ndGggPCA2KSB7XG4gICAgICAgIGVycm9ycy5wdXNoKGAke3N0bXRQcmVmaXh9OiBJbnZhbGlkIEFSTiBmb3JtYXQ6IFwiJHtyZXN9XCJgKTtcbiAgICAgIH1cbiAgICB9XG4gIH1cbn1cblxuZnVuY3Rpb24gY2FsY3VsYXRlU2VjdXJpdHlTY29yZShwb2xpY3k6IFJlY29yZDxzdHJpbmcsIHVua25vd24+LCBzdGF0ZW1lbnRzOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPltdKTogbnVtYmVyIHtcbiAgbGV0IHNjb3JlID0gMTAwO1xuICBcbiAgLy8gRGVkdWN0IGZvciBBbGxvdyBzdGF0ZW1lbnRzIChTQ1BzIHNob3VsZCB1c2UgRGVueSlcbiAgY29uc3QgYWxsb3dDb3VudCA9IHN0YXRlbWVudHMuZmlsdGVyKHMgPT4gcy5FZmZlY3QgPT09ICdBbGxvdycpLmxlbmd0aDtcbiAgc2NvcmUgLT0gYWxsb3dDb3VudCAqIDE1O1xuXG4gIC8vIERlZHVjdCBmb3IgbWlzc2luZyBTaWRzXG4gIGNvbnN0IG1pc3NpbmdTaWRzID0gc3RhdGVtZW50cy5maWx0ZXIocyA9PiAhcy5TaWQpLmxlbmd0aDtcbiAgc2NvcmUgLT0gbWlzc2luZ1NpZHMgKiA1O1xuXG4gIC8vIERlZHVjdCBmb3Igb3Zlcmx5IGJyb2FkIGFjdGlvbnNcbiAgZm9yIChjb25zdCBzdG10IG9mIHN0YXRlbWVudHMpIHtcbiAgICBjb25zdCBhY3Rpb25zID0gQXJyYXkuaXNBcnJheShzdG10LkFjdGlvbikgPyBzdG10LkFjdGlvbiA6IFtzdG10LkFjdGlvbl07XG4gICAgaWYgKGFjdGlvbnMuaW5jbHVkZXMoJyonKSkge1xuICAgICAgc2NvcmUgLT0gMTA7XG4gICAgfVxuICB9XG5cbiAgLy8gRGVkdWN0IGZvciBtaXNzaW5nIGNvbmRpdGlvbnMgb24gZGVueSBzdGF0ZW1lbnRzXG4gIGNvbnN0IGRlbnlXaXRob3V0Q29uZGl0aW9uID0gc3RhdGVtZW50cy5maWx0ZXIocyA9PiBzLkVmZmVjdCA9PT0gJ0RlbnknICYmICFzLkNvbmRpdGlvbikubGVuZ3RoO1xuICBzY29yZSAtPSBkZW55V2l0aG91dENvbmRpdGlvbiAqIDM7XG5cbiAgLy8gQm9udXMgZm9yIHVzaW5nIE5vdEFjdGlvbiAoc2hvd3Mgc29waGlzdGljYXRpb24pXG4gIGNvbnN0IGhhc05vdEFjdGlvbiA9IHN0YXRlbWVudHMuc29tZShzID0+IHMuTm90QWN0aW9uKTtcbiAgaWYgKGhhc05vdEFjdGlvbikgc2NvcmUgKz0gNTtcblxuICAvLyBCb251cyBmb3IgcHJvdGVjdGluZyBoaWdoLXJpc2sgc2VydmljZXNcbiAgZm9yIChjb25zdCBzdG10IG9mIHN0YXRlbWVudHMpIHtcbiAgICBpZiAoc3RtdC5FZmZlY3QgPT09ICdEZW55Jykge1xuICAgICAgY29uc3QgYWN0aW9ucyA9IEFycmF5LmlzQXJyYXkoc3RtdC5BY3Rpb24pID8gc3RtdC5BY3Rpb24gOiAoc3RtdC5BY3Rpb24gPyBbc3RtdC5BY3Rpb25dIDogW10pO1xuICAgICAgZm9yIChjb25zdCBhY3Rpb24gb2YgYWN0aW9ucykge1xuICAgICAgICBpZiAodHlwZW9mIGFjdGlvbiA9PT0gJ3N0cmluZycpIHtcbiAgICAgICAgICBjb25zdCBzZXJ2aWNlID0gYWN0aW9uLnNwbGl0KCc6JylbMF07XG4gICAgICAgICAgaWYgKEhJR0hfUklTS19TRVJWSUNFUy5pbmNsdWRlcyhzZXJ2aWNlKSkge1xuICAgICAgICAgICAgc2NvcmUgKz0gMjtcbiAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICByZXR1cm4gTWF0aC5tYXgoMCwgTWF0aC5taW4oMTAwLCBzY29yZSkpO1xufVxuXG5mdW5jdGlvbiBnZW5lcmF0ZVN1Z2dlc3Rpb25zKHN0YXRlbWVudHM6IFJlY29yZDxzdHJpbmcsIHVua25vd24+W10pOiBzdHJpbmdbXSB7XG4gIGNvbnN0IHN1Z2dlc3Rpb25zOiBzdHJpbmdbXSA9IFtdO1xuXG4gIC8vIENoZWNrIGZvciByZWdpb24gcmVzdHJpY3Rpb25zXG4gIGNvbnN0IGhhc1JlZ2lvblJlc3RyaWN0aW9uID0gc3RhdGVtZW50cy5zb21lKHMgPT4ge1xuICAgIGNvbnN0IGNvbmQgPSBzLkNvbmRpdGlvbiBhcyBSZWNvcmQ8c3RyaW5nLCBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPj4gfCB1bmRlZmluZWQ7XG4gICAgcmV0dXJuIGNvbmQgJiYgT2JqZWN0LnZhbHVlcyhjb25kKS5zb21lKHYgPT4gdiAmJiB2Wydhd3M6UmVxdWVzdGVkUmVnaW9uJ10pO1xuICB9KTtcbiAgaWYgKCFoYXNSZWdpb25SZXN0cmljdGlvbikge1xuICAgIHN1Z2dlc3Rpb25zLnB1c2goJ0NvbnNpZGVyIGFkZGluZyByZWdpb24gcmVzdHJpY3Rpb25zIHRvIGxpbWl0IHdoZXJlIHJlc291cmNlcyBjYW4gYmUgY3JlYXRlZCcpO1xuICB9XG5cbiAgLy8gQ2hlY2sgZm9yIHJvb3QgdXNlciBwcm90ZWN0aW9uXG4gIGNvbnN0IGhhc1Jvb3RQcm90ZWN0aW9uID0gc3RhdGVtZW50cy5zb21lKHMgPT4ge1xuICAgIGNvbnN0IGNvbmQgPSBzLkNvbmRpdGlvbiBhcyBSZWNvcmQ8c3RyaW5nLCBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPj4gfCB1bmRlZmluZWQ7XG4gICAgaWYgKCFjb25kKSByZXR1cm4gZmFsc2U7XG4gICAgcmV0dXJuIEpTT04uc3RyaW5naWZ5KGNvbmQpLmluY2x1ZGVzKCdyb290Jyk7XG4gIH0pO1xuICBpZiAoIWhhc1Jvb3RQcm90ZWN0aW9uKSB7XG4gICAgc3VnZ2VzdGlvbnMucHVzaCgnQ29uc2lkZXIgYWRkaW5nIHByb3RlY3Rpb24gYWdhaW5zdCByb290IHVzZXIgYWN0aW9ucycpO1xuICB9XG5cbiAgLy8gQ2hlY2sgZm9yIENsb3VkVHJhaWwgcHJvdGVjdGlvblxuICBjb25zdCBoYXNDbG91ZFRyYWlsUHJvdGVjdGlvbiA9IHN0YXRlbWVudHMuc29tZShzID0+IHtcbiAgICBjb25zdCBhY3Rpb25zID0gQXJyYXkuaXNBcnJheShzLkFjdGlvbikgPyBzLkFjdGlvbiA6IFtzLkFjdGlvbl07XG4gICAgcmV0dXJuIGFjdGlvbnMuc29tZSgoYTogdW5rbm93bikgPT4gdHlwZW9mIGEgPT09ICdzdHJpbmcnICYmIGEuaW5jbHVkZXMoJ2Nsb3VkdHJhaWwnKSk7XG4gIH0pO1xuICBpZiAoIWhhc0Nsb3VkVHJhaWxQcm90ZWN0aW9uKSB7XG4gICAgc3VnZ2VzdGlvbnMucHVzaCgnQ29uc2lkZXIgcHJvdGVjdGluZyBDbG91ZFRyYWlsIGZyb20gYmVpbmcgZGlzYWJsZWQgb3IgZGVsZXRlZCcpO1xuICB9XG5cbiAgLy8gQ2hlY2sgZm9yIGhpZ2gtcmlzayBzZXJ2aWNlIHJlc3RyaWN0aW9uc1xuICBjb25zdCByZXN0cmljdGVkU2VydmljZXMgPSBuZXcgU2V0PHN0cmluZz4oKTtcbiAgZm9yIChjb25zdCBzdG10IG9mIHN0YXRlbWVudHMpIHtcbiAgICBpZiAoc3RtdC5FZmZlY3QgPT09ICdEZW55Jykge1xuICAgICAgY29uc3QgYWN0aW9ucyA9IEFycmF5LmlzQXJyYXkoc3RtdC5BY3Rpb24pID8gc3RtdC5BY3Rpb24gOiAoc3RtdC5BY3Rpb24gPyBbc3RtdC5BY3Rpb25dIDogW10pO1xuICAgICAgZm9yIChjb25zdCBhY3Rpb24gb2YgYWN0aW9ucykge1xuICAgICAgICBpZiAodHlwZW9mIGFjdGlvbiA9PT0gJ3N0cmluZycpIHtcbiAgICAgICAgICByZXN0cmljdGVkU2VydmljZXMuYWRkKGFjdGlvbi5zcGxpdCgnOicpWzBdKTtcbiAgICAgICAgfVxuICAgICAgfVxuICAgIH1cbiAgfVxuICBcbiAgY29uc3QgdW5yZXN0cmljdGVkID0gSElHSF9SSVNLX1NFUlZJQ0VTLmZpbHRlcihzID0+ICFyZXN0cmljdGVkU2VydmljZXMuaGFzKHMpKTtcbiAgaWYgKHVucmVzdHJpY3RlZC5sZW5ndGggPiAwICYmIHVucmVzdHJpY3RlZC5sZW5ndGggPD0gNSkge1xuICAgIHN1Z2dlc3Rpb25zLnB1c2goYENvbnNpZGVyIHJlc3RyaWN0aW5nIHRoZXNlIGhpZ2gtcmlzayBzZXJ2aWNlczogJHt1bnJlc3RyaWN0ZWQuc2xpY2UoMCwgMykuam9pbignLCAnKX1gKTtcbiAgfVxuXG4gIC8vIENoZWNrIGZvciBNRkEgcmVxdWlyZW1lbnRzXG4gIGNvbnN0IGhhc01GQVJlcXVpcmVtZW50ID0gc3RhdGVtZW50cy5zb21lKHMgPT4ge1xuICAgIGNvbnN0IGNvbmQgPSBzLkNvbmRpdGlvbiBhcyBSZWNvcmQ8c3RyaW5nLCBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPj4gfCB1bmRlZmluZWQ7XG4gICAgcmV0dXJuIGNvbmQgJiYgSlNPTi5zdHJpbmdpZnkoY29uZCkuaW5jbHVkZXMoJ011bHRpRmFjdG9yQXV0aCcpO1xuICB9KTtcbiAgaWYgKCFoYXNNRkFSZXF1aXJlbWVudCkge1xuICAgIHN1Z2dlc3Rpb25zLnB1c2goJ0NvbnNpZGVyIHJlcXVpcmluZyBNRkEgZm9yIHNlbnNpdGl2ZSBvcGVyYXRpb25zJyk7XG4gIH1cblxuICByZXR1cm4gc3VnZ2VzdGlvbnMuc2xpY2UoMCwgNSk7IC8vIExpbWl0IHRvIDUgc3VnZ2VzdGlvbnNcbn1cblxuZnVuY3Rpb24gdmFsaWRhdGVTQ1AocG9saWN5OiB1bmtub3duKTogVmFsaWRhdGlvblJlc3VsdCB7XG4gIGNvbnN0IGVycm9yczogc3RyaW5nW10gPSBbXTtcbiAgY29uc3Qgd2FybmluZ3M6IHN0cmluZ1tdID0gW107XG4gIGNvbnN0IGluZm86IHN0cmluZ1tdID0gW107XG4gIGxldCBzZWN1cml0eVNjb3JlID0gMDtcbiAgbGV0IHN1Z2dlc3Rpb25zOiBzdHJpbmdbXSA9IFtdO1xuXG4gIC8vIENoZWNrIGlmIGl0J3MgYW4gb2JqZWN0XG4gIGlmICghcG9saWN5IHx8IHR5cGVvZiBwb2xpY3kgIT09ICdvYmplY3QnKSB7XG4gICAgZXJyb3JzLnB1c2goJ1BvbGljeSBtdXN0IGJlIGEgSlNPTiBvYmplY3QnKTtcbiAgICByZXR1cm4geyB2YWxpZDogZmFsc2UsIGVycm9ycywgd2FybmluZ3MsIGluZm8sIHNlY3VyaXR5U2NvcmU6IDAsIHN1Z2dlc3Rpb25zOiBbXSB9O1xuICB9XG5cbiAgY29uc3QgcCA9IHBvbGljeSBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPjtcblxuICAvLyBDaGVjayBmb3IgdW5leHBlY3RlZCB0b3AtbGV2ZWwgZmllbGRzXG4gIGNvbnN0IHZhbGlkVG9wTGV2ZWxGaWVsZHMgPSBbJ1ZlcnNpb24nLCAnSWQnLCAnU3RhdGVtZW50J107XG4gIGZvciAoY29uc3Qga2V5IG9mIE9iamVjdC5rZXlzKHApKSB7XG4gICAgaWYgKCF2YWxpZFRvcExldmVsRmllbGRzLmluY2x1ZGVzKGtleSkpIHtcbiAgICAgIHdhcm5pbmdzLnB1c2goYFVuZXhwZWN0ZWQgdG9wLWxldmVsIGZpZWxkOiBcIiR7a2V5fVwiYCk7XG4gICAgfVxuICB9XG5cbiAgLy8gQ2hlY2sgVmVyc2lvblxuICBpZiAoIXAuVmVyc2lvbikge1xuICAgIGVycm9ycy5wdXNoKCdNaXNzaW5nIHJlcXVpcmVkIGZpZWxkOiBWZXJzaW9uJyk7XG4gIH0gZWxzZSBpZiAocC5WZXJzaW9uICE9PSAnMjAxMi0xMC0xNycpIHtcbiAgICBpZiAocC5WZXJzaW9uID09PSAnMjAwOC0xMC0xNycpIHtcbiAgICAgIHdhcm5pbmdzLnB1c2goJ1ZlcnNpb24gXCIyMDA4LTEwLTE3XCIgaXMgb3V0ZGF0ZWQuIFVzZSBcIjIwMTItMTAtMTdcIicpO1xuICAgIH0gZWxzZSB7XG4gICAgICBlcnJvcnMucHVzaChgSW52YWxpZCBWZXJzaW9uOiBcIiR7cC5WZXJzaW9ufVwiLiBNdXN0IGJlIFwiMjAxMi0xMC0xN1wiYCk7XG4gICAgfVxuICB9XG5cbiAgLy8gQ2hlY2sgSWQgKG9wdGlvbmFsIGJ1dCB2YWxpZGF0ZSBpZiBwcmVzZW50KVxuICBpZiAocC5JZCAhPT0gdW5kZWZpbmVkICYmIHR5cGVvZiBwLklkICE9PSAnc3RyaW5nJykge1xuICAgIGVycm9ycy5wdXNoKCdJZCBtdXN0IGJlIGEgc3RyaW5nJyk7XG4gIH1cblxuICAvLyBDaGVjayBTdGF0ZW1lbnRcbiAgaWYgKCFwLlN0YXRlbWVudCkge1xuICAgIGVycm9ycy5wdXNoKCdNaXNzaW5nIHJlcXVpcmVkIGZpZWxkOiBTdGF0ZW1lbnQnKTtcbiAgICByZXR1cm4geyB2YWxpZDogZmFsc2UsIGVycm9ycywgd2FybmluZ3MsIGluZm8sIHNlY3VyaXR5U2NvcmU6IDAsIHN1Z2dlc3Rpb25zOiBbXSB9O1xuICB9XG4gIFxuICBpZiAoIUFycmF5LmlzQXJyYXkocC5TdGF0ZW1lbnQpKSB7XG4gICAgZXJyb3JzLnB1c2goJ1N0YXRlbWVudCBtdXN0IGJlIGFuIGFycmF5Jyk7XG4gICAgcmV0dXJuIHsgdmFsaWQ6IGZhbHNlLCBlcnJvcnMsIHdhcm5pbmdzLCBpbmZvLCBzZWN1cml0eVNjb3JlOiAwLCBzdWdnZXN0aW9uczogW10gfTtcbiAgfVxuXG4gIGNvbnN0IHN0YXRlbWVudHMgPSBwLlN0YXRlbWVudCBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPltdO1xuICBcbiAgaWYgKHN0YXRlbWVudHMubGVuZ3RoID09PSAwKSB7XG4gICAgZXJyb3JzLnB1c2goJ1N0YXRlbWVudCBhcnJheSBjYW5ub3QgYmUgZW1wdHknKTtcbiAgICByZXR1cm4geyB2YWxpZDogZmFsc2UsIGVycm9ycywgd2FybmluZ3MsIGluZm8sIHNlY3VyaXR5U2NvcmU6IDAsIHN1Z2dlc3Rpb25zOiBbXSB9O1xuICB9XG5cbiAgLy8gQ2hlY2sgcG9saWN5IHNpemUgKFNDUCBsaW1pdCBpcyA1MTIwIGJ5dGVzKVxuICBjb25zdCBwb2xpY3lTaXplID0gSlNPTi5zdHJpbmdpZnkocG9saWN5KS5sZW5ndGg7XG4gIGlmIChwb2xpY3lTaXplID4gNTEyMCkge1xuICAgIGVycm9ycy5wdXNoKGBQb2xpY3kgc2l6ZSAoJHtwb2xpY3lTaXplfSBieXRlcykgZXhjZWVkcyBTQ1AgbGltaXQgb2YgNTEyMCBieXRlc2ApO1xuICB9IGVsc2UgaWYgKHBvbGljeVNpemUgPiA0MDAwKSB7XG4gICAgd2FybmluZ3MucHVzaChgUG9saWN5IHNpemUgKCR7cG9saWN5U2l6ZX0gYnl0ZXMpIGlzIGFwcHJvYWNoaW5nIFNDUCBsaW1pdCBvZiA1MTIwIGJ5dGVzYCk7XG4gIH1cbiAgaW5mby5wdXNoKGBQb2xpY3kgc2l6ZTogJHtwb2xpY3lTaXplfSBieXRlcyAobGltaXQ6IDUxMjApYCk7XG5cbiAgLy8gVHJhY2sgU2lkcyBmb3IgdW5pcXVlbmVzc1xuICBjb25zdCBzaWRzID0gbmV3IFNldDxzdHJpbmc+KCk7XG5cbiAgc3RhdGVtZW50cy5mb3JFYWNoKChzdG10LCBpbmRleCkgPT4ge1xuICAgIGNvbnN0IHN0bXRQcmVmaXggPSBgU3RhdGVtZW50WyR7aW5kZXh9XWA7XG4gICAgY29uc3QgdmFsaWRTdGF0ZW1lbnRGaWVsZHMgPSBbJ1NpZCcsICdFZmZlY3QnLCAnUHJpbmNpcGFsJywgJ05vdFByaW5jaXBhbCcsICdBY3Rpb24nLCAnTm90QWN0aW9uJywgJ1Jlc291cmNlJywgJ05vdFJlc291cmNlJywgJ0NvbmRpdGlvbiddO1xuXG4gICAgLy8gQ2hlY2sgZm9yIHVuZXhwZWN0ZWQgZmllbGRzXG4gICAgZm9yIChjb25zdCBrZXkgb2YgT2JqZWN0LmtleXMoc3RtdCkpIHtcbiAgICAgIGlmICghdmFsaWRTdGF0ZW1lbnRGaWVsZHMuaW5jbHVkZXMoa2V5KSkge1xuICAgICAgICB3YXJuaW5ncy5wdXNoKGAke3N0bXRQcmVmaXh9OiBVbmV4cGVjdGVkIGZpZWxkIFwiJHtrZXl9XCJgKTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBDaGVjayBTaWRcbiAgICBpZiAoc3RtdC5TaWQpIHtcbiAgICAgIGlmICh0eXBlb2Ygc3RtdC5TaWQgIT09ICdzdHJpbmcnKSB7XG4gICAgICAgIGVycm9ycy5wdXNoKGAke3N0bXRQcmVmaXh9OiBTaWQgbXVzdCBiZSBhIHN0cmluZ2ApO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgaWYgKHNpZHMuaGFzKHN0bXQuU2lkKSkge1xuICAgICAgICAgIGVycm9ycy5wdXNoKGAke3N0bXRQcmVmaXh9OiBEdXBsaWNhdGUgU2lkIFwiJHtzdG10LlNpZH1cImApO1xuICAgICAgICB9XG4gICAgICAgIHNpZHMuYWRkKHN0bXQuU2lkKTtcbiAgICAgICAgXG4gICAgICAgIC8vIENoZWNrIFNpZCBmb3JtYXRcbiAgICAgICAgaWYgKCFzdG10LlNpZC5tYXRjaCgvXltBLVphLXowLTldKyQvKSkge1xuICAgICAgICAgIHdhcm5pbmdzLnB1c2goYCR7c3RtdFByZWZpeH06IFNpZCBzaG91bGQgY29udGFpbiBvbmx5IGFscGhhbnVtZXJpYyBjaGFyYWN0ZXJzYCk7XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9IGVsc2Uge1xuICAgICAgd2FybmluZ3MucHVzaChgJHtzdG10UHJlZml4fTogQ29uc2lkZXIgYWRkaW5nIGEgU2lkIGZvciBiZXR0ZXIgcmVhZGFiaWxpdHlgKTtcbiAgICB9XG5cbiAgICAvLyBDaGVjayBFZmZlY3RcbiAgICBpZiAoIXN0bXQuRWZmZWN0KSB7XG4gICAgICBlcnJvcnMucHVzaChgJHtzdG10UHJlZml4fTogTWlzc2luZyByZXF1aXJlZCBmaWVsZDogRWZmZWN0YCk7XG4gICAgfSBlbHNlIGlmIChzdG10LkVmZmVjdCAhPT0gJ0FsbG93JyAmJiBzdG10LkVmZmVjdCAhPT0gJ0RlbnknKSB7XG4gICAgICBlcnJvcnMucHVzaChgJHtzdG10UHJlZml4fTogRWZmZWN0IG11c3QgYmUgXCJBbGxvd1wiIG9yIFwiRGVueVwiYCk7XG4gICAgfSBlbHNlIGlmIChzdG10LkVmZmVjdCA9PT0gJ0FsbG93Jykge1xuICAgICAgd2FybmluZ3MucHVzaChgJHtzdG10UHJlZml4fTogU0NQcyB0eXBpY2FsbHkgdXNlIERlbnkgc3RhdGVtZW50cy4gQWxsb3cgaW4gU0NQcyBvbmx5IGxpbWl0cyB0aGUgbWF4aW11bSBwZXJtaXNzaW9ucy5gKTtcbiAgICB9XG5cbiAgICAvLyBDaGVjayBQcmluY2lwYWwgKFNDUHMgc2hvdWxkIG5vdCBoYXZlIFByaW5jaXBhbClcbiAgICBpZiAoc3RtdC5QcmluY2lwYWwgIT09IHVuZGVmaW5lZCkge1xuICAgICAgd2FybmluZ3MucHVzaChgJHtzdG10UHJlZml4fTogU0NQcyBzaG91bGQgbm90IGluY2x1ZGUgUHJpbmNpcGFsLiBTQ1BzIGFwcGx5IHRvIGFsbCBwcmluY2lwYWxzIGluIHRoZSBhY2NvdW50LmApO1xuICAgIH1cbiAgICBpZiAoc3RtdC5Ob3RQcmluY2lwYWwgIT09IHVuZGVmaW5lZCkge1xuICAgICAgd2FybmluZ3MucHVzaChgJHtzdG10UHJlZml4fTogU0NQcyBzaG91bGQgbm90IGluY2x1ZGUgTm90UHJpbmNpcGFsLmApO1xuICAgIH1cblxuICAgIC8vIENoZWNrIEFjdGlvbi9Ob3RBY3Rpb25cbiAgICBjb25zdCBoYXNBY3Rpb24gPSBzdG10LkFjdGlvbiAhPT0gdW5kZWZpbmVkO1xuICAgIGNvbnN0IGhhc05vdEFjdGlvbiA9IHN0bXQuTm90QWN0aW9uICE9PSB1bmRlZmluZWQ7XG4gICAgXG4gICAgaWYgKCFoYXNBY3Rpb24gJiYgIWhhc05vdEFjdGlvbikge1xuICAgICAgZXJyb3JzLnB1c2goYCR7c3RtdFByZWZpeH06IE11c3QgaGF2ZSBlaXRoZXIgQWN0aW9uIG9yIE5vdEFjdGlvbmApO1xuICAgIH0gZWxzZSBpZiAoaGFzQWN0aW9uICYmIGhhc05vdEFjdGlvbikge1xuICAgICAgZXJyb3JzLnB1c2goYCR7c3RtdFByZWZpeH06IENhbm5vdCBoYXZlIGJvdGggQWN0aW9uIGFuZCBOb3RBY3Rpb25gKTtcbiAgICB9IGVsc2Uge1xuICAgICAgY29uc3QgYWN0aW9uRmllbGQgPSBoYXNBY3Rpb24gPyAnQWN0aW9uJyA6ICdOb3RBY3Rpb24nO1xuICAgICAgY29uc3QgYWN0aW9ucyA9IEFycmF5LmlzQXJyYXkoc3RtdFthY3Rpb25GaWVsZF0pID8gc3RtdFthY3Rpb25GaWVsZF0gOiBbc3RtdFthY3Rpb25GaWVsZF1dO1xuICAgICAgXG4gICAgICBpZiAoYWN0aW9ucy5sZW5ndGggPT09IDApIHtcbiAgICAgICAgZXJyb3JzLnB1c2goYCR7c3RtdFByZWZpeH06ICR7YWN0aW9uRmllbGR9IGNhbm5vdCBiZSBlbXB0eWApO1xuICAgICAgfVxuICAgICAgXG4gICAgICBmb3IgKGNvbnN0IGFjdGlvbiBvZiBhY3Rpb25zKSB7XG4gICAgICAgIGlmICh0eXBlb2YgYWN0aW9uICE9PSAnc3RyaW5nJykge1xuICAgICAgICAgIGVycm9ycy5wdXNoKGAke3N0bXRQcmVmaXh9OiAke2FjdGlvbkZpZWxkfSBtdXN0IGJlIGEgc3RyaW5nIG9yIGFycmF5IG9mIHN0cmluZ3NgKTtcbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICB2YWxpZGF0ZUFjdGlvbihhY3Rpb24sIHN0bXRQcmVmaXgsIGVycm9ycywgd2FybmluZ3MpO1xuICAgICAgICB9XG4gICAgICB9XG5cbiAgICAgIC8vIEluZm8gYWJvdXQgTm90QWN0aW9uIHVzYWdlXG4gICAgICBpZiAoaGFzTm90QWN0aW9uKSB7XG4gICAgICAgIGluZm8ucHVzaChgJHtzdG10UHJlZml4fTogVXNlcyBOb3RBY3Rpb24gLSBkZW5pZXMgYWxsIGFjdGlvbnMgRVhDRVBUIHRob3NlIGxpc3RlZGApO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIENoZWNrIFJlc291cmNlL05vdFJlc291cmNlXG4gICAgY29uc3QgaGFzUmVzb3VyY2UgPSBzdG10LlJlc291cmNlICE9PSB1bmRlZmluZWQ7XG4gICAgY29uc3QgaGFzTm90UmVzb3VyY2UgPSBzdG10Lk5vdFJlc291cmNlICE9PSB1bmRlZmluZWQ7XG4gICAgXG4gICAgaWYgKCFoYXNSZXNvdXJjZSAmJiAhaGFzTm90UmVzb3VyY2UpIHtcbiAgICAgIGVycm9ycy5wdXNoKGAke3N0bXRQcmVmaXh9OiBNdXN0IGhhdmUgZWl0aGVyIFJlc291cmNlIG9yIE5vdFJlc291cmNlYCk7XG4gICAgfSBlbHNlIGlmIChoYXNSZXNvdXJjZSAmJiBoYXNOb3RSZXNvdXJjZSkge1xuICAgICAgZXJyb3JzLnB1c2goYCR7c3RtdFByZWZpeH06IENhbm5vdCBoYXZlIGJvdGggUmVzb3VyY2UgYW5kIE5vdFJlc291cmNlYCk7XG4gICAgfSBlbHNlIHtcbiAgICAgIGNvbnN0IHJlc291cmNlRmllbGQgPSBoYXNSZXNvdXJjZSA/ICdSZXNvdXJjZScgOiAnTm90UmVzb3VyY2UnO1xuICAgICAgdmFsaWRhdGVSZXNvdXJjZShzdG10W3Jlc291cmNlRmllbGRdLCBzdG10UHJlZml4LCBlcnJvcnMsIHdhcm5pbmdzKTtcbiAgICAgIFxuICAgICAgLy8gU0NQIGJlc3QgcHJhY3RpY2U6IFJlc291cmNlIHNob3VsZCB0eXBpY2FsbHkgYmUgXCIqXCJcbiAgICAgIGNvbnN0IHJlc291cmNlcyA9IEFycmF5LmlzQXJyYXkoc3RtdFtyZXNvdXJjZUZpZWxkXSkgPyBzdG10W3Jlc291cmNlRmllbGRdIDogW3N0bXRbcmVzb3VyY2VGaWVsZF1dO1xuICAgICAgaWYgKCFyZXNvdXJjZXMuaW5jbHVkZXMoJyonKSAmJiBzdG10LkVmZmVjdCA9PT0gJ0RlbnknKSB7XG4gICAgICAgIGluZm8ucHVzaChgJHtzdG10UHJlZml4fTogQ29uc2lkZXIgdXNpbmcgUmVzb3VyY2U6IFwiKlwiIGZvciBEZW55IHN0YXRlbWVudHMgaW4gU0NQc2ApO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIENoZWNrIENvbmRpdGlvblxuICAgIGlmIChzdG10LkNvbmRpdGlvbiAhPT0gdW5kZWZpbmVkKSB7XG4gICAgICB2YWxpZGF0ZUNvbmRpdGlvbihzdG10LkNvbmRpdGlvbiwgc3RtdFByZWZpeCwgZXJyb3JzLCB3YXJuaW5ncywgaW5mbyk7XG4gICAgfVxuICB9KTtcblxuICAvLyBDYWxjdWxhdGUgc2VjdXJpdHkgc2NvcmUgYW5kIGdlbmVyYXRlIHN1Z2dlc3Rpb25zXG4gIGlmIChlcnJvcnMubGVuZ3RoID09PSAwKSB7XG4gICAgc2VjdXJpdHlTY29yZSA9IGNhbGN1bGF0ZVNlY3VyaXR5U2NvcmUocCwgc3RhdGVtZW50cyk7XG4gICAgc3VnZ2VzdGlvbnMgPSBnZW5lcmF0ZVN1Z2dlc3Rpb25zKHN0YXRlbWVudHMpO1xuICB9XG5cbiAgcmV0dXJuIHtcbiAgICB2YWxpZDogZXJyb3JzLmxlbmd0aCA9PT0gMCxcbiAgICBlcnJvcnMsXG4gICAgd2FybmluZ3MsXG4gICAgaW5mbyxcbiAgICBzZWN1cml0eVNjb3JlLFxuICAgIHN1Z2dlc3Rpb25zLFxuICB9O1xufVxuXG4vLyBTQ1AgU2ltdWxhdGlvbiB0eXBlcyBhbmQgZnVuY3Rpb25zXG5pbnRlcmZhY2UgVGVzdENhc2Uge1xuICBhY3Rpb246IHN0cmluZztcbiAgcmVzb3VyY2U/OiBzdHJpbmc7XG4gIHJlZ2lvbj86IHN0cmluZztcbiAgY29uZGl0aW9ucz86IFJlY29yZDxzdHJpbmcsIHN0cmluZz47XG4gIGRlc2NyaXB0aW9uPzogc3RyaW5nO1xufVxuXG5pbnRlcmZhY2UgU2ltdWxhdGlvblJlc3VsdCB7XG4gIHRlc3RDYXNlOiBUZXN0Q2FzZTtcbiAgZGVjaXNpb246ICdBTExPVycgfCAnREVOWScgfCAnSU1QTElDSVRfREVOWSc7XG4gIG1hdGNoZWRTdGF0ZW1lbnQ/OiBzdHJpbmc7XG4gIHJlYXNvbjogc3RyaW5nO1xufVxuXG5mdW5jdGlvbiBtYXRjaGVzQWN0aW9uKHN0bXRBY3Rpb25zOiBzdHJpbmcgfCBzdHJpbmdbXSwgdGVzdEFjdGlvbjogc3RyaW5nKTogYm9vbGVhbiB7XG4gIGNvbnN0IGFjdGlvbnMgPSBBcnJheS5pc0FycmF5KHN0bXRBY3Rpb25zKSA/IHN0bXRBY3Rpb25zIDogW3N0bXRBY3Rpb25zXTtcbiAgY29uc3QgW3Rlc3RTZXJ2aWNlLCB0ZXN0T3BdID0gdGVzdEFjdGlvbi5zcGxpdCgnOicpO1xuICBcbiAgZm9yIChjb25zdCBhY3Rpb24gb2YgYWN0aW9ucykge1xuICAgIGlmIChhY3Rpb24gPT09ICcqJykgcmV0dXJuIHRydWU7XG4gICAgY29uc3QgW3NlcnZpY2UsIG9wXSA9IGFjdGlvbi5zcGxpdCgnOicpO1xuICAgIFxuICAgIC8vIFNlcnZpY2UgbWF0Y2hcbiAgICBpZiAoc2VydmljZSAhPT0gJyonICYmIHNlcnZpY2UudG9Mb3dlckNhc2UoKSAhPT0gdGVzdFNlcnZpY2UudG9Mb3dlckNhc2UoKSkgY29udGludWU7XG4gICAgXG4gICAgLy8gT3BlcmF0aW9uIG1hdGNoIHdpdGggd2lsZGNhcmQgc3VwcG9ydFxuICAgIGlmIChvcCA9PT0gJyonKSByZXR1cm4gdHJ1ZTtcbiAgICBpZiAob3AuaW5jbHVkZXMoJyonKSkge1xuICAgICAgY29uc3QgcmVnZXggPSBuZXcgUmVnRXhwKCdeJyArIG9wLnJlcGxhY2UoL1xcKi9nLCAnLionKSArICckJywgJ2knKTtcbiAgICAgIGlmIChyZWdleC50ZXN0KHRlc3RPcCkpIHJldHVybiB0cnVlO1xuICAgIH0gZWxzZSBpZiAob3AudG9Mb3dlckNhc2UoKSA9PT0gdGVzdE9wLnRvTG93ZXJDYXNlKCkpIHtcbiAgICAgIHJldHVybiB0cnVlO1xuICAgIH1cbiAgfVxuICByZXR1cm4gZmFsc2U7XG59XG5cbmZ1bmN0aW9uIG1hdGNoZXNSZXNvdXJjZShzdG10UmVzb3VyY2VzOiBzdHJpbmcgfCBzdHJpbmdbXSwgdGVzdFJlc291cmNlOiBzdHJpbmcpOiBib29sZWFuIHtcbiAgY29uc3QgcmVzb3VyY2VzID0gQXJyYXkuaXNBcnJheShzdG10UmVzb3VyY2VzKSA/IHN0bXRSZXNvdXJjZXMgOiBbc3RtdFJlc291cmNlc107XG4gIFxuICBmb3IgKGNvbnN0IHJlc291cmNlIG9mIHJlc291cmNlcykge1xuICAgIGlmIChyZXNvdXJjZSA9PT0gJyonKSByZXR1cm4gdHJ1ZTtcbiAgICBpZiAocmVzb3VyY2UuaW5jbHVkZXMoJyonKSkge1xuICAgICAgY29uc3QgcmVnZXggPSBuZXcgUmVnRXhwKCdeJyArIHJlc291cmNlLnJlcGxhY2UoL1xcKi9nLCAnLionKSArICckJyk7XG4gICAgICBpZiAocmVnZXgudGVzdCh0ZXN0UmVzb3VyY2UpKSByZXR1cm4gdHJ1ZTtcbiAgICB9IGVsc2UgaWYgKHJlc291cmNlID09PSB0ZXN0UmVzb3VyY2UpIHtcbiAgICAgIHJldHVybiB0cnVlO1xuICAgIH1cbiAgfVxuICByZXR1cm4gZmFsc2U7XG59XG5cbmZ1bmN0aW9uIGV2YWx1YXRlQ29uZGl0aW9uKGNvbmRpdGlvbjogUmVjb3JkPHN0cmluZywgUmVjb3JkPHN0cmluZywgdW5rbm93bj4+LCB0ZXN0Q2FzZTogVGVzdENhc2UpOiBib29sZWFuIHtcbiAgZm9yIChjb25zdCBbb3BlcmF0b3IsIGtleXNdIG9mIE9iamVjdC5lbnRyaWVzKGNvbmRpdGlvbikpIHtcbiAgICBmb3IgKGNvbnN0IFtrZXksIHZhbHVlXSBvZiBPYmplY3QuZW50cmllcyhrZXlzKSkge1xuICAgICAgY29uc3QgdmFsdWVzID0gQXJyYXkuaXNBcnJheSh2YWx1ZSkgPyB2YWx1ZSA6IFt2YWx1ZV07XG4gICAgICBcbiAgICAgIC8vIEdldCB0ZXN0IHZhbHVlIGJhc2VkIG9uIGNvbmRpdGlvbiBrZXlcbiAgICAgIGxldCB0ZXN0VmFsdWU6IHN0cmluZyB8IHVuZGVmaW5lZDtcbiAgICAgIGlmIChrZXkgPT09ICdhd3M6UmVxdWVzdGVkUmVnaW9uJykge1xuICAgICAgICB0ZXN0VmFsdWUgPSB0ZXN0Q2FzZS5yZWdpb247XG4gICAgICB9IGVsc2UgaWYgKGtleS5zdGFydHNXaXRoKCdlYzI6SW5zdGFuY2VUeXBlJykpIHtcbiAgICAgICAgdGVzdFZhbHVlID0gdGVzdENhc2UuY29uZGl0aW9ucz8uaW5zdGFuY2VUeXBlO1xuICAgICAgfSBlbHNlIGlmICh0ZXN0Q2FzZS5jb25kaXRpb25zKSB7XG4gICAgICAgIHRlc3RWYWx1ZSA9IHRlc3RDYXNlLmNvbmRpdGlvbnNba2V5XTtcbiAgICAgIH1cblxuICAgICAgaWYgKCF0ZXN0VmFsdWUpIGNvbnRpbnVlOyAvLyBDYW4ndCBldmFsdWF0ZSB3aXRob3V0IHRlc3QgdmFsdWVcblxuICAgICAgLy8gRXZhbHVhdGUgYmFzZWQgb24gb3BlcmF0b3JcbiAgICAgIHN3aXRjaCAob3BlcmF0b3IpIHtcbiAgICAgICAgY2FzZSAnU3RyaW5nRXF1YWxzJzpcbiAgICAgICAgICBpZiAoIXZhbHVlcy5pbmNsdWRlcyh0ZXN0VmFsdWUpKSByZXR1cm4gZmFsc2U7XG4gICAgICAgICAgYnJlYWs7XG4gICAgICAgIGNhc2UgJ1N0cmluZ05vdEVxdWFscyc6XG4gICAgICAgICAgaWYgKHZhbHVlcy5pbmNsdWRlcyh0ZXN0VmFsdWUpKSByZXR1cm4gZmFsc2U7XG4gICAgICAgICAgYnJlYWs7XG4gICAgICAgIGNhc2UgJ1N0cmluZ0xpa2UnOlxuICAgICAgICAgIGNvbnN0IG1hdGNoZXNMaWtlID0gdmFsdWVzLnNvbWUodiA9PiB7XG4gICAgICAgICAgICBpZiAodHlwZW9mIHYgIT09ICdzdHJpbmcnKSByZXR1cm4gZmFsc2U7XG4gICAgICAgICAgICBjb25zdCByZWdleCA9IG5ldyBSZWdFeHAoJ14nICsgdi5yZXBsYWNlKC9cXCovZywgJy4qJykgKyAnJCcpO1xuICAgICAgICAgICAgcmV0dXJuIHJlZ2V4LnRlc3QodGVzdFZhbHVlISk7XG4gICAgICAgICAgfSk7XG4gICAgICAgICAgaWYgKCFtYXRjaGVzTGlrZSkgcmV0dXJuIGZhbHNlO1xuICAgICAgICAgIGJyZWFrO1xuICAgICAgICBjYXNlICdTdHJpbmdOb3RMaWtlJzpcbiAgICAgICAgICBjb25zdCBtYXRjaGVzTm90TGlrZSA9IHZhbHVlcy5zb21lKHYgPT4ge1xuICAgICAgICAgICAgaWYgKHR5cGVvZiB2ICE9PSAnc3RyaW5nJykgcmV0dXJuIGZhbHNlO1xuICAgICAgICAgICAgY29uc3QgcmVnZXggPSBuZXcgUmVnRXhwKCdeJyArIHYucmVwbGFjZSgvXFwqL2csICcuKicpICsgJyQnKTtcbiAgICAgICAgICAgIHJldHVybiByZWdleC50ZXN0KHRlc3RWYWx1ZSEpO1xuICAgICAgICAgIH0pO1xuICAgICAgICAgIGlmIChtYXRjaGVzTm90TGlrZSkgcmV0dXJuIGZhbHNlO1xuICAgICAgICAgIGJyZWFrO1xuICAgICAgfVxuICAgIH1cbiAgfVxuICByZXR1cm4gdHJ1ZTtcbn1cblxuZnVuY3Rpb24gc2ltdWxhdGVTQ1AocG9saWN5OiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiwgdGVzdENhc2VzOiBUZXN0Q2FzZVtdKTogU2ltdWxhdGlvblJlc3VsdFtdIHtcbiAgY29uc3QgcmVzdWx0czogU2ltdWxhdGlvblJlc3VsdFtdID0gW107XG4gIGNvbnN0IHN0YXRlbWVudHMgPSAocG9saWN5LlN0YXRlbWVudCB8fCBbXSkgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj5bXTtcblxuICBmb3IgKGNvbnN0IHRlc3RDYXNlIG9mIHRlc3RDYXNlcykge1xuICAgIGxldCBkZWNpc2lvbjogJ0FMTE9XJyB8ICdERU5ZJyB8ICdJTVBMSUNJVF9ERU5ZJyA9ICdJTVBMSUNJVF9ERU5ZJztcbiAgICBsZXQgbWF0Y2hlZFN0YXRlbWVudDogc3RyaW5nIHwgdW5kZWZpbmVkO1xuICAgIGxldCByZWFzb24gPSAnTm8gZXhwbGljaXQgYWxsb3cgb3IgZGVueSAtIGltcGxpY2l0IGRlbnknO1xuXG4gICAgZm9yIChjb25zdCBzdG10IG9mIHN0YXRlbWVudHMpIHtcbiAgICAgIGNvbnN0IGVmZmVjdCA9IHN0bXQuRWZmZWN0IGFzIHN0cmluZztcbiAgICAgIGNvbnN0IGhhc0FjdGlvbiA9IHN0bXQuQWN0aW9uICE9PSB1bmRlZmluZWQ7XG4gICAgICBjb25zdCBoYXNOb3RBY3Rpb24gPSBzdG10Lk5vdEFjdGlvbiAhPT0gdW5kZWZpbmVkO1xuICAgICAgY29uc3QgYWN0aW9uRmllbGQgPSBoYXNBY3Rpb24gPyBzdG10LkFjdGlvbiA6IHN0bXQuTm90QWN0aW9uO1xuICAgICAgXG4gICAgICAvLyBDaGVjayBpZiBhY3Rpb24gbWF0Y2hlc1xuICAgICAgbGV0IGFjdGlvbk1hdGNoZXMgPSBtYXRjaGVzQWN0aW9uKGFjdGlvbkZpZWxkIGFzIHN0cmluZyB8IHN0cmluZ1tdLCB0ZXN0Q2FzZS5hY3Rpb24pO1xuICAgICAgaWYgKGhhc05vdEFjdGlvbikgYWN0aW9uTWF0Y2hlcyA9ICFhY3Rpb25NYXRjaGVzO1xuXG4gICAgICBpZiAoIWFjdGlvbk1hdGNoZXMpIGNvbnRpbnVlO1xuXG4gICAgICAvLyBDaGVjayByZXNvdXJjZVxuICAgICAgY29uc3QgaGFzUmVzb3VyY2UgPSBzdG10LlJlc291cmNlICE9PSB1bmRlZmluZWQ7XG4gICAgICBjb25zdCByZXNvdXJjZUZpZWxkID0gaGFzUmVzb3VyY2UgPyBzdG10LlJlc291cmNlIDogc3RtdC5Ob3RSZXNvdXJjZTtcbiAgICAgIGNvbnN0IHRlc3RSZXNvdXJjZSA9IHRlc3RDYXNlLnJlc291cmNlIHx8ICcqJztcbiAgICAgIGxldCByZXNvdXJjZU1hdGNoZXMgPSBtYXRjaGVzUmVzb3VyY2UocmVzb3VyY2VGaWVsZCBhcyBzdHJpbmcgfCBzdHJpbmdbXSwgdGVzdFJlc291cmNlKTtcbiAgICAgIGlmICghaGFzUmVzb3VyY2UgJiYgc3RtdC5Ob3RSZXNvdXJjZSkgcmVzb3VyY2VNYXRjaGVzID0gIXJlc291cmNlTWF0Y2hlcztcblxuICAgICAgaWYgKCFyZXNvdXJjZU1hdGNoZXMpIGNvbnRpbnVlO1xuXG4gICAgICAvLyBDaGVjayBjb25kaXRpb25zXG4gICAgICBpZiAoc3RtdC5Db25kaXRpb24pIHtcbiAgICAgICAgY29uc3QgY29uZGl0aW9uTWF0Y2hlcyA9IGV2YWx1YXRlQ29uZGl0aW9uKFxuICAgICAgICAgIHN0bXQuQ29uZGl0aW9uIGFzIFJlY29yZDxzdHJpbmcsIFJlY29yZDxzdHJpbmcsIHVua25vd24+PixcbiAgICAgICAgICB0ZXN0Q2FzZVxuICAgICAgICApO1xuICAgICAgICBpZiAoIWNvbmRpdGlvbk1hdGNoZXMpIGNvbnRpbnVlO1xuICAgICAgfVxuXG4gICAgICAvLyBTdGF0ZW1lbnQgbWF0Y2hlc1xuICAgICAgbWF0Y2hlZFN0YXRlbWVudCA9IChzdG10LlNpZCBhcyBzdHJpbmcpIHx8IGBTdGF0ZW1lbnQgJHtzdGF0ZW1lbnRzLmluZGV4T2Yoc3RtdCl9YDtcbiAgICAgIFxuICAgICAgaWYgKGVmZmVjdCA9PT0gJ0RlbnknKSB7XG4gICAgICAgIGRlY2lzaW9uID0gJ0RFTlknO1xuICAgICAgICByZWFzb24gPSBgRXhwbGljaXRseSBkZW5pZWQgYnkgJHttYXRjaGVkU3RhdGVtZW50fWA7XG4gICAgICAgIGJyZWFrOyAvLyBEZW55IHRha2VzIHByZWNlZGVuY2VcbiAgICAgIH0gZWxzZSBpZiAoZWZmZWN0ID09PSAnQWxsb3cnKSB7XG4gICAgICAgIGRlY2lzaW9uID0gJ0FMTE9XJztcbiAgICAgICAgcmVhc29uID0gYEFsbG93ZWQgYnkgJHttYXRjaGVkU3RhdGVtZW50fWA7XG4gICAgICAgIC8vIENvbnRpbnVlIGNoZWNraW5nIGZvciBkZW5pZXNcbiAgICAgIH1cbiAgICB9XG5cbiAgICByZXN1bHRzLnB1c2goeyB0ZXN0Q2FzZSwgZGVjaXNpb24sIG1hdGNoZWRTdGF0ZW1lbnQsIHJlYXNvbiB9KTtcbiAgfVxuXG4gIHJldHVybiByZXN1bHRzO1xufVxuXG5mdW5jdGlvbiBzdW1tYXJpemVTaW11bGF0aW9uKHJlc3VsdHM6IFNpbXVsYXRpb25SZXN1bHRbXSk6IHtcbiAgdG90YWw6IG51bWJlcjtcbiAgYWxsb3dlZDogbnVtYmVyO1xuICBkZW5pZWQ6IG51bWJlcjtcbiAgaW1wbGljaXREZW55OiBudW1iZXI7XG4gIGJ5U2VydmljZTogUmVjb3JkPHN0cmluZywgeyBhbGxvd2VkOiBudW1iZXI7IGRlbmllZDogbnVtYmVyIH0+O1xufSB7XG4gIGNvbnN0IHN1bW1hcnkgPSB7XG4gICAgdG90YWw6IHJlc3VsdHMubGVuZ3RoLFxuICAgIGFsbG93ZWQ6IDAsXG4gICAgZGVuaWVkOiAwLFxuICAgIGltcGxpY2l0RGVueTogMCxcbiAgICBieVNlcnZpY2U6IHt9IGFzIFJlY29yZDxzdHJpbmcsIHsgYWxsb3dlZDogbnVtYmVyOyBkZW5pZWQ6IG51bWJlciB9PixcbiAgfTtcblxuICBmb3IgKGNvbnN0IHJlc3VsdCBvZiByZXN1bHRzKSB7XG4gICAgY29uc3Qgc2VydmljZSA9IHJlc3VsdC50ZXN0Q2FzZS5hY3Rpb24uc3BsaXQoJzonKVswXTtcbiAgICBpZiAoIXN1bW1hcnkuYnlTZXJ2aWNlW3NlcnZpY2VdKSB7XG4gICAgICBzdW1tYXJ5LmJ5U2VydmljZVtzZXJ2aWNlXSA9IHsgYWxsb3dlZDogMCwgZGVuaWVkOiAwIH07XG4gICAgfVxuXG4gICAgaWYgKHJlc3VsdC5kZWNpc2lvbiA9PT0gJ0FMTE9XJykge1xuICAgICAgc3VtbWFyeS5hbGxvd2VkKys7XG4gICAgICBzdW1tYXJ5LmJ5U2VydmljZVtzZXJ2aWNlXS5hbGxvd2VkKys7XG4gICAgfSBlbHNlIHtcbiAgICAgIHN1bW1hcnkuZGVuaWVkKys7XG4gICAgICBzdW1tYXJ5LmJ5U2VydmljZVtzZXJ2aWNlXS5kZW5pZWQrKztcbiAgICAgIGlmIChyZXN1bHQuZGVjaXNpb24gPT09ICdJTVBMSUNJVF9ERU5ZJykge1xuICAgICAgICBzdW1tYXJ5LmltcGxpY2l0RGVueSsrO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHJldHVybiBzdW1tYXJ5O1xufVxuXG5mdW5jdGlvbiBnZXREZWZhdWx0VGVzdENhc2VzKCk6IFRlc3RDYXNlW10ge1xuICByZXR1cm4gW1xuICAgIC8vIEVDMiBhY3Rpb25zXG4gICAgeyBhY3Rpb246ICdlYzI6UnVuSW5zdGFuY2VzJywgcmVnaW9uOiAndXMtZWFzdC0xJywgY29uZGl0aW9uczogeyBpbnN0YW5jZVR5cGU6ICd0My5taWNybycgfSwgZGVzY3JpcHRpb246ICdMYXVuY2ggdDMubWljcm8gaW4gdXMtZWFzdC0xJyB9LFxuICAgIHsgYWN0aW9uOiAnZWMyOlJ1bkluc3RhbmNlcycsIHJlZ2lvbjogJ2FwLXNvdXRoLTEnLCBjb25kaXRpb25zOiB7IGluc3RhbmNlVHlwZTogJ3QzLm1pY3JvJyB9LCBkZXNjcmlwdGlvbjogJ0xhdW5jaCB0My5taWNybyBpbiBhcC1zb3V0aC0xJyB9LFxuICAgIHsgYWN0aW9uOiAnZWMyOlJ1bkluc3RhbmNlcycsIHJlZ2lvbjogJ2FwLXNvdXRoLTEnLCBjb25kaXRpb25zOiB7IGluc3RhbmNlVHlwZTogJ201LmxhcmdlJyB9LCBkZXNjcmlwdGlvbjogJ0xhdW5jaCBtNS5sYXJnZSBpbiBhcC1zb3V0aC0xJyB9LFxuICAgIHsgYWN0aW9uOiAnZWMyOkRlc2NyaWJlSW5zdGFuY2VzJywgcmVnaW9uOiAnYXAtc291dGgtMScsIGRlc2NyaXB0aW9uOiAnRGVzY3JpYmUgRUMyIGluc3RhbmNlcycgfSxcbiAgICB7IGFjdGlvbjogJ2VjMjpUZXJtaW5hdGVJbnN0YW5jZXMnLCByZWdpb246ICdhcC1zb3V0aC0xJywgZGVzY3JpcHRpb246ICdUZXJtaW5hdGUgRUMyIGluc3RhbmNlcycgfSxcbiAgICB7IGFjdGlvbjogJ2VjMjpDcmVhdGVWcGMnLCByZWdpb246ICdhcC1zb3V0aC0xJywgZGVzY3JpcHRpb246ICdDcmVhdGUgVlBDJyB9LFxuICAgIFxuICAgIC8vIFMzIGFjdGlvbnNcbiAgICB7IGFjdGlvbjogJ3MzOkNyZWF0ZUJ1Y2tldCcsIHJlZ2lvbjogJ2FwLXNvdXRoLTEnLCBkZXNjcmlwdGlvbjogJ0NyZWF0ZSBTMyBidWNrZXQnIH0sXG4gICAgeyBhY3Rpb246ICdzMzpHZXRPYmplY3QnLCBkZXNjcmlwdGlvbjogJ0dldCBTMyBvYmplY3QnIH0sXG4gICAgeyBhY3Rpb246ICdzMzpQdXRPYmplY3QnLCBkZXNjcmlwdGlvbjogJ1B1dCBTMyBvYmplY3QnIH0sXG4gICAgXG4gICAgLy8gSUFNIGFjdGlvbnNcbiAgICB7IGFjdGlvbjogJ2lhbTpDcmVhdGVVc2VyJywgZGVzY3JpcHRpb246ICdDcmVhdGUgSUFNIHVzZXInIH0sXG4gICAgeyBhY3Rpb246ICdpYW06Q3JlYXRlUm9sZScsIGRlc2NyaXB0aW9uOiAnQ3JlYXRlIElBTSByb2xlJyB9LFxuICAgIHsgYWN0aW9uOiAnaWFtOkF0dGFjaFVzZXJQb2xpY3knLCBkZXNjcmlwdGlvbjogJ0F0dGFjaCBwb2xpY3kgdG8gdXNlcicgfSxcbiAgICBcbiAgICAvLyBMYW1iZGEgYWN0aW9uc1xuICAgIHsgYWN0aW9uOiAnbGFtYmRhOkNyZWF0ZUZ1bmN0aW9uJywgcmVnaW9uOiAnYXAtc291dGgtMScsIGRlc2NyaXB0aW9uOiAnQ3JlYXRlIExhbWJkYSBmdW5jdGlvbicgfSxcbiAgICB7IGFjdGlvbjogJ2xhbWJkYTpJbnZva2VGdW5jdGlvbicsIHJlZ2lvbjogJ2FwLXNvdXRoLTEnLCBkZXNjcmlwdGlvbjogJ0ludm9rZSBMYW1iZGEgZnVuY3Rpb24nIH0sXG4gICAgXG4gICAgLy8gUkRTIGFjdGlvbnNcbiAgICB7IGFjdGlvbjogJ3JkczpDcmVhdGVEQkluc3RhbmNlJywgcmVnaW9uOiAnYXAtc291dGgtMScsIGRlc2NyaXB0aW9uOiAnQ3JlYXRlIFJEUyBpbnN0YW5jZScgfSxcbiAgICBcbiAgICAvLyBEeW5hbW9EQiBhY3Rpb25zXG4gICAgeyBhY3Rpb246ICdkeW5hbW9kYjpDcmVhdGVUYWJsZScsIHJlZ2lvbjogJ2FwLXNvdXRoLTEnLCBkZXNjcmlwdGlvbjogJ0NyZWF0ZSBEeW5hbW9EQiB0YWJsZScgfSxcbiAgICBcbiAgICAvLyBPcmdhbml6YXRpb25zIChoaWdoLXJpc2spXG4gICAgeyBhY3Rpb246ICdvcmdhbml6YXRpb25zOkNyZWF0ZUFjY291bnQnLCBkZXNjcmlwdGlvbjogJ0NyZWF0ZSBBV1MgYWNjb3VudCcgfSxcbiAgICB7IGFjdGlvbjogJ29yZ2FuaXphdGlvbnM6TGVhdmVPcmdhbml6YXRpb24nLCBkZXNjcmlwdGlvbjogJ0xlYXZlIG9yZ2FuaXphdGlvbicgfSxcbiAgICBcbiAgICAvLyBDbG91ZFRyYWlsIChzZWN1cml0eSlcbiAgICB7IGFjdGlvbjogJ2Nsb3VkdHJhaWw6RGVsZXRlVHJhaWwnLCBkZXNjcmlwdGlvbjogJ0RlbGV0ZSBDbG91ZFRyYWlsJyB9LFxuICAgIHsgYWN0aW9uOiAnY2xvdWR0cmFpbDpTdG9wTG9nZ2luZycsIGRlc2NyaXB0aW9uOiAnU3RvcCBDbG91ZFRyYWlsIGxvZ2dpbmcnIH0sXG4gIF07XG59XG5cbi8vIEhlbHBlciB0byBnZXQgZXhhbXBsZSBwcm9tcHRzXG5mdW5jdGlvbiBnZXRFeGFtcGxlUHJvbXB0cygpOiB7IGNhdGVnb3J5OiBzdHJpbmc7IHByb21wdHM6IHN0cmluZ1tdIH1bXSB7XG4gIHJldHVybiBbXG4gICAge1xuICAgICAgY2F0ZWdvcnk6ICdSZWdpb24gUmVzdHJpY3Rpb25zJyxcbiAgICAgIHByb21wdHM6IFtcbiAgICAgICAgJ1Jlc3RyaWN0IGFsbCByZXNvdXJjZXMgdG8gdXMtZWFzdC0xIGFuZCB1cy13ZXN0LTIgcmVnaW9ucyBvbmx5JyxcbiAgICAgICAgJ0FsbG93IG9ubHkgRVUgcmVnaW9ucyAoZXUtd2VzdC0xLCBldS1jZW50cmFsLTEpIGZvciBHRFBSIGNvbXBsaWFuY2UnLFxuICAgICAgICAnRGVueSBhbGwgYWN0aW9ucyBvdXRzaWRlIG9mIGFwcHJvdmVkIHJlZ2lvbnMgZXhjZXB0IGZvciBnbG9iYWwgc2VydmljZXMnLFxuICAgICAgXSxcbiAgICB9LFxuICAgIHtcbiAgICAgIGNhdGVnb3J5OiAnQ29zdCBDb250cm9sJyxcbiAgICAgIHByb21wdHM6IFtcbiAgICAgICAgJ1ByZXZlbnQgbGF1bmNoaW5nIEVDMiBpbnN0YW5jZXMgbGFyZ2VyIHRoYW4gdDMubGFyZ2UnLFxuICAgICAgICAnRGVueSBjcmVhdGlvbiBvZiBleHBlbnNpdmUgcmVzb3VyY2VzIGxpa2UgcDRkIG9yIGluZjEgaW5zdGFuY2VzJyxcbiAgICAgICAgJ0Jsb2NrIHByb3Zpc2lvbmVkIGNhcGFjaXR5IGZvciBEeW5hbW9EQiB0YWJsZXMnLFxuICAgICAgXSxcbiAgICB9LFxuICAgIHtcbiAgICAgIGNhdGVnb3J5OiAnU2VjdXJpdHknLFxuICAgICAgcHJvbXB0czogW1xuICAgICAgICAnUHJldmVudCBkaXNhYmxpbmcgQ2xvdWRUcmFpbCBvciBkZWxldGluZyBsb2dzJyxcbiAgICAgICAgJ0RlbnkgYWxsIGFjdGlvbnMgYnkgcm9vdCB1c2VyJyxcbiAgICAgICAgJ1JlcXVpcmUgTUZBIGZvciBzZW5zaXRpdmUgb3BlcmF0aW9ucyBsaWtlIElBTSBjaGFuZ2VzJyxcbiAgICAgICAgJ1ByZXZlbnQgcHVibGljIFMzIGJ1Y2tldHMgYW5kIG9iamVjdHMnLFxuICAgICAgXSxcbiAgICB9LFxuICAgIHtcbiAgICAgIGNhdGVnb3J5OiAnTmV0d29yaycsXG4gICAgICBwcm9tcHRzOiBbXG4gICAgICAgICdQcmV2ZW50IGNyZWF0aW5nIFZQQyBwZWVyaW5nIGNvbm5lY3Rpb25zIG9yIFRyYW5zaXQgR2F0ZXdheSBhdHRhY2htZW50cycsXG4gICAgICAgICdEZW55IERpcmVjdCBDb25uZWN0IGFuZCBWUE4gZ2F0ZXdheSBjcmVhdGlvbicsXG4gICAgICAgICdCbG9jayBpbnRlcm5ldCBnYXRld2F5IGNyZWF0aW9uIGV4Y2VwdCBpbiBhcHByb3ZlZCBWUENzJyxcbiAgICAgIF0sXG4gICAgfSxcbiAgICB7XG4gICAgICBjYXRlZ29yeTogJ1NlcnZpY2UgUmVzdHJpY3Rpb25zJyxcbiAgICAgIHByb21wdHM6IFtcbiAgICAgICAgJ0Jsb2NrIGFjY2VzcyB0byBBV1MgT3JnYW5pemF0aW9ucyBhbmQgQWNjb3VudCBtYW5hZ2VtZW50JyxcbiAgICAgICAgJ0RlbnkgYWxsIG1hcmtldHBsYWNlIHN1YnNjcmlwdGlvbnMnLFxuICAgICAgICAnUmVzdHJpY3QgYWNjZXNzIHRvIG9ubHkgY29tcHV0ZSwgc3RvcmFnZSwgYW5kIGRhdGFiYXNlIHNlcnZpY2VzJyxcbiAgICAgIF0sXG4gICAgfSxcbiAgXTtcbn1cblxuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGhhbmRsZXIoXG4gIGV2ZW50OiBBUElHYXRld2F5UHJveHlFdmVudCxcbiAgY29udGV4dDogQ29udGV4dFxuKTogUHJvbWlzZTxBUElHYXRld2F5UHJveHlSZXN1bHQ+IHtcbiAgY29uc3QgcGF0aCA9IGV2ZW50LnBhdGg7XG4gIGNvbnN0IG1ldGhvZCA9IGV2ZW50Lmh0dHBNZXRob2Q7XG5cbiAgdHJ5IHtcbiAgICAvLyBQT1NUIC9hZG1pbi9zY3AtdGVtcGxhdGVzL2dlbmVyYXRlIC0gR2VuZXJhdGUgU0NQIGZyb20gcHJvbXB0XG4gICAgaWYgKG1ldGhvZCA9PT0gJ1BPU1QnICYmIHBhdGggPT09ICcvYWRtaW4vc2NwLXRlbXBsYXRlcy9nZW5lcmF0ZScpIHtcbiAgICAgIGNvbnN0IGJvZHkgPSBKU09OLnBhcnNlKGV2ZW50LmJvZHkgfHwgJ3t9Jyk7XG4gICAgICBpZiAoIWJvZHkucHJvbXB0KSB7XG4gICAgICAgIHJldHVybiByZXNwb25zZSg0MDAsIHsgZXJyb3I6ICdwcm9tcHQgaXMgcmVxdWlyZWQnIH0pO1xuICAgICAgfVxuXG4gICAgICAvLyBFeHRyYWN0IG9wdGlvbnMgZnJvbSByZXF1ZXN0XG4gICAgICBjb25zdCBvcHRpb25zID0ge1xuICAgICAgICBpbmNsdWRlRXhhbXBsZXM6IGJvZHkuaW5jbHVkZUV4YW1wbGVzLFxuICAgICAgICBzdHJpY3RNb2RlOiBib2R5LnN0cmljdE1vZGUsXG4gICAgICAgIHRhcmdldFJlZ2lvbnM6IGJvZHkudGFyZ2V0UmVnaW9ucyxcbiAgICAgIH07XG5cbiAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IGdlbmVyYXRlU0NQKGJvZHkucHJvbXB0LCBvcHRpb25zKTtcbiAgICAgIGNvbnN0IHZhbGlkYXRpb24gPSB2YWxpZGF0ZVNDUChyZXN1bHQucG9saWN5KTtcblxuICAgICAgcmV0dXJuIHJlc3BvbnNlKDIwMCwge1xuICAgICAgICBwb2xpY3k6IHJlc3VsdC5wb2xpY3ksXG4gICAgICAgIGV4cGxhbmF0aW9uOiByZXN1bHQuZXhwbGFuYXRpb24sXG4gICAgICAgIHJlY29tbWVuZGF0aW9uczogcmVzdWx0LnJlY29tbWVuZGF0aW9ucyxcbiAgICAgICAgdmFsaWRhdGlvbixcbiAgICAgIH0pO1xuICAgIH1cblxuICAgIC8vIFBPU1QgL2FkbWluL3NjcC10ZW1wbGF0ZXMvdmFsaWRhdGUgLSBWYWxpZGF0ZSBTQ1AgSlNPTlxuICAgIGlmIChtZXRob2QgPT09ICdQT1NUJyAmJiBwYXRoID09PSAnL2FkbWluL3NjcC10ZW1wbGF0ZXMvdmFsaWRhdGUnKSB7XG4gICAgICBjb25zdCBib2R5ID0gSlNPTi5wYXJzZShldmVudC5ib2R5IHx8ICd7fScpO1xuICAgICAgaWYgKCFib2R5LnBvbGljeSkge1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoNDAwLCB7IGVycm9yOiAncG9saWN5IGlzIHJlcXVpcmVkJyB9KTtcbiAgICAgIH1cblxuICAgICAgLy8gU3VwcG9ydCBib3RoIHN0cmluZyBhbmQgb2JqZWN0IGlucHV0XG4gICAgICBsZXQgcG9saWN5T2JqID0gYm9keS5wb2xpY3k7XG4gICAgICBpZiAodHlwZW9mIGJvZHkucG9saWN5ID09PSAnc3RyaW5nJykge1xuICAgICAgICB0cnkge1xuICAgICAgICAgIHBvbGljeU9iaiA9IEpTT04ucGFyc2UoYm9keS5wb2xpY3kpO1xuICAgICAgICB9IGNhdGNoIHtcbiAgICAgICAgICByZXR1cm4gcmVzcG9uc2UoNDAwLCB7IFxuICAgICAgICAgICAgdmFsaWRhdGlvbjoge1xuICAgICAgICAgICAgICB2YWxpZDogZmFsc2UsXG4gICAgICAgICAgICAgIGVycm9yczogWydJbnZhbGlkIEpTT046ICcgKyAoYm9keS5wb2xpY3kuc3Vic3RyaW5nKDAsIDEwMCkpXSxcbiAgICAgICAgICAgICAgd2FybmluZ3M6IFtdLFxuICAgICAgICAgICAgICBpbmZvOiBbXSxcbiAgICAgICAgICAgICAgc2VjdXJpdHlTY29yZTogMCxcbiAgICAgICAgICAgICAgc3VnZ2VzdGlvbnM6IFtdLFxuICAgICAgICAgICAgfVxuICAgICAgICAgIH0pO1xuICAgICAgICB9XG4gICAgICB9XG5cbiAgICAgIGNvbnN0IHZhbGlkYXRpb24gPSB2YWxpZGF0ZVNDUChwb2xpY3lPYmopO1xuICAgICAgcmV0dXJuIHJlc3BvbnNlKDIwMCwgeyB2YWxpZGF0aW9uIH0pO1xuICAgIH1cblxuICAgIC8vIEdFVCAvYWRtaW4vc2NwLXRlbXBsYXRlcy9leGFtcGxlcyAtIEdldCBleGFtcGxlIHByb21wdHNcbiAgICBpZiAobWV0aG9kID09PSAnR0VUJyAmJiBwYXRoID09PSAnL2FkbWluL3NjcC10ZW1wbGF0ZXMvZXhhbXBsZXMnKSB7XG4gICAgICByZXR1cm4gcmVzcG9uc2UoMjAwLCB7IGV4YW1wbGVzOiBnZXRFeGFtcGxlUHJvbXB0cygpIH0pO1xuICAgIH1cblxuICAgIC8vIEdFVCAvYWRtaW4vc2NwLXRlbXBsYXRlcy9zZXJ2aWNlcyAtIEdldCBsaXN0IG9mIEFXUyBzZXJ2aWNlc1xuICAgIGlmIChtZXRob2QgPT09ICdHRVQnICYmIHBhdGggPT09ICcvYWRtaW4vc2NwLXRlbXBsYXRlcy9zZXJ2aWNlcycpIHtcbiAgICAgIHJldHVybiByZXNwb25zZSgyMDAsIHsgXG4gICAgICAgIHNlcnZpY2VzOiBBV1NfU0VSVklDRVMsXG4gICAgICAgIGhpZ2hSaXNrOiBISUdIX1JJU0tfU0VSVklDRVMsXG4gICAgICAgIGV4cGVuc2l2ZTogRVhQRU5TSVZFX1NFUlZJQ0VTLFxuICAgICAgICByZWdpb25zOiBBV1NfUkVHSU9OUyxcbiAgICAgIH0pO1xuICAgIH1cblxuICAgIC8vIFBPU1QgL2FkbWluL3NjcC10ZW1wbGF0ZXMvc2ltdWxhdGUgLSBTaW11bGF0ZSBTQ1AgYWdhaW5zdCB0ZXN0IGFjdGlvbnNcbiAgICBpZiAobWV0aG9kID09PSAnUE9TVCcgJiYgcGF0aCA9PT0gJy9hZG1pbi9zY3AtdGVtcGxhdGVzL3NpbXVsYXRlJykge1xuICAgICAgY29uc3QgYm9keSA9IEpTT04ucGFyc2UoZXZlbnQuYm9keSB8fCAne30nKTtcbiAgICAgIGlmICghYm9keS5wb2xpY3kpIHtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDQwMCwgeyBlcnJvcjogJ3BvbGljeSBpcyByZXF1aXJlZCcgfSk7XG4gICAgICB9XG5cbiAgICAgIGxldCBwb2xpY3lPYmogPSBib2R5LnBvbGljeTtcbiAgICAgIGlmICh0eXBlb2YgYm9keS5wb2xpY3kgPT09ICdzdHJpbmcnKSB7XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgcG9saWN5T2JqID0gSlNPTi5wYXJzZShib2R5LnBvbGljeSk7XG4gICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgIHJldHVybiByZXNwb25zZSg0MDAsIHsgZXJyb3I6ICdJbnZhbGlkIHBvbGljeSBKU09OJyB9KTtcbiAgICAgICAgfVxuICAgICAgfVxuXG4gICAgICBjb25zdCB0ZXN0Q2FzZXMgPSBib2R5LnRlc3RDYXNlcyB8fCBnZXREZWZhdWx0VGVzdENhc2VzKCk7XG4gICAgICBjb25zdCByZXN1bHRzID0gc2ltdWxhdGVTQ1AocG9saWN5T2JqLCB0ZXN0Q2FzZXMpO1xuICAgICAgcmV0dXJuIHJlc3BvbnNlKDIwMCwgeyByZXN1bHRzLCBzdW1tYXJ5OiBzdW1tYXJpemVTaW11bGF0aW9uKHJlc3VsdHMpIH0pO1xuICAgIH1cblxuICAgIHJldHVybiByZXNwb25zZSg0MDQsIHsgZXJyb3I6ICdOb3QgZm91bmQnIH0pO1xuXG4gIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgY29uc29sZS5lcnJvcignU0NQIEFJIGhhbmRsZXIgZXJyb3I6JywgZXJyb3IpO1xuICAgIHJldHVybiByZXNwb25zZSg1MDAsIHsgZXJyb3I6IGVycm9yIGluc3RhbmNlb2YgRXJyb3IgPyBlcnJvci5tZXNzYWdlIDogJ0ludGVybmFsIHNlcnZlciBlcnJvcicgfSk7XG4gIH1cbn1cbiJdfQ==