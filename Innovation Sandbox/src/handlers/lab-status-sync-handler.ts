/**
 * Lambda handler for syncing Lab EC2 instance status
 * Runs on a schedule to keep DynamoDB in sync with actual EC2 state
 * 
 * This ensures the frontend always shows accurate instance status
 * without relying on user-triggered refreshes.
 */

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, ScanCommand, PutCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import { STSClient, AssumeRoleCommand } from '@aws-sdk/client-sts';
import { EC2Client, DescribeInstancesCommand } from '@aws-sdk/client-ec2';

const dynamoClient = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(dynamoClient, {
  marshallOptions: {
    removeUndefinedValues: true,
  },
});
const stsClient = new STSClient({});

const LABS_TABLE = process.env.LABS_TABLE_NAME || 'SandboxLabs';
const SANDBOX_TABLE = process.env.SANDBOX_TABLE_NAME || 'SandboxState';

interface Lab {
  id: string;
  sandboxId: string;
  instanceId?: string;
  instanceState: string;
  publicIp?: string;
  privateIp?: string;
  ssmSessionUrl?: string;
  [key: string]: unknown;
}

interface Sandbox {
  sandboxId: string;
  roleArn?: string;
  [key: string]: unknown;
}

async function getSandbox(sandboxId: string): Promise<Sandbox | null> {
  const result = await docClient.send(new GetCommand({
    TableName: SANDBOX_TABLE,
    Key: { sandboxId },
  }));
  return result.Item as Sandbox | null;
}

async function getEC2ClientForSandbox(roleArn: string): Promise<EC2Client> {
  const assumeRoleResult = await stsClient.send(new AssumeRoleCommand({
    RoleArn: roleArn,
    RoleSessionName: 'LabStatusSync',
    DurationSeconds: 900,
  }));

  const credentials = assumeRoleResult.Credentials;
  if (!credentials) {
    throw new Error('Failed to assume sandbox role');
  }

  return new EC2Client({
    credentials: {
      accessKeyId: credentials.AccessKeyId!,
      secretAccessKey: credentials.SecretAccessKey!,
      sessionToken: credentials.SessionToken,
    },
  });
}

async function getInstanceStatus(ec2Client: EC2Client, instanceId: string): Promise<{
  state: string;
  publicIp?: string;
  privateIp?: string;
}> {
  try {
    const result = await ec2Client.send(new DescribeInstancesCommand({
      InstanceIds: [instanceId],
    }));
    const instance = result.Reservations?.[0]?.Instances?.[0];
    return {
      state: instance?.State?.Name || 'unknown',
      publicIp: instance?.PublicIpAddress,
      privateIp: instance?.PrivateIpAddress,
    };
  } catch (err) {
    console.error(`Failed to get status for instance ${instanceId}:`, err);
    return { state: 'unknown' };
  }
}

export async function handler(): Promise<{ statusCode: number; body: string }> {
  console.log('Starting lab status sync...');
  
  // Get all labs that have an instance and are in a transitional state
  const transitionalStates = ['pending', 'provisioning', 'stopping', 'starting', 'shutting-down'];
  
  const result = await docClient.send(new ScanCommand({
    TableName: LABS_TABLE,
  }));
  
  const labs = (result.Items || []) as Lab[];
  const labsToSync = labs.filter(lab => 
    lab.instanceId && transitionalStates.includes(lab.instanceState)
  );
  
  console.log(`Found ${labsToSync.length} labs in transitional state to sync`);
  
  let updated = 0;
  let errors = 0;
  
  // Group labs by sandbox for efficient role assumption
  const labsBySandbox = new Map<string, Lab[]>();
  for (const lab of labsToSync) {
    const existing = labsBySandbox.get(lab.sandboxId) || [];
    existing.push(lab);
    labsBySandbox.set(lab.sandboxId, existing);
  }
  
  for (const [sandboxId, sandboxLabs] of labsBySandbox) {
    try {
      const sandbox = await getSandbox(sandboxId);
      
      // Use sandbox role if available, otherwise use Lambda's default credentials
      const ec2Client = sandbox?.roleArn 
        ? await getEC2ClientForSandbox(sandbox.roleArn)
        : new EC2Client({});
      
      for (const lab of sandboxLabs) {
        try {
          if (!lab.instanceId) continue;
          
          const status = await getInstanceStatus(ec2Client, lab.instanceId);
          
          // Only update if state changed
          if (status.state !== lab.instanceState || 
              status.publicIp !== lab.publicIp || 
              status.privateIp !== lab.privateIp) {
            
            const region = process.env.AWS_REGION || 'ap-south-1';
            const updatedLab: Lab = {
              ...lab,
              instanceState: status.state,
              publicIp: status.publicIp,
              privateIp: status.privateIp,
            };
            
            // Generate SSM session URL for running instances
            if (status.state === 'running' && lab.instanceId) {
              updatedLab.ssmSessionUrl = `https://${region}.console.aws.amazon.com/systems-manager/session-manager/${lab.instanceId}?region=${region}`;
            }
            
            await docClient.send(new PutCommand({
              TableName: LABS_TABLE,
              Item: updatedLab,
            }));
            
            console.log(`Updated lab ${lab.id}: ${lab.instanceState} -> ${status.state}`);
            updated++;
          }
        } catch (err) {
          console.error(`Failed to sync lab ${lab.id}:`, err);
          errors++;
        }
      }
    } catch (err) {
      console.error(`Failed to process sandbox ${sandboxId}:`, err);
      errors++;
    }
  }
  
  const message = `Lab status sync complete. Updated: ${updated}, Errors: ${errors}`;
  console.log(message);
  
  return {
    statusCode: 200,
    body: JSON.stringify({ message, updated, errors }),
  };
}
