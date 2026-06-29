/**
 * Lambda handler for Lab Environment management
 * Labs are created within the user's assigned sandbox environment
 * 
 * Endpoints:
 * - GET /labs - List user's labs
 * - POST /labs - Create lab in user's sandbox
 * - GET /labs/{id} - Get lab details with access info
 * - DELETE /labs/{id} - Terminate lab
 * - POST /labs/{id}/start - Start lab instance
 * - POST /labs/{id}/stop - Stop lab instance
 */

import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, DeleteCommand, ScanCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { STSClient, AssumeRoleCommand } from '@aws-sdk/client-sts';
import { EC2Client, RunInstancesCommand, TerminateInstancesCommand, StartInstancesCommand, StopInstancesCommand, DescribeInstancesCommand } from '@aws-sdk/client-ec2';
import { SSMClient, SendCommandCommand, GetCommandInvocationCommand } from '@aws-sdk/client-ssm';
import { getAuthContext, requireAdmin } from './auth-utils';

const dynamoClient = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(dynamoClient, {
  marshallOptions: {
    removeUndefinedValues: true,
  },
});
const stsClient = new STSClient({});

const LABS_TABLE = process.env.LABS_TABLE_NAME || 'SandboxLabs';
const SANDBOX_TABLE = process.env.SANDBOX_TABLE_NAME || 'SandboxState';
const PROGRESS_TABLE = process.env.LAB_PROGRESS_TABLE_NAME || 'LabProgress';
const COURSES_TABLE = process.env.COURSES_TABLE_NAME || 'SandboxCourses';
const LAB_INSTANCE_PROFILE_ARN = process.env.LAB_INSTANCE_PROFILE_ARN || '';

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

interface Lab {
  id: string;
  sandboxId: string;
  courseId: string;
  courseName: string;
  moduleId?: string;
  userId: string;
  userEmail: string;
  instanceId?: string;
  instanceState: 'pending' | 'running' | 'stopping' | 'stopped' | 'terminated' | 'provisioning' | 'failed';
  publicIp?: string;
  privateIp?: string;
  ssmSessionUrl?: string;
  createdAt: string;
  expiresAt: string;
  lastAccessedAt?: string;
  labConfig: LabConfig;
  errorMessage?: string;
}

interface LabConfig {
  instanceType: string;
  amiId: string;
  setupScript?: string;
  tools: string[];
}

interface Sandbox {
  sandboxId: string;
  ownerId: string;
  ownerEmail: string;
  roleArn?: string;
  status: string;
}

/**
 * Admin-defined grader attached to an exercise. type 'script' runs a bash
 * script on the lab instance via SSM; exit code 0 means the student passed.
 */
interface ExerciseValidation {
  type: 'script';
  script: string;
  points?: number;
  timeoutSeconds?: number;
}

interface Exercise {
  id: string;
  title: string;
  description?: string;
  type: string;
  content?: string;
  solution?: string;
  validation?: ExerciseValidation;
}

interface CourseModule {
  id: string;
  title: string;
  order?: number;
  exercises?: Exercise[];
}

interface Course {
  id: string;
  title: string;
  modules?: CourseModule[];
}

/**
 * Per-user, per-exercise completion record (the cross-validation result).
 */
interface LabProgress {
  userId: string;            // partition key (email)
  progressKey: string;       // sort key: `${courseId}#${exerciseId}`
  courseId: string;
  courseName: string;
  moduleId?: string;
  exerciseId: string;
  exerciseTitle: string;
  labId: string;
  status: 'passed' | 'failed';
  score: number;
  maxScore: number;
  attempts: number;
  output: string;            // truncated grader output for audit
  userEmail: string;
  verifiedAt: string;
}

function generateId(): string {
  return `lab-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

function progressKeyFor(courseId: string, exerciseId: string): string {
  return `${courseId}#${exerciseId}`;
}

async function getCourse(courseId: string): Promise<Course | null> {
  const result = await docClient.send(new GetCommand({
    TableName: COURSES_TABLE,
    Key: { id: courseId },
  }));
  return (result.Item as Course) || null;
}

/** Locate an exercise (and its module) within a course. */
function findExercise(course: Course, exerciseId: string): { module: CourseModule; exercise: Exercise } | null {
  for (const module of course.modules || []) {
    const exercise = (module.exercises || []).find(e => e.id === exerciseId);
    if (exercise) return { module, exercise };
  }
  return null;
}

async function getUserProgress(userId: string, courseId?: string): Promise<LabProgress[]> {
  const result = await docClient.send(new QueryCommand({
    TableName: PROGRESS_TABLE,
    KeyConditionExpression: courseId
      ? 'userId = :u AND begins_with(progressKey, :c)'
      : 'userId = :u',
    ExpressionAttributeValues: courseId
      ? { ':u': userId, ':c': `${courseId}#` }
      : { ':u': userId },
  }));
  return (result.Items || []) as LabProgress[];
}

async function saveProgress(record: LabProgress): Promise<void> {
  await docClient.send(new PutCommand({
    TableName: PROGRESS_TABLE,
    Item: record,
  }));
}

// Get sandbox details to use its role
async function getSandbox(sandboxId: string): Promise<Sandbox | null> {
  const result = await docClient.send(new GetCommand({
    TableName: SANDBOX_TABLE,
    Key: { sandboxId },
  }));
  return result.Item as Sandbox | null;
}

// Create EC2 client using sandbox's IAM role
async function getEC2ClientForSandbox(roleArn: string): Promise<EC2Client> {
  const assumeRoleResult = await stsClient.send(new AssumeRoleCommand({
    RoleArn: roleArn,
    RoleSessionName: 'LabProvisioning',
    DurationSeconds: 3600,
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

async function listUserLabs(userId: string): Promise<Lab[]> {
  const result = await docClient.send(new ScanCommand({
    TableName: LABS_TABLE,
    FilterExpression: 'userId = :userId',
    ExpressionAttributeValues: { ':userId': userId },
  }));
  return (result.Items || []) as Lab[];
}

async function getLabsBySandbox(sandboxId: string): Promise<Lab[]> {
  const result = await docClient.send(new ScanCommand({
    TableName: LABS_TABLE,
    FilterExpression: 'sandboxId = :sandboxId',
    ExpressionAttributeValues: { ':sandboxId': sandboxId },
  }));
  return (result.Items || []) as Lab[];
}

async function getLab(id: string): Promise<Lab | null> {
  const result = await docClient.send(new GetCommand({
    TableName: LABS_TABLE,
    Key: { id },
  }));
  return result.Item as Lab | null;
}

async function saveLab(lab: Lab): Promise<Lab> {
  await docClient.send(new PutCommand({
    TableName: LABS_TABLE,
    Item: lab,
  }));
  return lab;
}

async function deleteLab(id: string): Promise<void> {
  await docClient.send(new DeleteCommand({
    TableName: LABS_TABLE,
    Key: { id },
  }));
}


// AMI IDs for Amazon Linux 2023 by region
const REGION_AMIS: Record<string, string> = {
  'ap-south-1': 'ami-0e35ddab05955cf57', // Amazon Linux 2023 in Mumbai
  'us-east-1': 'ami-0c55b159cbfafe1f0',
  'us-west-2': 'ami-0c55b159cbfafe1f0',
};

// Provision EC2 instance in the user's sandbox
async function provisionLabInstance(lab: Lab, ec2Client: EC2Client): Promise<string> {
  const region = process.env.AWS_REGION || 'ap-south-1';
  // Use region-specific AMI, ignore old default AMI
  const oldDefaultAmi = 'ami-0c55b159cbfafe1f0';
  const configAmi = lab.labConfig.amiId;
  const amiId = (configAmi && configAmi !== oldDefaultAmi) ? configAmi : (REGION_AMIS[region] || REGION_AMIS['ap-south-1']);
  
  const userDataScript = `#!/bin/bash
set -e
yum update -y
# Install common development tools
yum install -y python3 python3-pip git docker
systemctl start docker
systemctl enable docker
# Install SSM agent for browser-based terminal access (already installed on AL2023)
systemctl enable amazon-ssm-agent
systemctl start amazon-ssm-agent
# Install language-specific tools based on course
${lab.labConfig.tools.includes('python') ? 'pip3 install jupyter pandas numpy matplotlib' : ''}
${lab.labConfig.tools.includes('java') ? 'yum install -y java-11-amazon-corretto java-11-amazon-corretto-devel' : ''}
${lab.labConfig.tools.includes('nodejs') ? 'yum install -y nodejs npm && npm install -g typescript ts-node' : ''}
# Custom setup script from course
${lab.labConfig.setupScript || ''}
echo "Lab ${lab.id} ready" > /tmp/lab-ready
`;

  const runParams: any = {
    ImageId: amiId,
    InstanceType: lab.labConfig.instanceType || 't3.micro',
    MinCount: 1,
    MaxCount: 1,
    UserData: Buffer.from(userDataScript).toString('base64'),
    // Attach the SSM-managed instance profile so the grader (SSM Run Command)
    // can run validation scripts on this instance to confirm lab completion.
    ...(LAB_INSTANCE_PROFILE_ARN ? { IamInstanceProfile: { Arn: LAB_INSTANCE_PROFILE_ARN } } : {}),
    TagSpecifications: [{
      ResourceType: 'instance',
      Tags: [
        { Key: 'Name', Value: `Lab-${lab.courseName}-${lab.id.slice(-6)}` },
        { Key: 'LabId', Value: lab.id },
        { Key: 'SandboxId', Value: lab.sandboxId },
        { Key: 'CourseId', Value: lab.courseId },
        { Key: 'UserId', Value: lab.userId },
      ],
    }],
  };

  const result = await ec2Client.send(new RunInstancesCommand(runParams));
  return result.Instances?.[0]?.InstanceId || '';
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
  } catch {
    return { state: 'unknown' };
  }
}

// Build an SSM client using the sandbox's IAM role if available, otherwise
// the Lambda's own credentials (instance in the hub account).
async function getSSMClientForSandbox(roleArn?: string): Promise<SSMClient> {
  if (!roleArn) return new SSMClient({});
  const assumeRoleResult = await stsClient.send(new AssumeRoleCommand({
    RoleArn: roleArn,
    RoleSessionName: 'LabGrading',
    DurationSeconds: 900,
  }));
  const credentials = assumeRoleResult.Credentials;
  if (!credentials) throw new Error('Failed to assume sandbox role');
  return new SSMClient({
    credentials: {
      accessKeyId: credentials.AccessKeyId!,
      secretAccessKey: credentials.SecretAccessKey!,
      sessionToken: credentials.SessionToken,
    },
  });
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

interface GradeResult {
  passed: boolean;
  exitCode: number;
  output: string;
  error?: string;
}

/**
 * Run an admin-defined validation script on the lab instance via SSM Run Command
 * and wait for the result. Exit code 0 == student passed (KodeKode-style check).
 */
async function runGraderOnInstance(
  ssmClient: SSMClient,
  instanceId: string,
  script: string,
  timeoutSeconds: number,
): Promise<GradeResult> {
  // Wrap the script so we always surface a deterministic exit code.
  const wrapped = ['#!/bin/bash', 'set -o pipefail', script].join('\n');

  let commandId: string;
  try {
    const send = await ssmClient.send(new SendCommandCommand({
      InstanceIds: [instanceId],
      DocumentName: 'AWS-RunShellScript',
      Comment: 'Innovation Sandbox lab completion grader',
      TimeoutSeconds: Math.max(30, timeoutSeconds),
      Parameters: {
        commands: [wrapped],
        executionTimeout: [String(Math.max(30, timeoutSeconds))],
      },
    }));
    commandId = send.Command?.CommandId || '';
  } catch (err) {
    return {
      passed: false,
      exitCode: -1,
      output: '',
      error: `Could not send grader to instance (is it SSM-managed and running?): ${err instanceof Error ? err.message : 'unknown error'}`,
    };
  }

  if (!commandId) {
    return { passed: false, exitCode: -1, output: '', error: 'No command ID returned by SSM' };
  }

  // Poll for completion (SSM invocation is async).
  const deadline = Date.now() + (timeoutSeconds + 15) * 1000;
  while (Date.now() < deadline) {
    await sleep(2000);
    try {
      const inv = await ssmClient.send(new GetCommandInvocationCommand({
        CommandId: commandId,
        InstanceId: instanceId,
      }));
      const status = inv.Status; // Pending | InProgress | Success | Failed | Cancelled | TimedOut
      if (status && ['Success', 'Failed', 'Cancelled', 'TimedOut'].includes(status)) {
        const exitCode = inv.ResponseCode ?? -1;
        const stdout = (inv.StandardOutputContent || '').slice(-3000);
        const stderr = (inv.StandardErrorContent || '').slice(-2000);
        const output = [stdout, stderr && `\n[stderr]\n${stderr}`].filter(Boolean).join('');
        return {
          passed: status === 'Success' && exitCode === 0,
          exitCode,
          output: output || '(no output)',
        };
      }
    } catch (err) {
      // InvocationDoesNotExist can occur briefly right after SendCommand; keep polling.
      if (Date.now() >= deadline) {
        return { passed: false, exitCode: -1, output: '', error: err instanceof Error ? err.message : 'Grader polling failed' };
      }
    }
  }

  return { passed: false, exitCode: -1, output: '', error: 'Grader timed out waiting for result' };
}

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const path = event.path;
  const method = event.httpMethod;
  const pathParams = event.pathParameters;
  const queryParams = event.queryStringParameters || {};
  const authContext = getAuthContext(event);

  try {
    // GET /admin/progress - Completion report across all users (admin only)
    if (method === 'GET' && path === '/admin/progress') {
      const adminCheck = requireAdmin(event);
      if (!adminCheck.authorized) {
        return response(403, { error: adminCheck.error });
      }
      const courseId = queryParams.courseId;
      const scanResult = await docClient.send(new ScanCommand({ TableName: PROGRESS_TABLE }));
      let records = (scanResult.Items || []) as LabProgress[];
      if (courseId) {
        records = records.filter(r => r.courseId === courseId);
      }
      return response(200, { progress: records });
    }

    // GET /labs - List user's labs or all labs (admin)
    if (method === 'GET' && path === '/labs') {
      const sandboxId = queryParams.sandboxId;
      const all = queryParams.all;
      
      // Admin: list all labs (requires admin)
      if (all === 'true') {
        const adminCheck = requireAdmin(event);
        if (!adminCheck.authorized) {
          return response(403, { error: adminCheck.error });
        }
        const result = await docClient.send(new ScanCommand({
          TableName: LABS_TABLE,
        }));
        return response(200, { labs: result.Items || [] });
      }
      
      if (sandboxId) {
        const labs = await getLabsBySandbox(sandboxId);
        return response(200, { labs });
      }
      
      // Use authenticated user's ID
      if (authContext.email) {
        const labs = await listUserLabs(authContext.email);
        return response(200, { labs });
      }
      return response(400, { error: 'Could not determine user identity' });
    }

    // POST /labs - Create a new lab in user's sandbox
    if (method === 'POST' && path === '/labs') {
      const body = JSON.parse(event.body || '{}');
      
      if (!body.sandboxId || !body.courseId || !body.userId) {
        return response(400, { error: 'sandboxId, courseId, and userId are required' });
      }

      // Get sandbox to verify ownership and get role
      const sandbox = await getSandbox(body.sandboxId);
      if (!sandbox) {
        return response(404, { error: 'Sandbox not found' });
      }
      if (sandbox.ownerId !== body.userId && sandbox.ownerEmail !== body.userEmail) {
        return response(403, { error: 'Not authorized to create lab in this sandbox' });
      }
      if (sandbox.status !== 'ACTIVE') {
        return response(400, { error: 'Sandbox is not active' });
      }
      // Note: roleArn is optional for demo - labs will be created but EC2 won't be provisioned
      const hasRole = !!sandbox.roleArn;

      const now = new Date();
      const expiresAt = new Date(now.getTime() + 4 * 60 * 60 * 1000); // 4 hours

      const lab: Lab = {
        id: generateId(),
        sandboxId: body.sandboxId,
        courseId: body.courseId,
        courseName: body.courseName || 'Lab',
        moduleId: body.moduleId,
        userId: body.userId,
        userEmail: body.userEmail || '',
        instanceState: 'provisioning',
        createdAt: now.toISOString(),
        expiresAt: expiresAt.toISOString(),
        labConfig: {
          instanceType: body.instanceType || 't3.micro',
          amiId: body.amiId || REGION_AMIS[process.env.AWS_REGION || 'ap-south-1'] || 'ami-0e35ddab05955cf57',
          setupScript: body.setupScript,
          tools: body.tools || ['python'],
        },
      };

      // Save lab first
      await saveLab(lab);

      // Provision EC2 - use sandbox role if available, otherwise use Lambda's role (current account)
      try {
        let ec2Client: EC2Client;
        if (hasRole && sandbox.roleArn) {
          ec2Client = await getEC2ClientForSandbox(sandbox.roleArn);
        } else {
          // Use Lambda's default credentials (current account)
          ec2Client = new EC2Client({});
        }
        
        const instanceId = await provisionLabInstance(lab, ec2Client);
        lab.instanceId = instanceId;
        lab.instanceState = 'pending';
        await saveLab(lab);
      } catch (err) {
        lab.instanceState = 'failed';
        lab.errorMessage = err instanceof Error ? err.message : 'Failed to provision';
        await saveLab(lab);
      }

      return response(201, { message: 'Lab created', lab });
    }

    // GET /labs/{id} - Get lab details
    if (method === 'GET' && pathParams?.id && !path.endsWith('/progress')) {
      const lab = await getLab(pathParams.id);
      if (!lab) {
        return response(404, { error: 'Lab not found' });
      }

      // Update instance status if we have an instance
      if (lab.instanceId) {
        try {
          const sandbox = lab.sandboxId ? await getSandbox(lab.sandboxId) : null;
          // Use sandbox role if available, otherwise use Lambda's default credentials
          const ec2Client = sandbox?.roleArn 
            ? await getEC2ClientForSandbox(sandbox.roleArn)
            : new EC2Client({});
          
          const status = await getInstanceStatus(ec2Client, lab.instanceId);
          lab.instanceState = status.state as Lab['instanceState'];
          lab.publicIp = status.publicIp;
          lab.privateIp = status.privateIp;
          
          // Generate SSM session URL for browser terminal
          if (status.state === 'running') {
            const region = process.env.AWS_REGION || 'us-east-1';
            lab.ssmSessionUrl = `https://${region}.console.aws.amazon.com/systems-manager/session-manager/${lab.instanceId}?region=${region}`;
          }
          
          await saveLab(lab);
        } catch (err) {
          console.log('Status update error:', err);
          // Ignore status update errors
        }
      }

      return response(200, { lab });
    }

    // POST /labs/{id}/start - Start lab instance (owner only)
    if (method === 'POST' && pathParams?.id && path.endsWith('/start')) {
      const lab = await getLab(pathParams.id);
      if (!lab) return response(404, { error: 'Lab not found' });
      
      // Verify ownership - user can only start their own labs
      const currentUser = authContext.email || authContext.userId;
      if (lab.userId !== currentUser && lab.userEmail !== currentUser) {
        return response(403, { error: 'You can only start your own labs' });
      }
      
      if (!lab.instanceId) return response(400, { error: 'Lab has no instance' });

      const sandbox = await getSandbox(lab.sandboxId);
      // Use sandbox role if available, otherwise use Lambda's default credentials
      const ec2Client = sandbox?.roleArn 
        ? await getEC2ClientForSandbox(sandbox.roleArn)
        : new EC2Client({});

      await ec2Client.send(new StartInstancesCommand({ InstanceIds: [lab.instanceId] }));
      
      lab.instanceState = 'pending';
      await saveLab(lab);

      return response(200, { message: 'Lab starting', lab });
    }

    // POST /labs/{id}/stop - Stop lab instance (owner only)
    if (method === 'POST' && pathParams?.id && path.endsWith('/stop')) {
      const lab = await getLab(pathParams.id);
      if (!lab) return response(404, { error: 'Lab not found' });
      
      // Verify ownership - user can only stop their own labs
      const currentUser = authContext.email || authContext.userId;
      if (lab.userId !== currentUser && lab.userEmail !== currentUser) {
        return response(403, { error: 'You can only stop your own labs' });
      }
      
      if (!lab.instanceId) return response(400, { error: 'Lab has no instance' });

      const sandbox = await getSandbox(lab.sandboxId);
      // Use sandbox role if available, otherwise use Lambda's default credentials
      const ec2Client = sandbox?.roleArn 
        ? await getEC2ClientForSandbox(sandbox.roleArn)
        : new EC2Client({});

      await ec2Client.send(new StopInstancesCommand({ InstanceIds: [lab.instanceId] }));
      
      lab.instanceState = 'stopping';
      await saveLab(lab);

      return response(200, { message: 'Lab stopping', lab });
    }

    // POST /labs/{id}/whitelist - Whitelist IP for SSH access (owner only)
    if (method === 'POST' && pathParams?.id && path.endsWith('/whitelist')) {
      const lab = await getLab(pathParams.id);
      if (!lab) return response(404, { error: 'Lab not found' });
      
      // Verify ownership - user can only whitelist IPs for their own labs
      const currentUser = authContext.email || authContext.userId;
      if (lab.userId !== currentUser && lab.userEmail !== currentUser) {
        return response(403, { error: 'You can only whitelist IPs for your own labs' });
      }

      const body = JSON.parse(event.body || '{}');
      const ipAddress = body.ipAddress;
      
      if (!ipAddress || !ipAddress.match(/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/)) {
        return response(400, { error: 'Valid IP address required' });
      }

      // In demo mode, just acknowledge the request
      if (!lab.instanceId) {
        return response(200, { 
          message: `IP ${ipAddress} whitelisted for SSH access (demo mode)`,
          ipAddress,
        });
      }

      // For real instances, add security group rule
      const sandbox = await getSandbox(lab.sandboxId);
      if (sandbox?.roleArn) {
        try {
          const ec2Client = await getEC2ClientForSandbox(sandbox.roleArn);
          // Get instance security groups and add SSH rule
          const describeResult = await ec2Client.send(new DescribeInstancesCommand({
            InstanceIds: [lab.instanceId],
          }));
          const securityGroups = describeResult.Reservations?.[0]?.Instances?.[0]?.SecurityGroups;
          
          if (securityGroups && securityGroups.length > 0) {
            const { AuthorizeSecurityGroupIngressCommand } = await import('@aws-sdk/client-ec2');
            await ec2Client.send(new AuthorizeSecurityGroupIngressCommand({
              GroupId: securityGroups[0].GroupId,
              IpPermissions: [{
                IpProtocol: 'tcp',
                FromPort: 22,
                ToPort: 22,
                IpRanges: [{ CidrIp: `${ipAddress}/32`, Description: `SSH access for ${lab.userId}` }],
              }],
            }));
          }
        } catch (err) {
          // May fail if rule already exists - that's ok
          console.log('Security group update:', err);
        }
      }

      return response(200, {
        message: `IP ${ipAddress} whitelisted for SSH access`,
        ipAddress,
      });
    }

    // GET /labs/{id}/progress - Get the user's completion progress for this lab's course
    if (method === 'GET' && pathParams?.id && path.endsWith('/progress')) {
      const lab = await getLab(pathParams.id);
      if (!lab) return response(404, { error: 'Lab not found' });

      const currentUser = authContext.email || authContext.userId;
      const isOwner = lab.userId === currentUser || lab.userEmail === currentUser;
      if (!isOwner && !authContext.isAdmin) {
        return response(403, { error: 'You can only view your own progress' });
      }

      const owner = lab.userEmail || lab.userId;
      const records = await getUserProgress(owner, lab.courseId);
      const course = await getCourse(lab.courseId);
      const gradable = (course?.modules || [])
        .flatMap(m => m.exercises || [])
        .filter(e => e.validation && e.validation.type === 'script');
      const passed = records.filter(r => r.status === 'passed');
      const percentComplete = gradable.length > 0
        ? Math.round((passed.length / gradable.length) * 100)
        : 0;

      return response(200, {
        progress: records,
        summary: {
          courseId: lab.courseId,
          gradableExercises: gradable.length,
          passedExercises: passed.length,
          percentComplete,
        },
      });
    }

    // POST /labs/{id}/verify - Grade a single exercise on the lab instance (owner only)
    if (method === 'POST' && pathParams?.id && path.endsWith('/verify')) {
      const lab = await getLab(pathParams.id);
      if (!lab) return response(404, { error: 'Lab not found' });

      const currentUser = authContext.email || authContext.userId;
      if (lab.userId !== currentUser && lab.userEmail !== currentUser) {
        return response(403, { error: 'You can only verify your own labs' });
      }

      const body = JSON.parse(event.body || '{}');
      const exerciseId = body.exerciseId;
      if (!exerciseId) {
        return response(400, { error: 'exerciseId is required' });
      }

      if (!lab.instanceId) {
        return response(400, { error: 'Lab has no running instance to grade' });
      }
      if (lab.instanceState !== 'running') {
        return response(400, { error: `Lab instance must be running to verify (current: ${lab.instanceState}). Start the lab and try again.` });
      }

      // Look up the exercise's grader from the course definition.
      const course = await getCourse(lab.courseId);
      if (!course) {
        return response(404, { error: 'Course for this lab was not found' });
      }
      const found = findExercise(course, exerciseId);
      if (!found) {
        return response(404, { error: 'Exercise not found in course' });
      }
      const { module, exercise } = found;
      if (!exercise.validation || exercise.validation.type !== 'script' || !exercise.validation.script?.trim()) {
        return response(400, { error: 'This exercise has no validation script configured' });
      }

      const maxScore = exercise.validation.points ?? 1;
      const timeoutSeconds = Math.min(exercise.validation.timeoutSeconds ?? 60, 300);

      // Run the grader on the instance (sandbox role if present, else hub creds).
      const sandbox = await getSandbox(lab.sandboxId);
      const ssmClient = await getSSMClientForSandbox(sandbox?.roleArn);
      const grade = await runGraderOnInstance(ssmClient, lab.instanceId, exercise.validation.script, timeoutSeconds);

      // Record the attempt (preserve attempt count across retries).
      const owner = lab.userEmail || lab.userId;
      const key = progressKeyFor(lab.courseId, exerciseId);
      const existing = (await docClient.send(new GetCommand({
        TableName: PROGRESS_TABLE,
        Key: { userId: owner, progressKey: key },
      }))).Item as LabProgress | undefined;

      const record: LabProgress = {
        userId: owner,
        progressKey: key,
        courseId: lab.courseId,
        courseName: lab.courseName,
        moduleId: module.id,
        exerciseId,
        exerciseTitle: exercise.title,
        labId: lab.id,
        status: grade.passed ? 'passed' : 'failed',
        score: grade.passed ? maxScore : 0,
        maxScore,
        attempts: (existing?.attempts ?? 0) + 1,
        output: (grade.error ? `${grade.error}\n` : '') + grade.output,
        userEmail: lab.userEmail || '',
        verifiedAt: new Date().toISOString(),
      };
      await saveProgress(record);

      // Recompute overall course progress for the response.
      const allRecords = await getUserProgress(owner, lab.courseId);
      const gradable = (course.modules || [])
        .flatMap(m => m.exercises || [])
        .filter(e => e.validation && e.validation.type === 'script');
      const passedCount = allRecords.filter(r => r.status === 'passed').length;
      const percentComplete = gradable.length > 0
        ? Math.round((passedCount / gradable.length) * 100)
        : 0;

      return response(200, {
        passed: grade.passed,
        exitCode: grade.exitCode,
        output: record.output,
        error: grade.error,
        record,
        summary: {
          courseId: lab.courseId,
          gradableExercises: gradable.length,
          passedExercises: passedCount,
          percentComplete,
        },
      });
    }

    // DELETE /labs/{id} - Terminate lab (owner only)
    if (method === 'DELETE' && pathParams?.id) {
      const lab = await getLab(pathParams.id);
      if (!lab) return response(404, { error: 'Lab not found' });

      // Verify ownership - user can only terminate their own labs
      const currentUser = authContext.email || authContext.userId;
      if (lab.userId !== currentUser && lab.userEmail !== currentUser) {
        return response(403, { error: 'You can only terminate your own labs' });
      }

      // Terminate EC2 if exists
      if (lab.instanceId) {
        try {
          const sandbox = lab.sandboxId ? await getSandbox(lab.sandboxId) : null;
          // Use sandbox role if available, otherwise use Lambda's default credentials
          const ec2Client = sandbox?.roleArn 
            ? await getEC2ClientForSandbox(sandbox.roleArn)
            : new EC2Client({});
          await ec2Client.send(new TerminateInstancesCommand({ InstanceIds: [lab.instanceId] }));
        } catch {
          // Continue even if termination fails
        }
      }

      await deleteLab(lab.id);
      return response(200, { message: 'Lab terminated' });
    }

    return response(404, { error: 'Not found' });

  } catch (error) {
    console.error('Lab handler error:', error);
    return response(500, { error: error instanceof Error ? error.message : 'Internal server error' });
  }
}
