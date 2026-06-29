/**
 * CDK Stack for Sandbox IAM Roles
 * 
 * Creates restricted IAM roles that simulate sandbox access within the management account.
 * Each sandbox gets a dedicated role with limited permissions.
 */

import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';

export interface SandboxRolesStackProps extends cdk.StackProps {
  sandboxTable: dynamodb.ITable;
  cognitoUserPoolArn?: string;
}

export class SandboxRolesStack extends cdk.Stack {
  public readonly sandboxRoleCreator: lambda.Function;

  constructor(scope: Construct, id: string, props: SandboxRolesStackProps) {
    super(scope, id, props);

    // Lambda to create sandbox-specific IAM roles
    this.sandboxRoleCreator = new lambda.Function(this, 'SandboxRoleCreator', {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: 'index.handler',
      timeout: cdk.Duration.seconds(60),
      code: lambda.Code.fromInline(`
const { IAMClient, CreateRoleCommand, PutRolePolicyCommand, DeleteRoleCommand, DeleteRolePolicyCommand } = require('@aws-sdk/client-iam');
const iam = new IAMClient({});

const SANDBOX_POLICY = {
  Version: '2012-10-17',
  Statement: [
    {
      Sid: 'AllowCommonServices',
      Effect: 'Allow',
      Action: [
        'ec2:*',
        's3:*',
        'lambda:*',
        'dynamodb:*',
        'rds:*',
        'sns:*',
        'sqs:*',
        'cloudwatch:*',
        'logs:*',
        'apigateway:*',
        'cloudformation:*',
        'iam:Get*',
        'iam:List*',
        'iam:PassRole',
        'sts:GetCallerIdentity',
      ],
      Resource: '*',
    },
    {
      Sid: 'DenyHighRiskActions',
      Effect: 'Deny',
      Action: [
        'organizations:*',
        'account:*',
        'iam:CreateUser',
        'iam:DeleteUser',
        'iam:CreateAccessKey',
        'iam:UpdateAccountPasswordPolicy',
        'iam:DeleteAccountPasswordPolicy',
        'ec2:*Reserved*',
        'ec2:*Spot*',
        'rds:Purchase*',
        'savingsplans:*',
      ],
      Resource: '*',
    },
    {
      Sid: 'RestrictRegions',
      Effect: 'Deny',
      Action: '*',
      Resource: '*',
      Condition: {
        StringNotEquals: {
          'aws:RequestedRegion': ['ap-south-1', 'us-east-1']
        }
      }
    }
  ]
};

exports.handler = async (event) => {
  console.log('Event:', JSON.stringify(event, null, 2));
  
  const { action, sandboxId, ownerEmail } = event;
  const roleName = 'SandboxRole-' + sandboxId.substring(0, 8);
  const accountId = process.env.AWS_ACCOUNT_ID || event.accountId;
  
  try {
    if (action === 'CREATE') {
      // Create the sandbox role
      const trustPolicy = {
        Version: '2012-10-17',
        Statement: [{
          Effect: 'Allow',
          Principal: {
            AWS: 'arn:aws:iam::' + accountId + ':root'
          },
          Action: 'sts:AssumeRole',
          Condition: {
            StringEquals: {
              'sts:ExternalId': sandboxId
            }
          }
        }]
      };
      
      await iam.send(new CreateRoleCommand({
        RoleName: roleName,
        AssumeRolePolicyDocument: JSON.stringify(trustPolicy),
        Description: 'Sandbox role for ' + ownerEmail,
        Tags: [
          { Key: 'SandboxId', Value: sandboxId },
          { Key: 'Owner', Value: ownerEmail },
          { Key: 'ManagedBy', Value: 'InnovationSandbox' }
        ],
        MaxSessionDuration: 43200 // 12 hours
      }));
      
      // Attach the sandbox policy
      await iam.send(new PutRolePolicyCommand({
        RoleName: roleName,
        PolicyName: 'SandboxPermissions',
        PolicyDocument: JSON.stringify(SANDBOX_POLICY)
      }));
      
      const roleArn = 'arn:aws:iam::' + accountId + ':role/' + roleName;
      const consoleUrl = 'https://signin.aws.amazon.com/switchrole?account=' + accountId + '&roleName=' + roleName + '&displayName=Sandbox-' + sandboxId.substring(0,8);
      
      return {
        success: true,
        roleArn,
        roleName,
        consoleUrl,
        externalId: sandboxId
      };
      
    } else if (action === 'DELETE') {
      // Delete the sandbox role
      try {
        await iam.send(new DeleteRolePolicyCommand({
          RoleName: roleName,
          PolicyName: 'SandboxPermissions'
        }));
      } catch (e) { console.log('Policy already deleted or not found'); }
      
      try {
        await iam.send(new DeleteRoleCommand({ RoleName: roleName }));
      } catch (e) { console.log('Role already deleted or not found'); }
      
      return { success: true, deleted: roleName };
    }
    
    return { success: false, error: 'Unknown action' };
    
  } catch (error) {
    console.error('Error:', error);
    return { success: false, error: error.message };
  }
};
      `),
      environment: {
        AWS_ACCOUNT_ID: cdk.Aws.ACCOUNT_ID,
      },
    });

    // Grant IAM permissions to the Lambda
    this.sandboxRoleCreator.addToRolePolicy(new iam.PolicyStatement({
      actions: [
        'iam:CreateRole',
        'iam:DeleteRole',
        'iam:PutRolePolicy',
        'iam:DeleteRolePolicy',
        'iam:TagRole',
        'iam:GetRole',
      ],
      resources: [
        `arn:aws:iam::${cdk.Aws.ACCOUNT_ID}:role/SandboxRole-*`,
      ],
    }));

    // Output
    new cdk.CfnOutput(this, 'RoleCreatorArn', {
      value: this.sandboxRoleCreator.functionArn,
      description: 'ARN of the Sandbox Role Creator Lambda',
    });
  }
}
