"use strict";
/**
 * CDK Stack for Sandbox IAM Roles
 *
 * Creates restricted IAM roles that simulate sandbox access within the management account.
 * Each sandbox gets a dedicated role with limited permissions.
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.SandboxRolesStack = void 0;
const cdk = __importStar(require("aws-cdk-lib"));
const iam = __importStar(require("aws-cdk-lib/aws-iam"));
const lambda = __importStar(require("aws-cdk-lib/aws-lambda"));
class SandboxRolesStack extends cdk.Stack {
    sandboxRoleCreator;
    constructor(scope, id, props) {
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
exports.SandboxRolesStack = SandboxRolesStack;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoic2FuZGJveC1yb2xlcy1zdGFjay5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uL3NyYy9pbmZyYXN0cnVjdHVyZS9zYW5kYm94LXJvbGVzLXN0YWNrLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7QUFBQTs7Ozs7R0FLRzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7O0FBRUgsaURBQW1DO0FBQ25DLHlEQUEyQztBQUUzQywrREFBaUQ7QUFRakQsTUFBYSxpQkFBa0IsU0FBUSxHQUFHLENBQUMsS0FBSztJQUM5QixrQkFBa0IsQ0FBa0I7SUFFcEQsWUFBWSxLQUFnQixFQUFFLEVBQVUsRUFBRSxLQUE2QjtRQUNyRSxLQUFLLENBQUMsS0FBSyxFQUFFLEVBQUUsRUFBRSxLQUFLLENBQUMsQ0FBQztRQUV4Qiw4Q0FBOEM7UUFDOUMsSUFBSSxDQUFDLGtCQUFrQixHQUFHLElBQUksTUFBTSxDQUFDLFFBQVEsQ0FBQyxJQUFJLEVBQUUsb0JBQW9CLEVBQUU7WUFDeEUsT0FBTyxFQUFFLE1BQU0sQ0FBQyxPQUFPLENBQUMsV0FBVztZQUNuQyxPQUFPLEVBQUUsZUFBZTtZQUN4QixPQUFPLEVBQUUsR0FBRyxDQUFDLFFBQVEsQ0FBQyxPQUFPLENBQUMsRUFBRSxDQUFDO1lBQ2pDLElBQUksRUFBRSxNQUFNLENBQUMsSUFBSSxDQUFDLFVBQVUsQ0FBQzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7T0E0STVCLENBQUM7WUFDRixXQUFXLEVBQUU7Z0JBQ1gsY0FBYyxFQUFFLEdBQUcsQ0FBQyxHQUFHLENBQUMsVUFBVTthQUNuQztTQUNGLENBQUMsQ0FBQztRQUVILHNDQUFzQztRQUN0QyxJQUFJLENBQUMsa0JBQWtCLENBQUMsZUFBZSxDQUFDLElBQUksR0FBRyxDQUFDLGVBQWUsQ0FBQztZQUM5RCxPQUFPLEVBQUU7Z0JBQ1AsZ0JBQWdCO2dCQUNoQixnQkFBZ0I7Z0JBQ2hCLG1CQUFtQjtnQkFDbkIsc0JBQXNCO2dCQUN0QixhQUFhO2dCQUNiLGFBQWE7YUFDZDtZQUNELFNBQVMsRUFBRTtnQkFDVCxnQkFBZ0IsR0FBRyxDQUFDLEdBQUcsQ0FBQyxVQUFVLHFCQUFxQjthQUN4RDtTQUNGLENBQUMsQ0FBQyxDQUFDO1FBRUosU0FBUztRQUNULElBQUksR0FBRyxDQUFDLFNBQVMsQ0FBQyxJQUFJLEVBQUUsZ0JBQWdCLEVBQUU7WUFDeEMsS0FBSyxFQUFFLElBQUksQ0FBQyxrQkFBa0IsQ0FBQyxXQUFXO1lBQzFDLFdBQVcsRUFBRSx3Q0FBd0M7U0FDdEQsQ0FBQyxDQUFDO0lBQ0wsQ0FBQztDQUNGO0FBbExELDhDQWtMQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogQ0RLIFN0YWNrIGZvciBTYW5kYm94IElBTSBSb2xlc1xuICogXG4gKiBDcmVhdGVzIHJlc3RyaWN0ZWQgSUFNIHJvbGVzIHRoYXQgc2ltdWxhdGUgc2FuZGJveCBhY2Nlc3Mgd2l0aGluIHRoZSBtYW5hZ2VtZW50IGFjY291bnQuXG4gKiBFYWNoIHNhbmRib3ggZ2V0cyBhIGRlZGljYXRlZCByb2xlIHdpdGggbGltaXRlZCBwZXJtaXNzaW9ucy5cbiAqL1xuXG5pbXBvcnQgKiBhcyBjZGsgZnJvbSAnYXdzLWNkay1saWInO1xuaW1wb3J0ICogYXMgaWFtIGZyb20gJ2F3cy1jZGstbGliL2F3cy1pYW0nO1xuaW1wb3J0ICogYXMgZHluYW1vZGIgZnJvbSAnYXdzLWNkay1saWIvYXdzLWR5bmFtb2RiJztcbmltcG9ydCAqIGFzIGxhbWJkYSBmcm9tICdhd3MtY2RrLWxpYi9hd3MtbGFtYmRhJztcbmltcG9ydCB7IENvbnN0cnVjdCB9IGZyb20gJ2NvbnN0cnVjdHMnO1xuXG5leHBvcnQgaW50ZXJmYWNlIFNhbmRib3hSb2xlc1N0YWNrUHJvcHMgZXh0ZW5kcyBjZGsuU3RhY2tQcm9wcyB7XG4gIHNhbmRib3hUYWJsZTogZHluYW1vZGIuSVRhYmxlO1xuICBjb2duaXRvVXNlclBvb2xBcm4/OiBzdHJpbmc7XG59XG5cbmV4cG9ydCBjbGFzcyBTYW5kYm94Um9sZXNTdGFjayBleHRlbmRzIGNkay5TdGFjayB7XG4gIHB1YmxpYyByZWFkb25seSBzYW5kYm94Um9sZUNyZWF0b3I6IGxhbWJkYS5GdW5jdGlvbjtcblxuICBjb25zdHJ1Y3RvcihzY29wZTogQ29uc3RydWN0LCBpZDogc3RyaW5nLCBwcm9wczogU2FuZGJveFJvbGVzU3RhY2tQcm9wcykge1xuICAgIHN1cGVyKHNjb3BlLCBpZCwgcHJvcHMpO1xuXG4gICAgLy8gTGFtYmRhIHRvIGNyZWF0ZSBzYW5kYm94LXNwZWNpZmljIElBTSByb2xlc1xuICAgIHRoaXMuc2FuZGJveFJvbGVDcmVhdG9yID0gbmV3IGxhbWJkYS5GdW5jdGlvbih0aGlzLCAnU2FuZGJveFJvbGVDcmVhdG9yJywge1xuICAgICAgcnVudGltZTogbGFtYmRhLlJ1bnRpbWUuTk9ERUpTXzE4X1gsXG4gICAgICBoYW5kbGVyOiAnaW5kZXguaGFuZGxlcicsXG4gICAgICB0aW1lb3V0OiBjZGsuRHVyYXRpb24uc2Vjb25kcyg2MCksXG4gICAgICBjb2RlOiBsYW1iZGEuQ29kZS5mcm9tSW5saW5lKGBcbmNvbnN0IHsgSUFNQ2xpZW50LCBDcmVhdGVSb2xlQ29tbWFuZCwgUHV0Um9sZVBvbGljeUNvbW1hbmQsIERlbGV0ZVJvbGVDb21tYW5kLCBEZWxldGVSb2xlUG9saWN5Q29tbWFuZCB9ID0gcmVxdWlyZSgnQGF3cy1zZGsvY2xpZW50LWlhbScpO1xuY29uc3QgaWFtID0gbmV3IElBTUNsaWVudCh7fSk7XG5cbmNvbnN0IFNBTkRCT1hfUE9MSUNZID0ge1xuICBWZXJzaW9uOiAnMjAxMi0xMC0xNycsXG4gIFN0YXRlbWVudDogW1xuICAgIHtcbiAgICAgIFNpZDogJ0FsbG93Q29tbW9uU2VydmljZXMnLFxuICAgICAgRWZmZWN0OiAnQWxsb3cnLFxuICAgICAgQWN0aW9uOiBbXG4gICAgICAgICdlYzI6KicsXG4gICAgICAgICdzMzoqJyxcbiAgICAgICAgJ2xhbWJkYToqJyxcbiAgICAgICAgJ2R5bmFtb2RiOionLFxuICAgICAgICAncmRzOionLFxuICAgICAgICAnc25zOionLFxuICAgICAgICAnc3FzOionLFxuICAgICAgICAnY2xvdWR3YXRjaDoqJyxcbiAgICAgICAgJ2xvZ3M6KicsXG4gICAgICAgICdhcGlnYXRld2F5OionLFxuICAgICAgICAnY2xvdWRmb3JtYXRpb246KicsXG4gICAgICAgICdpYW06R2V0KicsXG4gICAgICAgICdpYW06TGlzdConLFxuICAgICAgICAnaWFtOlBhc3NSb2xlJyxcbiAgICAgICAgJ3N0czpHZXRDYWxsZXJJZGVudGl0eScsXG4gICAgICBdLFxuICAgICAgUmVzb3VyY2U6ICcqJyxcbiAgICB9LFxuICAgIHtcbiAgICAgIFNpZDogJ0RlbnlIaWdoUmlza0FjdGlvbnMnLFxuICAgICAgRWZmZWN0OiAnRGVueScsXG4gICAgICBBY3Rpb246IFtcbiAgICAgICAgJ29yZ2FuaXphdGlvbnM6KicsXG4gICAgICAgICdhY2NvdW50OionLFxuICAgICAgICAnaWFtOkNyZWF0ZVVzZXInLFxuICAgICAgICAnaWFtOkRlbGV0ZVVzZXInLFxuICAgICAgICAnaWFtOkNyZWF0ZUFjY2Vzc0tleScsXG4gICAgICAgICdpYW06VXBkYXRlQWNjb3VudFBhc3N3b3JkUG9saWN5JyxcbiAgICAgICAgJ2lhbTpEZWxldGVBY2NvdW50UGFzc3dvcmRQb2xpY3knLFxuICAgICAgICAnZWMyOipSZXNlcnZlZConLFxuICAgICAgICAnZWMyOipTcG90KicsXG4gICAgICAgICdyZHM6UHVyY2hhc2UqJyxcbiAgICAgICAgJ3NhdmluZ3NwbGFuczoqJyxcbiAgICAgIF0sXG4gICAgICBSZXNvdXJjZTogJyonLFxuICAgIH0sXG4gICAge1xuICAgICAgU2lkOiAnUmVzdHJpY3RSZWdpb25zJyxcbiAgICAgIEVmZmVjdDogJ0RlbnknLFxuICAgICAgQWN0aW9uOiAnKicsXG4gICAgICBSZXNvdXJjZTogJyonLFxuICAgICAgQ29uZGl0aW9uOiB7XG4gICAgICAgIFN0cmluZ05vdEVxdWFsczoge1xuICAgICAgICAgICdhd3M6UmVxdWVzdGVkUmVnaW9uJzogWydhcC1zb3V0aC0xJywgJ3VzLWVhc3QtMSddXG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9XG4gIF1cbn07XG5cbmV4cG9ydHMuaGFuZGxlciA9IGFzeW5jIChldmVudCkgPT4ge1xuICBjb25zb2xlLmxvZygnRXZlbnQ6JywgSlNPTi5zdHJpbmdpZnkoZXZlbnQsIG51bGwsIDIpKTtcbiAgXG4gIGNvbnN0IHsgYWN0aW9uLCBzYW5kYm94SWQsIG93bmVyRW1haWwgfSA9IGV2ZW50O1xuICBjb25zdCByb2xlTmFtZSA9ICdTYW5kYm94Um9sZS0nICsgc2FuZGJveElkLnN1YnN0cmluZygwLCA4KTtcbiAgY29uc3QgYWNjb3VudElkID0gcHJvY2Vzcy5lbnYuQVdTX0FDQ09VTlRfSUQgfHwgZXZlbnQuYWNjb3VudElkO1xuICBcbiAgdHJ5IHtcbiAgICBpZiAoYWN0aW9uID09PSAnQ1JFQVRFJykge1xuICAgICAgLy8gQ3JlYXRlIHRoZSBzYW5kYm94IHJvbGVcbiAgICAgIGNvbnN0IHRydXN0UG9saWN5ID0ge1xuICAgICAgICBWZXJzaW9uOiAnMjAxMi0xMC0xNycsXG4gICAgICAgIFN0YXRlbWVudDogW3tcbiAgICAgICAgICBFZmZlY3Q6ICdBbGxvdycsXG4gICAgICAgICAgUHJpbmNpcGFsOiB7XG4gICAgICAgICAgICBBV1M6ICdhcm46YXdzOmlhbTo6JyArIGFjY291bnRJZCArICc6cm9vdCdcbiAgICAgICAgICB9LFxuICAgICAgICAgIEFjdGlvbjogJ3N0czpBc3N1bWVSb2xlJyxcbiAgICAgICAgICBDb25kaXRpb246IHtcbiAgICAgICAgICAgIFN0cmluZ0VxdWFsczoge1xuICAgICAgICAgICAgICAnc3RzOkV4dGVybmFsSWQnOiBzYW5kYm94SWRcbiAgICAgICAgICAgIH1cbiAgICAgICAgICB9XG4gICAgICAgIH1dXG4gICAgICB9O1xuICAgICAgXG4gICAgICBhd2FpdCBpYW0uc2VuZChuZXcgQ3JlYXRlUm9sZUNvbW1hbmQoe1xuICAgICAgICBSb2xlTmFtZTogcm9sZU5hbWUsXG4gICAgICAgIEFzc3VtZVJvbGVQb2xpY3lEb2N1bWVudDogSlNPTi5zdHJpbmdpZnkodHJ1c3RQb2xpY3kpLFxuICAgICAgICBEZXNjcmlwdGlvbjogJ1NhbmRib3ggcm9sZSBmb3IgJyArIG93bmVyRW1haWwsXG4gICAgICAgIFRhZ3M6IFtcbiAgICAgICAgICB7IEtleTogJ1NhbmRib3hJZCcsIFZhbHVlOiBzYW5kYm94SWQgfSxcbiAgICAgICAgICB7IEtleTogJ093bmVyJywgVmFsdWU6IG93bmVyRW1haWwgfSxcbiAgICAgICAgICB7IEtleTogJ01hbmFnZWRCeScsIFZhbHVlOiAnSW5ub3ZhdGlvblNhbmRib3gnIH1cbiAgICAgICAgXSxcbiAgICAgICAgTWF4U2Vzc2lvbkR1cmF0aW9uOiA0MzIwMCAvLyAxMiBob3Vyc1xuICAgICAgfSkpO1xuICAgICAgXG4gICAgICAvLyBBdHRhY2ggdGhlIHNhbmRib3ggcG9saWN5XG4gICAgICBhd2FpdCBpYW0uc2VuZChuZXcgUHV0Um9sZVBvbGljeUNvbW1hbmQoe1xuICAgICAgICBSb2xlTmFtZTogcm9sZU5hbWUsXG4gICAgICAgIFBvbGljeU5hbWU6ICdTYW5kYm94UGVybWlzc2lvbnMnLFxuICAgICAgICBQb2xpY3lEb2N1bWVudDogSlNPTi5zdHJpbmdpZnkoU0FOREJPWF9QT0xJQ1kpXG4gICAgICB9KSk7XG4gICAgICBcbiAgICAgIGNvbnN0IHJvbGVBcm4gPSAnYXJuOmF3czppYW06OicgKyBhY2NvdW50SWQgKyAnOnJvbGUvJyArIHJvbGVOYW1lO1xuICAgICAgY29uc3QgY29uc29sZVVybCA9ICdodHRwczovL3NpZ25pbi5hd3MuYW1hem9uLmNvbS9zd2l0Y2hyb2xlP2FjY291bnQ9JyArIGFjY291bnRJZCArICcmcm9sZU5hbWU9JyArIHJvbGVOYW1lICsgJyZkaXNwbGF5TmFtZT1TYW5kYm94LScgKyBzYW5kYm94SWQuc3Vic3RyaW5nKDAsOCk7XG4gICAgICBcbiAgICAgIHJldHVybiB7XG4gICAgICAgIHN1Y2Nlc3M6IHRydWUsXG4gICAgICAgIHJvbGVBcm4sXG4gICAgICAgIHJvbGVOYW1lLFxuICAgICAgICBjb25zb2xlVXJsLFxuICAgICAgICBleHRlcm5hbElkOiBzYW5kYm94SWRcbiAgICAgIH07XG4gICAgICBcbiAgICB9IGVsc2UgaWYgKGFjdGlvbiA9PT0gJ0RFTEVURScpIHtcbiAgICAgIC8vIERlbGV0ZSB0aGUgc2FuZGJveCByb2xlXG4gICAgICB0cnkge1xuICAgICAgICBhd2FpdCBpYW0uc2VuZChuZXcgRGVsZXRlUm9sZVBvbGljeUNvbW1hbmQoe1xuICAgICAgICAgIFJvbGVOYW1lOiByb2xlTmFtZSxcbiAgICAgICAgICBQb2xpY3lOYW1lOiAnU2FuZGJveFBlcm1pc3Npb25zJ1xuICAgICAgICB9KSk7XG4gICAgICB9IGNhdGNoIChlKSB7IGNvbnNvbGUubG9nKCdQb2xpY3kgYWxyZWFkeSBkZWxldGVkIG9yIG5vdCBmb3VuZCcpOyB9XG4gICAgICBcbiAgICAgIHRyeSB7XG4gICAgICAgIGF3YWl0IGlhbS5zZW5kKG5ldyBEZWxldGVSb2xlQ29tbWFuZCh7IFJvbGVOYW1lOiByb2xlTmFtZSB9KSk7XG4gICAgICB9IGNhdGNoIChlKSB7IGNvbnNvbGUubG9nKCdSb2xlIGFscmVhZHkgZGVsZXRlZCBvciBub3QgZm91bmQnKTsgfVxuICAgICAgXG4gICAgICByZXR1cm4geyBzdWNjZXNzOiB0cnVlLCBkZWxldGVkOiByb2xlTmFtZSB9O1xuICAgIH1cbiAgICBcbiAgICByZXR1cm4geyBzdWNjZXNzOiBmYWxzZSwgZXJyb3I6ICdVbmtub3duIGFjdGlvbicgfTtcbiAgICBcbiAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICBjb25zb2xlLmVycm9yKCdFcnJvcjonLCBlcnJvcik7XG4gICAgcmV0dXJuIHsgc3VjY2VzczogZmFsc2UsIGVycm9yOiBlcnJvci5tZXNzYWdlIH07XG4gIH1cbn07XG4gICAgICBgKSxcbiAgICAgIGVudmlyb25tZW50OiB7XG4gICAgICAgIEFXU19BQ0NPVU5UX0lEOiBjZGsuQXdzLkFDQ09VTlRfSUQsXG4gICAgICB9LFxuICAgIH0pO1xuXG4gICAgLy8gR3JhbnQgSUFNIHBlcm1pc3Npb25zIHRvIHRoZSBMYW1iZGFcbiAgICB0aGlzLnNhbmRib3hSb2xlQ3JlYXRvci5hZGRUb1JvbGVQb2xpY3kobmV3IGlhbS5Qb2xpY3lTdGF0ZW1lbnQoe1xuICAgICAgYWN0aW9uczogW1xuICAgICAgICAnaWFtOkNyZWF0ZVJvbGUnLFxuICAgICAgICAnaWFtOkRlbGV0ZVJvbGUnLFxuICAgICAgICAnaWFtOlB1dFJvbGVQb2xpY3knLFxuICAgICAgICAnaWFtOkRlbGV0ZVJvbGVQb2xpY3knLFxuICAgICAgICAnaWFtOlRhZ1JvbGUnLFxuICAgICAgICAnaWFtOkdldFJvbGUnLFxuICAgICAgXSxcbiAgICAgIHJlc291cmNlczogW1xuICAgICAgICBgYXJuOmF3czppYW06OiR7Y2RrLkF3cy5BQ0NPVU5UX0lEfTpyb2xlL1NhbmRib3hSb2xlLSpgLFxuICAgICAgXSxcbiAgICB9KSk7XG5cbiAgICAvLyBPdXRwdXRcbiAgICBuZXcgY2RrLkNmbk91dHB1dCh0aGlzLCAnUm9sZUNyZWF0b3JBcm4nLCB7XG4gICAgICB2YWx1ZTogdGhpcy5zYW5kYm94Um9sZUNyZWF0b3IuZnVuY3Rpb25Bcm4sXG4gICAgICBkZXNjcmlwdGlvbjogJ0FSTiBvZiB0aGUgU2FuZGJveCBSb2xlIENyZWF0b3IgTGFtYmRhJyxcbiAgICB9KTtcbiAgfVxufVxuIl19