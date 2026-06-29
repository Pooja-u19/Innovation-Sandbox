/**
 * CDK Stack for Cognito User Pool authentication
 */

import * as cdk from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';

export interface CognitoStackProps extends cdk.StackProps {
  callbackUrls: string[];
  logoutUrls: string[];
}

export class SandboxCognitoStack extends cdk.Stack {
  public readonly userPool: cognito.UserPool;
  public readonly userPoolClient: cognito.UserPoolClient;
  public readonly userPoolDomain: cognito.UserPoolDomain;

  constructor(scope: Construct, id: string, props: CognitoStackProps) {
    super(scope, id, props);

    // Pre-signup Lambda to validate emails against allowed domains from DynamoDB
    const preSignupLambda = new lambda.Function(this, 'PreSignupValidator', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'index.handler',
      code: lambda.Code.fromInline(`
        const { DynamoDBClient, GetItemCommand } = require('@aws-sdk/client-dynamodb');
        const dynamodb = new DynamoDBClient({});
        
        async function getAllowedDomains() {
          try {
            const result = await dynamodb.send(new GetItemCommand({
              TableName: 'SandboxSettings',
              Key: { settingKey: { S: 'allowed_domains' } },
            }));
            if (result.Item && result.Item.domains && result.Item.domains.SS) {
              return result.Item.domains.SS;
            }
          } catch (err) {
            console.log('Error fetching domains:', err);
          }
          return ['amazon.com']; // Default fallback
        }
        
        exports.handler = async (event) => {
          // Skip validation for admin-created users
          if (event.triggerSource === 'PreSignUp_AdminCreateUser') {
            event.response.autoConfirmUser = true;
            event.response.autoVerifyEmail = true;
            return event;
          }
          
          // Validate self-signup emails against allowed domains
          const email = (event.request.userAttributes.email || '').toLowerCase();
          const emailDomain = email.split('@')[1];
          
          if (!emailDomain) {
            throw new Error('Invalid email address');
          }
          
          const allowedDomains = await getAllowedDomains();
          const isAllowed = allowedDomains.some(d => 
            emailDomain === d.toLowerCase() || emailDomain.endsWith('.' + d.toLowerCase())
          );
          
          if (!isAllowed) {
            throw new Error('Email domain not allowed. Allowed domains: ' + allowedDomains.join(', '));
          }
          
          event.response.autoConfirmUser = false;
          event.response.autoVerifyEmail = true;
          return event;
        };
      `),
      description: 'Validates signup emails against allowed domains from DynamoDB',
    });
    
    // Grant DynamoDB read access to PreSignUp Lambda
    preSignupLambda.addToRolePolicy(new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      actions: ['dynamodb:GetItem'],
      resources: ['arn:aws:dynamodb:*:*:table/SandboxSettings'],
    }));

    // Create User Pool
    this.userPool = new cognito.UserPool(this, 'SandboxUserPool', {
      userPoolName: 'innovation-sandbox-users',
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      standardAttributes: {
        email: { required: true, mutable: true },
        givenName: { required: true, mutable: true },
        familyName: { required: true, mutable: true },
      },
      passwordPolicy: {
        minLength: 8,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: false,
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      lambdaTriggers: {
        preSignUp: preSignupLambda,
      },
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // Create admin group
    new cognito.CfnUserPoolGroup(this, 'AdminGroup', {
      userPoolId: this.userPool.userPoolId,
      groupName: 'admins',
      description: 'Administrators with full access',
    });

    // Create User Pool Domain
    const domainPrefix = `sandbox-${cdk.Aws.ACCOUNT_ID}`;
    this.userPoolDomain = this.userPool.addDomain('CognitoDomain', {
      cognitoDomain: { domainPrefix },
    });

    // Create App Client
    this.userPoolClient = this.userPool.addClient('WebClient', {
      userPoolClientName: 'sandbox-web-client',
      generateSecret: false,
      authFlows: {
        userPassword: true,
        userSrp: true,
      },
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [
          cognito.OAuthScope.EMAIL,
          cognito.OAuthScope.OPENID,
          cognito.OAuthScope.PROFILE,
        ],
        callbackUrls: props.callbackUrls,
        logoutUrls: props.logoutUrls,
      },
      preventUserExistenceErrors: true,
    });

    // Outputs
    new cdk.CfnOutput(this, 'UserPoolId', {
      value: this.userPool.userPoolId,
      description: 'Cognito User Pool ID',
    });

    new cdk.CfnOutput(this, 'UserPoolClientId', {
      value: this.userPoolClient.userPoolClientId,
      description: 'Cognito User Pool Client ID',
    });

    new cdk.CfnOutput(this, 'CognitoDomain', {
      value: `${domainPrefix}.auth.${cdk.Aws.REGION}.amazoncognito.com`,
      description: 'Cognito Hosted UI Domain',
    });
  }
}
