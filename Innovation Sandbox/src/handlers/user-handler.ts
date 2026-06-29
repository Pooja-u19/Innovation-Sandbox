/**
 * Lambda handler for user management (admin only)
 * 
 * Endpoints:
 * - GET /admin/users - List users
 * - POST /admin/users - Create user
 * - DELETE /admin/users/{username} - Delete user
 */

import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import {
  CognitoIdentityProviderClient,
  ListUsersCommand,
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  AdminAddUserToGroupCommand,
  AdminSetUserPasswordCommand,
  MessageActionType,
} from '@aws-sdk/client-cognito-identity-provider';
import { requireAdmin } from './auth-utils';

const cognito = new CognitoIdentityProviderClient({});
const USER_POOL_ID = process.env.USER_POOL_ID || '';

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

interface CognitoUser {
  username: string;
  email: string;
  givenName: string;
  familyName: string;
  status: string;
  enabled: boolean;
  createdAt: string;
  isAdmin: boolean;
}

async function listUsers(): Promise<CognitoUser[]> {
  const result = await cognito.send(new ListUsersCommand({
    UserPoolId: USER_POOL_ID,
    Limit: 60,
  }));

  return (result.Users || []).map(user => {
    const attrs = user.Attributes || [];
    const getAttr = (name: string) => attrs.find((a: { Name?: string; Value?: string }) => a.Name === name)?.Value || '';
    
    return {
      username: user.Username || '',
      email: getAttr('email'),
      givenName: getAttr('given_name'),
      familyName: getAttr('family_name'),
      status: user.UserStatus || '',
      enabled: user.Enabled || false,
      createdAt: user.UserCreateDate?.toISOString() || '',
      isAdmin: getAttr('custom:role') === 'admin',
    };
  });
}

async function createUser(data: {
  email: string;
  givenName: string;
  familyName: string;
  isAdmin?: boolean;
  temporaryPassword?: string;
}): Promise<CognitoUser> {
  const { email, givenName, familyName, isAdmin, temporaryPassword } = data;

  const result = await cognito.send(new AdminCreateUserCommand({
    UserPoolId: USER_POOL_ID,
    Username: email,
    UserAttributes: [
      { Name: 'email', Value: email },
      { Name: 'email_verified', Value: 'true' },
      { Name: 'given_name', Value: givenName },
      { Name: 'family_name', Value: familyName },
      { Name: 'custom:role', Value: isAdmin ? 'admin' : 'user' },
    ],
    TemporaryPassword: temporaryPassword,
    MessageAction: temporaryPassword ? MessageActionType.SUPPRESS : undefined,
  }));

  if (isAdmin) {
    try {
      await cognito.send(new AdminAddUserToGroupCommand({
        UserPoolId: USER_POOL_ID,
        Username: email,
        GroupName: 'Admins',
      }));
    } catch (err) {
      console.log('Could not add to Admins group (may not exist):', err);
    }
  }

  const attrs = result.User?.Attributes || [];
  const getAttr = (name: string) => attrs.find((a: { Name?: string; Value?: string }) => a.Name === name)?.Value || '';

  return {
    username: result.User?.Username || email,
    email: getAttr('email') || email,
    givenName: getAttr('given_name') || givenName,
    familyName: getAttr('family_name') || familyName,
    status: result.User?.UserStatus || 'FORCE_CHANGE_PASSWORD',
    enabled: result.User?.Enabled || true,
    createdAt: result.User?.UserCreateDate?.toISOString() || new Date().toISOString(),
    isAdmin: isAdmin || false,
  };
}

async function deleteUser(username: string): Promise<void> {
  await cognito.send(new AdminDeleteUserCommand({
    UserPoolId: USER_POOL_ID,
    Username: username,
  }));
}

async function resetPassword(username: string, newPassword: string, permanent: boolean = false): Promise<void> {
  await cognito.send(new AdminSetUserPasswordCommand({
    UserPoolId: USER_POOL_ID,
    Username: username,
    Password: newPassword,
    Permanent: permanent,
  }));
}

export async function handler(
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> {
  const path = event.path;
  const method = event.httpMethod;

  try {
    // All user management endpoints require admin access
    const authCheck = requireAdmin(event);
    if (!authCheck.authorized) {
      return response(403, { error: authCheck.error });
    }

    // GET /admin/users - List users
    if (method === 'GET' && path === '/admin/users') {
      const users = await listUsers();
      return response(200, { users });
    }

    // POST /admin/users - Create user
    if (method === 'POST' && path === '/admin/users') {
      const body = JSON.parse(event.body || '{}');
      
      if (!body.email || !body.givenName || !body.familyName) {
        return response(400, { error: 'email, givenName, and familyName are required' });
      }

      const user = await createUser({
        email: body.email,
        givenName: body.givenName,
        familyName: body.familyName,
        isAdmin: body.isAdmin || false,
        temporaryPassword: body.temporaryPassword,
      });

      return response(201, { message: 'User created', user });
    }

    // DELETE /admin/users/{username} - Delete user
    if (method === 'DELETE' && path.startsWith('/admin/users/') && !path.includes('/reset-password')) {
      const username = decodeURIComponent(path.split('/').pop() || '');
      if (!username) {
        return response(400, { error: 'username is required' });
      }
      await deleteUser(username);
      return response(200, { message: 'User deleted' });
    }

    // POST /admin/users/{username}/reset-password - Reset user password
    if (method === 'POST' && path.includes('/reset-password')) {
      const pathParts = path.split('/');
      const usernameIndex = pathParts.indexOf('users') + 1;
      const username = decodeURIComponent(pathParts[usernameIndex] || '');
      
      if (!username) {
        return response(400, { error: 'username is required' });
      }

      const body = JSON.parse(event.body || '{}');
      if (!body.newPassword) {
        return response(400, { error: 'newPassword is required' });
      }

      // Password must be at least 8 characters
      if (body.newPassword.length < 8) {
        return response(400, { error: 'Password must be at least 8 characters' });
      }

      await resetPassword(username, body.newPassword, body.permanent !== false);
      return response(200, { message: 'Password reset successfully' });
    }

    return response(404, { error: 'Not found' });

  } catch (error) {
    console.error('User handler error:', error);
    return response(500, { error: error instanceof Error ? error.message : 'Internal server error' });
  }
}
