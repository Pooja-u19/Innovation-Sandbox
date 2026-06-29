/**
 * Lambda handler for SCP template management (admin only)
 * 
 * Endpoints:
 * - GET /admin/scp-templates - List all templates
 * - POST /admin/scp-templates - Create template
 * - PUT /admin/scp-templates/{id} - Update template
 * - DELETE /admin/scp-templates/{id} - Delete template
 */

import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { randomUUID } from 'crypto';
import { DynamoDBClient, PutItemCommand, GetItemCommand, DeleteItemCommand, ScanCommand } from '@aws-sdk/client-dynamodb';
import { requireAdmin } from './auth-utils';

const dynamodb = new DynamoDBClient({});
const SETTINGS_TABLE = process.env.SETTINGS_TABLE_NAME || 'SandboxSettings';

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

function forbiddenResponse(message: string): APIGatewayProxyResult {
  return response(403, { error: message });
}

interface SCPTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  policy: object;
  isBuiltIn: boolean;
  createdAt: string;
  updatedAt: string;
}

// Built-in templates that are always available
const BUILT_IN_TEMPLATES: Omit<SCPTemplate, 'createdAt' | 'updatedAt'>[] = [
  { id: 'builtin-sandbox-basic', name: 'Sandbox Basic', description: 'Basic sandbox restrictions', category: 'Preset', isBuiltIn: true, policy: { Version: '2012-10-17', Statement: [{ Sid: 'SandboxBasic', Effect: 'Deny', Action: ['organizations:*', 'account:*', 'iam:CreateUser', 'iam:CreateAccessKey'], Resource: '*' }] } },
  { id: 'builtin-sandbox-strict', name: 'Sandbox Strict', description: 'Strict sandbox with cost controls', category: 'Preset', isBuiltIn: true, policy: { Version: '2012-10-17', Statement: [{ Sid: 'SandboxStrict', Effect: 'Deny', Action: ['organizations:*', 'account:*', 'iam:CreateUser', 'savingsplans:*', 'ec2:PurchaseReservedInstancesOffering'], Resource: '*' }] } },
  { id: 'builtin-region-restrict', name: 'Region Restriction', description: 'Restrict to specific regions', category: 'Region', isBuiltIn: true, policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyRegions', Effect: 'Deny', Action: '*', Resource: '*', Condition: { StringNotEquals: { 'aws:RequestedRegion': ['ap-south-1', 'us-east-1'] } } }] } },
  { id: 'builtin-deny-expensive', name: 'Deny Expensive Resources', description: 'Block expensive instance types', category: 'Cost', isBuiltIn: true, policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyExpensive', Effect: 'Deny', Action: 'ec2:RunInstances', Resource: '*', Condition: { StringLike: { 'ec2:InstanceType': ['*.metal', '*.24xlarge', '*.16xlarge', 'p*', 'g*'] } } }] } },
  { id: 'builtin-require-encryption', name: 'Require Encryption', description: 'Require encryption for storage', category: 'Security', isBuiltIn: true, policy: { Version: '2012-10-17', Statement: [{ Sid: 'RequireEncryption', Effect: 'Deny', Action: ['s3:PutObject', 'ec2:CreateVolume'], Resource: '*', Condition: { Null: { 's3:x-amz-server-side-encryption': 'true' } } }] } },
];

async function listTemplates(): Promise<SCPTemplate[]> {
  // Get custom templates from DynamoDB
  const result = await dynamodb.send(new ScanCommand({
    TableName: SETTINGS_TABLE,
    FilterExpression: 'begins_with(settingKey, :prefix)',
    ExpressionAttributeValues: {
      ':prefix': { S: 'scp_template_' },
    },
  }));

  const customTemplates: SCPTemplate[] = (result.Items || []).map(item => ({
    id: item.settingKey.S?.replace('scp_template_', '') || '',
    name: item.name?.S || '',
    description: item.description?.S || '',
    category: item.category?.S || 'Custom',
    policy: JSON.parse(item.policy?.S || '{}'),
    isBuiltIn: false,
    createdAt: item.createdAt?.S || '',
    updatedAt: item.updatedAt?.S || '',
  }));

  // Combine built-in and custom templates
  const now = new Date().toISOString();
  const builtInWithDates = BUILT_IN_TEMPLATES.map(t => ({
    ...t,
    createdAt: now,
    updatedAt: now,
  }));

  return [...builtInWithDates, ...customTemplates];
}

async function createTemplate(data: {
  name: string;
  description: string;
  category: string;
  policy: object;
}): Promise<SCPTemplate> {
  const id = randomUUID();
  const now = new Date().toISOString();

  await dynamodb.send(new PutItemCommand({
    TableName: SETTINGS_TABLE,
    Item: {
      settingKey: { S: `scp_template_${id}` },
      name: { S: data.name },
      description: { S: data.description },
      category: { S: data.category || 'Custom' },
      policy: { S: JSON.stringify(data.policy) },
      createdAt: { S: now },
      updatedAt: { S: now },
    },
  }));

  return {
    id,
    name: data.name,
    description: data.description,
    category: data.category || 'Custom',
    policy: data.policy,
    isBuiltIn: false,
    createdAt: now,
    updatedAt: now,
  };
}

async function updateTemplate(id: string, data: {
  name?: string;
  description?: string;
  category?: string;
  policy?: object;
}): Promise<SCPTemplate | null> {
  // Check if it's a built-in template
  if (id.startsWith('builtin-')) {
    throw new Error('Cannot modify built-in templates');
  }

  const getResult = await dynamodb.send(new GetItemCommand({
    TableName: SETTINGS_TABLE,
    Key: { settingKey: { S: `scp_template_${id}` } },
  }));

  if (!getResult.Item) {
    return null;
  }

  const now = new Date().toISOString();
  const updated = {
    settingKey: { S: `scp_template_${id}` },
    name: { S: data.name || getResult.Item.name?.S || '' },
    description: { S: data.description || getResult.Item.description?.S || '' },
    category: { S: data.category || getResult.Item.category?.S || 'Custom' },
    policy: { S: data.policy ? JSON.stringify(data.policy) : getResult.Item.policy?.S || '{}' },
    createdAt: getResult.Item.createdAt || { S: now },
    updatedAt: { S: now },
  };

  await dynamodb.send(new PutItemCommand({
    TableName: SETTINGS_TABLE,
    Item: updated,
  }));

  return {
    id,
    name: updated.name.S,
    description: updated.description.S,
    category: updated.category.S,
    policy: JSON.parse(updated.policy.S),
    isBuiltIn: false,
    createdAt: updated.createdAt.S || now,
    updatedAt: now,
  };
}

async function deleteTemplate(id: string): Promise<boolean> {
  if (id.startsWith('builtin-')) {
    throw new Error('Cannot delete built-in templates');
  }

  await dynamodb.send(new DeleteItemCommand({
    TableName: SETTINGS_TABLE,
    Key: { settingKey: { S: `scp_template_${id}` } },
  }));

  return true;
}

export async function handler(
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> {
  const path = event.path;
  const method = event.httpMethod;

  try {
    // All SCP endpoints are admin-only - verify authorization
    const authResult = requireAdmin(event);
    if (!authResult.authorized) {
      return forbiddenResponse(authResult.error || 'Admin access required');
    }

    // GET /admin/scp-templates - List templates
    if (method === 'GET' && path === '/admin/scp-templates') {
      const templates = await listTemplates();
      return response(200, { templates });
    }

    // POST /admin/scp-templates - Create template
    if (method === 'POST' && path === '/admin/scp-templates') {
      const body = JSON.parse(event.body || '{}');
      if (!body.name || !body.policy) {
        return response(400, { error: 'name and policy are required' });
      }
      const template = await createTemplate(body);
      return response(201, { message: 'Template created', template });
    }

    // PUT /admin/scp-templates/{id} - Update template
    if (method === 'PUT' && path.match(/\/admin\/scp-templates\/[^/]+$/)) {
      const id = path.split('/').pop() || '';
      const body = JSON.parse(event.body || '{}');
      const template = await updateTemplate(id, body);
      if (!template) {
        return response(404, { error: 'Template not found' });
      }
      return response(200, { message: 'Template updated', template });
    }

    // DELETE /admin/scp-templates/{id} - Delete template
    if (method === 'DELETE' && path.match(/\/admin\/scp-templates\/[^/]+$/)) {
      const id = path.split('/').pop() || '';
      await deleteTemplate(id);
      return response(200, { message: 'Template deleted' });
    }

    return response(404, { error: 'Not found' });

  } catch (error) {
    console.error('SCP handler error:', error);
    return response(500, { error: error instanceof Error ? error.message : 'Internal server error' });
  }
}
