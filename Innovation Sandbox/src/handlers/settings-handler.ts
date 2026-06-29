/**
 * Lambda handler for settings management (allowed domains, etc.)
 * 
 * Endpoints:
 * - GET /admin/settings/domains - List allowed domains (admin only)
 * - POST /admin/settings/domains - Add domain (admin only)
 * - DELETE /admin/settings/domains/{domain} - Remove domain (admin only)
 * - GET /settings/domains/validate - Validate email domain (for signup)
 */

import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { DynamoDBClient, GetItemCommand, PutItemCommand, DeleteItemCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb';
import { requireAdmin } from './auth-utils';

const dynamodb = new DynamoDBClient({});
const SETTINGS_TABLE = process.env.SETTINGS_TABLE_NAME || 'SandboxSettings';
const DOMAINS_KEY = 'allowed_domains';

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

async function getAllowedDomains(): Promise<string[]> {
  const result = await dynamodb.send(new GetItemCommand({
    TableName: SETTINGS_TABLE,
    Key: { settingKey: { S: DOMAINS_KEY } },
  }));

  if (!result.Item || !result.Item.domains) {
    return ['amazon.com']; // Default domain
  }

  return result.Item.domains.SS || ['amazon.com'];
}

async function addDomain(domain: string): Promise<void> {
  const currentDomains = await getAllowedDomains();
  const normalizedDomain = domain.toLowerCase().trim();
  
  if (currentDomains.includes(normalizedDomain)) {
    return; // Already exists
  }

  const newDomains = [...currentDomains, normalizedDomain];
  
  await dynamodb.send(new PutItemCommand({
    TableName: SETTINGS_TABLE,
    Item: {
      settingKey: { S: DOMAINS_KEY },
      domains: { SS: newDomains },
      updatedAt: { S: new Date().toISOString() },
    },
  }));
}

async function removeDomain(domain: string): Promise<void> {
  const currentDomains = await getAllowedDomains();
  const normalizedDomain = domain.toLowerCase().trim();
  
  const newDomains = currentDomains.filter(d => d !== normalizedDomain);
  
  if (newDomains.length === 0) {
    throw new Error('Cannot remove last domain. At least one domain must be allowed.');
  }

  await dynamodb.send(new PutItemCommand({
    TableName: SETTINGS_TABLE,
    Item: {
      settingKey: { S: DOMAINS_KEY },
      domains: { SS: newDomains },
      updatedAt: { S: new Date().toISOString() },
    },
  }));
}

async function validateEmailDomain(email: string): Promise<boolean> {
  const domains = await getAllowedDomains();
  const emailDomain = email.split('@')[1]?.toLowerCase();
  
  if (!emailDomain) return false;
  
  return domains.some(d => emailDomain === d || emailDomain.endsWith('.' + d));
}

export async function handler(
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> {
  const path = event.path;
  const method = event.httpMethod;

  try {
    // Admin endpoints require admin authorization
    const isAdminEndpoint = path.startsWith('/admin/');
    if (isAdminEndpoint) {
      const authResult = requireAdmin(event);
      if (!authResult.authorized) {
        return forbiddenResponse(authResult.error || 'Admin access required');
      }
    }

    // GET /admin/settings/domains - List domains (admin only)
    if (method === 'GET' && path === '/admin/settings/domains') {
      const domains = await getAllowedDomains();
      return response(200, { domains });
    }

    // POST /admin/settings/domains - Add domain (admin only)
    if (method === 'POST' && path === '/admin/settings/domains') {
      const body = JSON.parse(event.body || '{}');
      if (!body.domain) {
        return response(400, { error: 'domain is required' });
      }
      await addDomain(body.domain);
      const domains = await getAllowedDomains();
      return response(200, { message: 'Domain added', domains });
    }

    // DELETE /admin/settings/domains/{domain} - Remove domain (admin only)
    if (method === 'DELETE' && path.startsWith('/admin/settings/domains/')) {
      const domain = decodeURIComponent(path.split('/').pop() || '');
      if (!domain) {
        return response(400, { error: 'domain is required' });
      }
      await removeDomain(domain);
      const domains = await getAllowedDomains();
      return response(200, { message: 'Domain removed', domains });
    }

    // GET /settings/domains/validate - Validate email
    if (method === 'GET' && path === '/settings/domains/validate') {
      const email = event.queryStringParameters?.email;
      if (!email) {
        return response(400, { error: 'email query parameter is required' });
      }
      const isValid = await validateEmailDomain(email);
      const domains = await getAllowedDomains();
      return response(200, { valid: isValid, allowedDomains: domains });
    }

    // GET /settings/domains - Public list of allowed domains
    if (method === 'GET' && path === '/settings/domains') {
      const domains = await getAllowedDomains();
      return response(200, { domains });
    }

    return response(404, { error: 'Not found' });

  } catch (error) {
    console.error('Settings handler error:', error);
    return response(500, { error: error instanceof Error ? error.message : 'Internal server error' });
  }
}
