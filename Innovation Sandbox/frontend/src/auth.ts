import {
  CognitoUserPool,
  CognitoUser,
  AuthenticationDetails,
  CognitoUserAttribute,
  CognitoUserSession,
} from 'amazon-cognito-identity-js';

const USER_POOL_ID = import.meta.env.VITE_COGNITO_USER_POOL_ID || '';
const CLIENT_ID = import.meta.env.VITE_COGNITO_CLIENT_ID || '';

const userPool = new CognitoUserPool({
  UserPoolId: USER_POOL_ID,
  ClientId: CLIENT_ID,
});

export interface AuthUser {
  email: string;
  givenName: string;
  familyName: string;
  isAdmin: boolean;
}

export const auth = {
  signUp: (email: string, password: string, givenName: string, familyName: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      const attributes = [
        new CognitoUserAttribute({ Name: 'email', Value: email }),
        new CognitoUserAttribute({ Name: 'given_name', Value: givenName }),
        new CognitoUserAttribute({ Name: 'family_name', Value: familyName }),
      ];

      userPool.signUp(email, password, attributes, [], (err) => {
        if (err) reject(new Error(err.message));
        else resolve();
      });
    });
  },

  confirmSignUp: (email: string, code: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      const user = new CognitoUser({ Username: email, Pool: userPool });
      user.confirmRegistration(code, true, (err) => {
        if (err) reject(new Error(err.message));
        else resolve();
      });
    });
  },

  signIn: (email: string, password: string): Promise<AuthUser | 'NEW_PASSWORD_REQUIRED'> => {
    return new Promise((resolve, reject) => {
      const user = new CognitoUser({ Username: email, Pool: userPool });
      const authDetails = new AuthenticationDetails({ Username: email, Password: password });

      user.authenticateUser(authDetails, {
        onSuccess: async (session) => {
          const authUser = getUserFromSession(session);
          // Record login event (fire and forget)
          try {
            const API_BASE = import.meta.env.VITE_API_URL || 'https://ib8ajta4t9.execute-api.ap-south-1.amazonaws.com/prod';
            fetch(`${API_BASE}/login-event`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ userId: authUser.email, userEmail: authUser.email }),
            }).catch(() => {}); // Ignore errors
          } catch {}
          resolve(authUser);
        },
        onFailure: (err) => reject(new Error(err.message)),
        newPasswordRequired: () => {
          // Store user for password change
          (window as any).__cognitoUser = user;
          resolve('NEW_PASSWORD_REQUIRED');
        },
      });
    });
  },

  completeNewPassword: (newPassword: string): Promise<AuthUser> => {
    return new Promise((resolve, reject) => {
      const user = (window as any).__cognitoUser as CognitoUser;
      if (!user) {
        reject(new Error('No pending password change'));
        return;
      }

      user.completeNewPasswordChallenge(newPassword, {}, {
        onSuccess: (session) => {
          delete (window as any).__cognitoUser;
          resolve(getUserFromSession(session));
        },
        onFailure: (err) => reject(new Error(err.message)),
      });
    });
  },

  signOut: (): void => {
    const user = userPool.getCurrentUser();
    if (user) user.signOut();
  },

  getCurrentUser: (): Promise<AuthUser | null> => {
    return new Promise((resolve) => {
      const user = userPool.getCurrentUser();
      if (!user) {
        resolve(null);
        return;
      }

      user.getSession((err: Error | null, session: CognitoUserSession | null) => {
        if (err || !session?.isValid()) {
          resolve(null);
          return;
        }
        resolve(getUserFromSession(session));
      });
    });
  },

  getIdToken: (): Promise<string | null> => {
    return new Promise((resolve) => {
      const user = userPool.getCurrentUser();
      if (!user) {
        resolve(null);
        return;
      }

      user.getSession((err: Error | null, session: CognitoUserSession | null) => {
        if (err || !session?.isValid()) {
          resolve(null);
          return;
        }
        resolve(session.getIdToken().getJwtToken());
      });
    });
  },

  forgotPassword: (email: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      const user = new CognitoUser({ Username: email, Pool: userPool });
      user.forgotPassword({
        onSuccess: () => resolve(),
        onFailure: (err) => reject(new Error(err.message)),
      });
    });
  },

  resetPassword: (email: string, code: string, newPassword: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      const user = new CognitoUser({ Username: email, Pool: userPool });
      user.confirmPassword(code, newPassword, {
        onSuccess: () => resolve(),
        onFailure: (err) => reject(new Error(err.message)),
      });
    });
  },
};

function getUserFromSession(session: CognitoUserSession): AuthUser {
  const payload = session.getIdToken().decodePayload();
  const groups = payload['cognito:groups'] || [];
  
  return {
    email: payload.email || '',
    givenName: payload.given_name || '',
    familyName: payload.family_name || '',
    isAdmin: groups.includes('admins'),
  };
}
