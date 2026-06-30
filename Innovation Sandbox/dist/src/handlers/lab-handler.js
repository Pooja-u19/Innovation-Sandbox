"use strict";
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
exports.handler = handler;
const client_dynamodb_1 = require("@aws-sdk/client-dynamodb");
const lib_dynamodb_1 = require("@aws-sdk/lib-dynamodb");
const client_sts_1 = require("@aws-sdk/client-sts");
const client_ec2_1 = require("@aws-sdk/client-ec2");
const client_ssm_1 = require("@aws-sdk/client-ssm");
const auth_utils_1 = require("./auth-utils");
const dynamoClient = new client_dynamodb_1.DynamoDBClient({});
const docClient = lib_dynamodb_1.DynamoDBDocumentClient.from(dynamoClient, {
    marshallOptions: {
        removeUndefinedValues: true,
    },
});
const stsClient = new client_sts_1.STSClient({});
const LABS_TABLE = process.env.LABS_TABLE_NAME || 'SandboxLabs';
const SANDBOX_TABLE = process.env.SANDBOX_TABLE_NAME || 'SandboxState';
const PROGRESS_TABLE = process.env.LAB_PROGRESS_TABLE_NAME || 'LabProgress';
const COURSES_TABLE = process.env.COURSES_TABLE_NAME || 'SandboxCourses';
const LAB_INSTANCE_PROFILE_ARN = process.env.LAB_INSTANCE_PROFILE_ARN || '';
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
function generateId() {
    return `lab-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}
function progressKeyFor(courseId, exerciseId) {
    return `${courseId}#${exerciseId}`;
}
async function getCourse(courseId) {
    const result = await docClient.send(new lib_dynamodb_1.GetCommand({
        TableName: COURSES_TABLE,
        Key: { id: courseId },
    }));
    return result.Item || null;
}
/** Locate an exercise (and its module) within a course. */
function findExercise(course, exerciseId) {
    for (const module of course.modules || []) {
        const exercise = (module.exercises || []).find(e => e.id === exerciseId);
        if (exercise)
            return { module, exercise };
    }
    return null;
}
async function getUserProgress(userId, courseId) {
    const result = await docClient.send(new lib_dynamodb_1.QueryCommand({
        TableName: PROGRESS_TABLE,
        KeyConditionExpression: courseId
            ? 'userId = :u AND begins_with(progressKey, :c)'
            : 'userId = :u',
        ExpressionAttributeValues: courseId
            ? { ':u': userId, ':c': `${courseId}#` }
            : { ':u': userId },
    }));
    return (result.Items || []);
}
async function saveProgress(record) {
    await docClient.send(new lib_dynamodb_1.PutCommand({
        TableName: PROGRESS_TABLE,
        Item: record,
    }));
}
// Get sandbox details to use its role
async function getSandbox(sandboxId) {
    const result = await docClient.send(new lib_dynamodb_1.GetCommand({
        TableName: SANDBOX_TABLE,
        Key: { sandboxId },
    }));
    return result.Item;
}
// Create EC2 client using sandbox's IAM role
async function getEC2ClientForSandbox(roleArn) {
    const assumeRoleResult = await stsClient.send(new client_sts_1.AssumeRoleCommand({
        RoleArn: roleArn,
        RoleSessionName: 'LabProvisioning',
        DurationSeconds: 3600,
    }));
    const credentials = assumeRoleResult.Credentials;
    if (!credentials) {
        throw new Error('Failed to assume sandbox role');
    }
    return new client_ec2_1.EC2Client({
        credentials: {
            accessKeyId: credentials.AccessKeyId,
            secretAccessKey: credentials.SecretAccessKey,
            sessionToken: credentials.SessionToken,
        },
    });
}
async function listUserLabs(userId) {
    const result = await docClient.send(new lib_dynamodb_1.ScanCommand({
        TableName: LABS_TABLE,
        FilterExpression: 'userId = :userId',
        ExpressionAttributeValues: { ':userId': userId },
    }));
    return (result.Items || []);
}
async function getLabsBySandbox(sandboxId) {
    const result = await docClient.send(new lib_dynamodb_1.ScanCommand({
        TableName: LABS_TABLE,
        FilterExpression: 'sandboxId = :sandboxId',
        ExpressionAttributeValues: { ':sandboxId': sandboxId },
    }));
    return (result.Items || []);
}
async function getLab(id) {
    const result = await docClient.send(new lib_dynamodb_1.GetCommand({
        TableName: LABS_TABLE,
        Key: { id },
    }));
    return result.Item;
}
async function saveLab(lab) {
    await docClient.send(new lib_dynamodb_1.PutCommand({
        TableName: LABS_TABLE,
        Item: lab,
    }));
    return lab;
}
async function deleteLab(id) {
    await docClient.send(new lib_dynamodb_1.DeleteCommand({
        TableName: LABS_TABLE,
        Key: { id },
    }));
}
// AMI IDs for Amazon Linux 2023 by region
const REGION_AMIS = {
    'ap-south-1': 'ami-0e35ddab05955cf57', // Amazon Linux 2023 in Mumbai
    'us-east-1': 'ami-0c55b159cbfafe1f0',
    'us-west-2': 'ami-0c55b159cbfafe1f0',
};
// Provision EC2 instance in the user's sandbox
async function provisionLabInstance(lab, ec2Client) {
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
    const runParams = {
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
    const result = await ec2Client.send(new client_ec2_1.RunInstancesCommand(runParams));
    return result.Instances?.[0]?.InstanceId || '';
}
async function getInstanceStatus(ec2Client, instanceId) {
    try {
        const result = await ec2Client.send(new client_ec2_1.DescribeInstancesCommand({
            InstanceIds: [instanceId],
        }));
        const instance = result.Reservations?.[0]?.Instances?.[0];
        return {
            state: instance?.State?.Name || 'unknown',
            publicIp: instance?.PublicIpAddress,
            privateIp: instance?.PrivateIpAddress,
        };
    }
    catch {
        return { state: 'unknown' };
    }
}
// Build an SSM client using the sandbox's IAM role if available, otherwise
// the Lambda's own credentials (instance in the hub account).
async function getSSMClientForSandbox(roleArn) {
    if (!roleArn)
        return new client_ssm_1.SSMClient({});
    const assumeRoleResult = await stsClient.send(new client_sts_1.AssumeRoleCommand({
        RoleArn: roleArn,
        RoleSessionName: 'LabGrading',
        DurationSeconds: 900,
    }));
    const credentials = assumeRoleResult.Credentials;
    if (!credentials)
        throw new Error('Failed to assume sandbox role');
    return new client_ssm_1.SSMClient({
        credentials: {
            accessKeyId: credentials.AccessKeyId,
            secretAccessKey: credentials.SecretAccessKey,
            sessionToken: credentials.SessionToken,
        },
    });
}
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
/**
 * Run an admin-defined validation script on the lab instance via SSM Run Command
 * and wait for the result. Exit code 0 == student passed (KodeKode-style check).
 */
async function runGraderOnInstance(ssmClient, instanceId, script, timeoutSeconds) {
    // Wrap the script so we always surface a deterministic exit code.
    const wrapped = ['#!/bin/bash', 'set -o pipefail', script].join('\n');
    let commandId;
    try {
        const send = await ssmClient.send(new client_ssm_1.SendCommandCommand({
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
    }
    catch (err) {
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
            const inv = await ssmClient.send(new client_ssm_1.GetCommandInvocationCommand({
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
        }
        catch (err) {
            // InvocationDoesNotExist can occur briefly right after SendCommand; keep polling.
            if (Date.now() >= deadline) {
                return { passed: false, exitCode: -1, output: '', error: err instanceof Error ? err.message : 'Grader polling failed' };
            }
        }
    }
    return { passed: false, exitCode: -1, output: '', error: 'Grader timed out waiting for result' };
}
async function handler(event) {
    const path = event.path;
    const method = event.httpMethod;
    const pathParams = event.pathParameters;
    const queryParams = event.queryStringParameters || {};
    const authContext = (0, auth_utils_1.getAuthContext)(event);
    try {
        // GET /admin/progress - Completion report across all users (admin only)
        if (method === 'GET' && path === '/admin/progress') {
            const adminCheck = (0, auth_utils_1.requireAdmin)(event);
            if (!adminCheck.authorized) {
                return response(403, { error: adminCheck.error });
            }
            const courseId = queryParams.courseId;
            const scanResult = await docClient.send(new lib_dynamodb_1.ScanCommand({ TableName: PROGRESS_TABLE }));
            let records = (scanResult.Items || []);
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
                const adminCheck = (0, auth_utils_1.requireAdmin)(event);
                if (!adminCheck.authorized) {
                    return response(403, { error: adminCheck.error });
                }
                const result = await docClient.send(new lib_dynamodb_1.ScanCommand({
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
            const lab = {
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
                let ec2Client;
                if (hasRole && sandbox.roleArn) {
                    ec2Client = await getEC2ClientForSandbox(sandbox.roleArn);
                }
                else {
                    // Use Lambda's default credentials (current account)
                    ec2Client = new client_ec2_1.EC2Client({});
                }
                const instanceId = await provisionLabInstance(lab, ec2Client);
                lab.instanceId = instanceId;
                lab.instanceState = 'pending';
                await saveLab(lab);
            }
            catch (err) {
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
                        : new client_ec2_1.EC2Client({});
                    const status = await getInstanceStatus(ec2Client, lab.instanceId);
                    lab.instanceState = status.state;
                    lab.publicIp = status.publicIp;
                    lab.privateIp = status.privateIp;
                    // Generate SSM session URL for browser terminal
                    if (status.state === 'running') {
                        const region = process.env.AWS_REGION || 'us-east-1';
                        lab.ssmSessionUrl = `https://${region}.console.aws.amazon.com/systems-manager/session-manager/${lab.instanceId}?region=${region}`;
                    }
                    await saveLab(lab);
                }
                catch (err) {
                    console.log('Status update error:', err);
                    // Ignore status update errors
                }
            }
            return response(200, { lab });
        }
        // POST /labs/{id}/start - Start lab instance (owner only)
        if (method === 'POST' && pathParams?.id && path.endsWith('/start')) {
            const lab = await getLab(pathParams.id);
            if (!lab)
                return response(404, { error: 'Lab not found' });
            // Verify ownership - user can only start their own labs
            const currentUser = authContext.email || authContext.userId;
            if (lab.userId !== currentUser && lab.userEmail !== currentUser) {
                return response(403, { error: 'You can only start your own labs' });
            }
            if (!lab.instanceId)
                return response(400, { error: 'Lab has no instance' });
            const sandbox = await getSandbox(lab.sandboxId);
            // Use sandbox role if available, otherwise use Lambda's default credentials
            const ec2Client = sandbox?.roleArn
                ? await getEC2ClientForSandbox(sandbox.roleArn)
                : new client_ec2_1.EC2Client({});
            await ec2Client.send(new client_ec2_1.StartInstancesCommand({ InstanceIds: [lab.instanceId] }));
            lab.instanceState = 'pending';
            await saveLab(lab);
            return response(200, { message: 'Lab starting', lab });
        }
        // POST /labs/{id}/stop - Stop lab instance (owner only)
        if (method === 'POST' && pathParams?.id && path.endsWith('/stop')) {
            const lab = await getLab(pathParams.id);
            if (!lab)
                return response(404, { error: 'Lab not found' });
            // Verify ownership - user can only stop their own labs
            const currentUser = authContext.email || authContext.userId;
            if (lab.userId !== currentUser && lab.userEmail !== currentUser) {
                return response(403, { error: 'You can only stop your own labs' });
            }
            if (!lab.instanceId)
                return response(400, { error: 'Lab has no instance' });
            const sandbox = await getSandbox(lab.sandboxId);
            // Use sandbox role if available, otherwise use Lambda's default credentials
            const ec2Client = sandbox?.roleArn
                ? await getEC2ClientForSandbox(sandbox.roleArn)
                : new client_ec2_1.EC2Client({});
            await ec2Client.send(new client_ec2_1.StopInstancesCommand({ InstanceIds: [lab.instanceId] }));
            lab.instanceState = 'stopping';
            await saveLab(lab);
            return response(200, { message: 'Lab stopping', lab });
        }
        // POST /labs/{id}/whitelist - Whitelist IP for SSH access (owner only)
        if (method === 'POST' && pathParams?.id && path.endsWith('/whitelist')) {
            const lab = await getLab(pathParams.id);
            if (!lab)
                return response(404, { error: 'Lab not found' });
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
                    const describeResult = await ec2Client.send(new client_ec2_1.DescribeInstancesCommand({
                        InstanceIds: [lab.instanceId],
                    }));
                    const securityGroups = describeResult.Reservations?.[0]?.Instances?.[0]?.SecurityGroups;
                    if (securityGroups && securityGroups.length > 0) {
                        const { AuthorizeSecurityGroupIngressCommand } = await Promise.resolve().then(() => __importStar(require('@aws-sdk/client-ec2')));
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
                }
                catch (err) {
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
            if (!lab)
                return response(404, { error: 'Lab not found' });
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
            if (!lab)
                return response(404, { error: 'Lab not found' });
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
            const existing = (await docClient.send(new lib_dynamodb_1.GetCommand({
                TableName: PROGRESS_TABLE,
                Key: { userId: owner, progressKey: key },
            }))).Item;
            const record = {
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
            if (!lab)
                return response(404, { error: 'Lab not found' });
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
                        : new client_ec2_1.EC2Client({});
                    await ec2Client.send(new client_ec2_1.TerminateInstancesCommand({ InstanceIds: [lab.instanceId] }));
                }
                catch {
                    // Continue even if termination fails
                }
            }
            await deleteLab(lab.id);
            return response(200, { message: 'Lab terminated' });
        }
        return response(404, { error: 'Not found' });
    }
    catch (error) {
        console.error('Lab handler error:', error);
        return response(500, { error: error instanceof Error ? error.message : 'Internal server error' });
    }
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibGFiLWhhbmRsZXIuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi9zcmMvaGFuZGxlcnMvbGFiLWhhbmRsZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7Ozs7Ozs7OztHQVdHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQXNhSCwwQkF3YkM7QUEzMUJELDhEQUEwRDtBQUMxRCx3REFBaUk7QUFDakksb0RBQW1FO0FBQ25FLG9EQUF1SztBQUN2SyxvREFBaUc7QUFDakcsNkNBQTREO0FBRTVELE1BQU0sWUFBWSxHQUFHLElBQUksZ0NBQWMsQ0FBQyxFQUFFLENBQUMsQ0FBQztBQUM1QyxNQUFNLFNBQVMsR0FBRyxxQ0FBc0IsQ0FBQyxJQUFJLENBQUMsWUFBWSxFQUFFO0lBQzFELGVBQWUsRUFBRTtRQUNmLHFCQUFxQixFQUFFLElBQUk7S0FDNUI7Q0FDRixDQUFDLENBQUM7QUFDSCxNQUFNLFNBQVMsR0FBRyxJQUFJLHNCQUFTLENBQUMsRUFBRSxDQUFDLENBQUM7QUFFcEMsTUFBTSxVQUFVLEdBQUcsT0FBTyxDQUFDLEdBQUcsQ0FBQyxlQUFlLElBQUksYUFBYSxDQUFDO0FBQ2hFLE1BQU0sYUFBYSxHQUFHLE9BQU8sQ0FBQyxHQUFHLENBQUMsa0JBQWtCLElBQUksY0FBYyxDQUFDO0FBQ3ZFLE1BQU0sY0FBYyxHQUFHLE9BQU8sQ0FBQyxHQUFHLENBQUMsdUJBQXVCLElBQUksYUFBYSxDQUFDO0FBQzVFLE1BQU0sYUFBYSxHQUFHLE9BQU8sQ0FBQyxHQUFHLENBQUMsa0JBQWtCLElBQUksZ0JBQWdCLENBQUM7QUFDekUsTUFBTSx3QkFBd0IsR0FBRyxPQUFPLENBQUMsR0FBRyxDQUFDLHdCQUF3QixJQUFJLEVBQUUsQ0FBQztBQUU1RSxTQUFTLFFBQVEsQ0FBQyxVQUFrQixFQUFFLElBQWE7SUFDakQsT0FBTztRQUNMLFVBQVU7UUFDVixPQUFPLEVBQUU7WUFDUCxjQUFjLEVBQUUsa0JBQWtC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QkFDdkUsNEVBQTRFO29CQUM1RSxNQUFNLFNBQVMsR0FBRyxPQUFPLEVBQUUsT0FBTzt3QkFDaEMsQ0FBQyxDQUFDLE1BQU0sc0JBQXNCLENBQUMsT0FBTyxDQUFDLE9BQU8sQ0FBQzt3QkFDL0MsQ0FBQyxDQUFDLElBQUksc0JBQVMsQ0FBQyxFQUFFLENBQUMsQ0FBQztvQkFDdEIsTUFBTSxTQUFTLENBQUMsSUFBSSxDQUFDLElBQUksc0NBQXlCLENBQUMsRUFBRSxXQUFXLEVBQUUsQ0FBQyxHQUFHLENBQUMsVUFBVSxDQUFDLEVBQUUsQ0FBQyxDQUFDLENBQUM7Z0JBQ3pGLENBQUM7Z0JBQUMsTUFBTSxDQUFDO29CQUNQLHFDQUFxQztnQkFDdkMsQ0FBQztZQUNILENBQUM7WUFFRCxNQUFNLFNBQVMsQ0FBQyxHQUFHLENBQUMsRUFBRSxDQUFDLENBQUM7WUFDeEIsT0FBTyxRQUFRLENBQUMsR0FBRyxFQUFFLEVBQUUsT0FBTyxFQUFFLGdCQUFnQixFQUFFLENBQUMsQ0FBQztRQUN0RCxDQUFDO1FBRUQsT0FBTyxRQUFRLENBQUMsR0FBRyxFQUFFLEVBQUUsS0FBSyxFQUFFLFdBQVcsRUFBRSxDQUFDLENBQUM7SUFFL0MsQ0FBQztJQUFDLE9BQU8sS0FBSyxFQUFFLENBQUM7UUFDZixPQUFPLENBQUMsS0FBSyxDQUFDLG9CQUFvQixFQUFFLEtBQUssQ0FBQyxDQUFDO1FBQzNDLE9BQU8sUUFBUSxDQUFDLEdBQUcsRUFBRSxFQUFFLEtBQUssRUFBRSxLQUFLLFlBQVksS0FBSyxDQUFDLENBQUMsQ0FBQyxLQUFLLENBQUMsT0FBTyxDQUFDLENBQUMsQ0FBQyx1QkFBdUIsRUFBRSxDQUFDLENBQUM7SUFDcEcsQ0FBQztBQUNILENBQUMiLCJzb3VyY2VzQ29udGVudCI6WyIvKipcbiAqIExhbWJkYSBoYW5kbGVyIGZvciBMYWIgRW52aXJvbm1lbnQgbWFuYWdlbWVudFxuICogTGFicyBhcmUgY3JlYXRlZCB3aXRoaW4gdGhlIHVzZXIncyBhc3NpZ25lZCBzYW5kYm94IGVudmlyb25tZW50XG4gKiBcbiAqIEVuZHBvaW50czpcbiAqIC0gR0VUIC9sYWJzIC0gTGlzdCB1c2VyJ3MgbGFic1xuICogLSBQT1NUIC9sYWJzIC0gQ3JlYXRlIGxhYiBpbiB1c2VyJ3Mgc2FuZGJveFxuICogLSBHRVQgL2xhYnMve2lkfSAtIEdldCBsYWIgZGV0YWlscyB3aXRoIGFjY2VzcyBpbmZvXG4gKiAtIERFTEVURSAvbGFicy97aWR9IC0gVGVybWluYXRlIGxhYlxuICogLSBQT1NUIC9sYWJzL3tpZH0vc3RhcnQgLSBTdGFydCBsYWIgaW5zdGFuY2VcbiAqIC0gUE9TVCAvbGFicy97aWR9L3N0b3AgLSBTdG9wIGxhYiBpbnN0YW5jZVxuICovXG5cbmltcG9ydCB7IEFQSUdhdGV3YXlQcm94eUV2ZW50LCBBUElHYXRld2F5UHJveHlSZXN1bHQgfSBmcm9tICdhd3MtbGFtYmRhJztcbmltcG9ydCB7IER5bmFtb0RCQ2xpZW50IH0gZnJvbSAnQGF3cy1zZGsvY2xpZW50LWR5bmFtb2RiJztcbmltcG9ydCB7IER5bmFtb0RCRG9jdW1lbnRDbGllbnQsIEdldENvbW1hbmQsIFB1dENvbW1hbmQsIERlbGV0ZUNvbW1hbmQsIFNjYW5Db21tYW5kLCBRdWVyeUNvbW1hbmQgfSBmcm9tICdAYXdzLXNkay9saWItZHluYW1vZGInO1xuaW1wb3J0IHsgU1RTQ2xpZW50LCBBc3N1bWVSb2xlQ29tbWFuZCB9IGZyb20gJ0Bhd3Mtc2RrL2NsaWVudC1zdHMnO1xuaW1wb3J0IHsgRUMyQ2xpZW50LCBSdW5JbnN0YW5jZXNDb21tYW5kLCBUZXJtaW5hdGVJbnN0YW5jZXNDb21tYW5kLCBTdGFydEluc3RhbmNlc0NvbW1hbmQsIFN0b3BJbnN0YW5jZXNDb21tYW5kLCBEZXNjcmliZUluc3RhbmNlc0NvbW1hbmQgfSBmcm9tICdAYXdzLXNkay9jbGllbnQtZWMyJztcbmltcG9ydCB7IFNTTUNsaWVudCwgU2VuZENvbW1hbmRDb21tYW5kLCBHZXRDb21tYW5kSW52b2NhdGlvbkNvbW1hbmQgfSBmcm9tICdAYXdzLXNkay9jbGllbnQtc3NtJztcbmltcG9ydCB7IGdldEF1dGhDb250ZXh0LCByZXF1aXJlQWRtaW4gfSBmcm9tICcuL2F1dGgtdXRpbHMnO1xuXG5jb25zdCBkeW5hbW9DbGllbnQgPSBuZXcgRHluYW1vREJDbGllbnQoe30pO1xuY29uc3QgZG9jQ2xpZW50ID0gRHluYW1vREJEb2N1bWVudENsaWVudC5mcm9tKGR5bmFtb0NsaWVudCwge1xuICBtYXJzaGFsbE9wdGlvbnM6IHtcbiAgICByZW1vdmVVbmRlZmluZWRWYWx1ZXM6IHRydWUsXG4gIH0sXG59KTtcbmNvbnN0IHN0c0NsaWVudCA9IG5ldyBTVFNDbGllbnQoe30pO1xuXG5jb25zdCBMQUJTX1RBQkxFID0gcHJvY2Vzcy5lbnYuTEFCU19UQUJMRV9OQU1FIHx8ICdTYW5kYm94TGFicyc7XG5jb25zdCBTQU5EQk9YX1RBQkxFID0gcHJvY2Vzcy5lbnYuU0FOREJPWF9UQUJMRV9OQU1FIHx8ICdTYW5kYm94U3RhdGUnO1xuY29uc3QgUFJPR1JFU1NfVEFCTEUgPSBwcm9jZXNzLmVudi5MQUJfUFJPR1JFU1NfVEFCTEVfTkFNRSB8fCAnTGFiUHJvZ3Jlc3MnO1xuY29uc3QgQ09VUlNFU19UQUJMRSA9IHByb2Nlc3MuZW52LkNPVVJTRVNfVEFCTEVfTkFNRSB8fCAnU2FuZGJveENvdXJzZXMnO1xuY29uc3QgTEFCX0lOU1RBTkNFX1BST0ZJTEVfQVJOID0gcHJvY2Vzcy5lbnYuTEFCX0lOU1RBTkNFX1BST0ZJTEVfQVJOIHx8ICcnO1xuXG5mdW5jdGlvbiByZXNwb25zZShzdGF0dXNDb2RlOiBudW1iZXIsIGJvZHk6IHVua25vd24pOiBBUElHYXRld2F5UHJveHlSZXN1bHQge1xuICByZXR1cm4ge1xuICAgIHN0YXR1c0NvZGUsXG4gICAgaGVhZGVyczoge1xuICAgICAgJ0NvbnRlbnQtVHlwZSc6ICdhcHBsaWNhdGlvbi9qc29uJyxcbiAgICAgICdBY2Nlc3MtQ29udHJvbC1BbGxvdy1PcmlnaW4nOiAnKicsXG4gICAgfSxcbiAgICBib2R5OiBKU09OLnN0cmluZ2lmeShib2R5KSxcbiAgfTtcbn1cblxuaW50ZXJmYWNlIExhYiB7XG4gIGlkOiBzdHJpbmc7XG4gIHNhbmRib3hJZDogc3RyaW5nO1xuICBjb3Vyc2VJZDogc3RyaW5nO1xuICBjb3Vyc2VOYW1lOiBzdHJpbmc7XG4gIG1vZHVsZUlkPzogc3RyaW5nO1xuICB1c2VySWQ6IHN0cmluZztcbiAgdXNlckVtYWlsOiBzdHJpbmc7XG4gIGluc3RhbmNlSWQ/OiBzdHJpbmc7XG4gIGluc3RhbmNlU3RhdGU6ICdwZW5kaW5nJyB8ICdydW5uaW5nJyB8ICdzdG9wcGluZycgfCAnc3RvcHBlZCcgfCAndGVybWluYXRlZCcgfCAncHJvdmlzaW9uaW5nJyB8ICdmYWlsZWQnO1xuICBwdWJsaWNJcD86IHN0cmluZztcbiAgcHJpdmF0ZUlwPzogc3RyaW5nO1xuICBzc21TZXNzaW9uVXJsPzogc3RyaW5nO1xuICBjcmVhdGVkQXQ6IHN0cmluZztcbiAgZXhwaXJlc0F0OiBzdHJpbmc7XG4gIGxhc3RBY2Nlc3NlZEF0Pzogc3RyaW5nO1xuICBsYWJDb25maWc6IExhYkNvbmZpZztcbiAgZXJyb3JNZXNzYWdlPzogc3RyaW5nO1xufVxuXG5pbnRlcmZhY2UgTGFiQ29uZmlnIHtcbiAgaW5zdGFuY2VUeXBlOiBzdHJpbmc7XG4gIGFtaUlkOiBzdHJpbmc7XG4gIHNldHVwU2NyaXB0Pzogc3RyaW5nO1xuICB0b29sczogc3RyaW5nW107XG59XG5cbmludGVyZmFjZSBTYW5kYm94IHtcbiAgc2FuZGJveElkOiBzdHJpbmc7XG4gIG93bmVySWQ6IHN0cmluZztcbiAgb3duZXJFbWFpbDogc3RyaW5nO1xuICByb2xlQXJuPzogc3RyaW5nO1xuICBzdGF0dXM6IHN0cmluZztcbn1cblxuLyoqXG4gKiBBZG1pbi1kZWZpbmVkIGdyYWRlciBhdHRhY2hlZCB0byBhbiBleGVyY2lzZS4gdHlwZSAnc2NyaXB0JyBydW5zIGEgYmFzaFxuICogc2NyaXB0IG9uIHRoZSBsYWIgaW5zdGFuY2UgdmlhIFNTTTsgZXhpdCBjb2RlIDAgbWVhbnMgdGhlIHN0dWRlbnQgcGFzc2VkLlxuICovXG5pbnRlcmZhY2UgRXhlcmNpc2VWYWxpZGF0aW9uIHtcbiAgdHlwZTogJ3NjcmlwdCc7XG4gIHNjcmlwdDogc3RyaW5nO1xuICBwb2ludHM/OiBudW1iZXI7XG4gIHRpbWVvdXRTZWNvbmRzPzogbnVtYmVyO1xufVxuXG5pbnRlcmZhY2UgRXhlcmNpc2Uge1xuICBpZDogc3RyaW5nO1xuICB0aXRsZTogc3RyaW5nO1xuICBkZXNjcmlwdGlvbj86IHN0cmluZztcbiAgdHlwZTogc3RyaW5nO1xuICBjb250ZW50Pzogc3RyaW5nO1xuICBzb2x1dGlvbj86IHN0cmluZztcbiAgdmFsaWRhdGlvbj86IEV4ZXJjaXNlVmFsaWRhdGlvbjtcbn1cblxuaW50ZXJmYWNlIENvdXJzZU1vZHVsZSB7XG4gIGlkOiBzdHJpbmc7XG4gIHRpdGxlOiBzdHJpbmc7XG4gIG9yZGVyPzogbnVtYmVyO1xuICBleGVyY2lzZXM/OiBFeGVyY2lzZVtdO1xufVxuXG5pbnRlcmZhY2UgQ291cnNlIHtcbiAgaWQ6IHN0cmluZztcbiAgdGl0bGU6IHN0cmluZztcbiAgbW9kdWxlcz86IENvdXJzZU1vZHVsZVtdO1xufVxuXG4vKipcbiAqIFBlci11c2VyLCBwZXItZXhlcmNpc2UgY29tcGxldGlvbiByZWNvcmQgKHRoZSBjcm9zcy12YWxpZGF0aW9uIHJlc3VsdCkuXG4gKi9cbmludGVyZmFjZSBMYWJQcm9ncmVzcyB7XG4gIHVzZXJJZDogc3RyaW5nOyAgICAgICAgICAgIC8vIHBhcnRpdGlvbiBrZXkgKGVtYWlsKVxuICBwcm9ncmVzc0tleTogc3RyaW5nOyAgICAgICAvLyBzb3J0IGtleTogYCR7Y291cnNlSWR9IyR7ZXhlcmNpc2VJZH1gXG4gIGNvdXJzZUlkOiBzdHJpbmc7XG4gIGNvdXJzZU5hbWU6IHN0cmluZztcbiAgbW9kdWxlSWQ/OiBzdHJpbmc7XG4gIGV4ZXJjaXNlSWQ6IHN0cmluZztcbiAgZXhlcmNpc2VUaXRsZTogc3RyaW5nO1xuICBsYWJJZDogc3RyaW5nO1xuICBzdGF0dXM6ICdwYXNzZWQnIHwgJ2ZhaWxlZCc7XG4gIHNjb3JlOiBudW1iZXI7XG4gIG1heFNjb3JlOiBudW1iZXI7XG4gIGF0dGVtcHRzOiBudW1iZXI7XG4gIG91dHB1dDogc3RyaW5nOyAgICAgICAgICAgIC8vIHRydW5jYXRlZCBncmFkZXIgb3V0cHV0IGZvciBhdWRpdFxuICB1c2VyRW1haWw6IHN0cmluZztcbiAgdmVyaWZpZWRBdDogc3RyaW5nO1xufVxuXG5mdW5jdGlvbiBnZW5lcmF0ZUlkKCk6IHN0cmluZyB7XG4gIHJldHVybiBgbGFiLSR7RGF0ZS5ub3coKX0tJHtNYXRoLnJhbmRvbSgpLnRvU3RyaW5nKDM2KS5zdWJzdHIoMiwgOSl9YDtcbn1cblxuZnVuY3Rpb24gcHJvZ3Jlc3NLZXlGb3IoY291cnNlSWQ6IHN0cmluZywgZXhlcmNpc2VJZDogc3RyaW5nKTogc3RyaW5nIHtcbiAgcmV0dXJuIGAke2NvdXJzZUlkfSMke2V4ZXJjaXNlSWR9YDtcbn1cblxuYXN5bmMgZnVuY3Rpb24gZ2V0Q291cnNlKGNvdXJzZUlkOiBzdHJpbmcpOiBQcm9taXNlPENvdXJzZSB8IG51bGw+IHtcbiAgY29uc3QgcmVzdWx0ID0gYXdhaXQgZG9jQ2xpZW50LnNlbmQobmV3IEdldENvbW1hbmQoe1xuICAgIFRhYmxlTmFtZTogQ09VUlNFU19UQUJMRSxcbiAgICBLZXk6IHsgaWQ6IGNvdXJzZUlkIH0sXG4gIH0pKTtcbiAgcmV0dXJuIChyZXN1bHQuSXRlbSBhcyBDb3Vyc2UpIHx8IG51bGw7XG59XG5cbi8qKiBMb2NhdGUgYW4gZXhlcmNpc2UgKGFuZCBpdHMgbW9kdWxlKSB3aXRoaW4gYSBjb3Vyc2UuICovXG5mdW5jdGlvbiBmaW5kRXhlcmNpc2UoY291cnNlOiBDb3Vyc2UsIGV4ZXJjaXNlSWQ6IHN0cmluZyk6IHsgbW9kdWxlOiBDb3Vyc2VNb2R1bGU7IGV4ZXJjaXNlOiBFeGVyY2lzZSB9IHwgbnVsbCB7XG4gIGZvciAoY29uc3QgbW9kdWxlIG9mIGNvdXJzZS5tb2R1bGVzIHx8IFtdKSB7XG4gICAgY29uc3QgZXhlcmNpc2UgPSAobW9kdWxlLmV4ZXJjaXNlcyB8fCBbXSkuZmluZChlID0+IGUuaWQgPT09IGV4ZXJjaXNlSWQpO1xuICAgIGlmIChleGVyY2lzZSkgcmV0dXJuIHsgbW9kdWxlLCBleGVyY2lzZSB9O1xuICB9XG4gIHJldHVybiBudWxsO1xufVxuXG5hc3luYyBmdW5jdGlvbiBnZXRVc2VyUHJvZ3Jlc3ModXNlcklkOiBzdHJpbmcsIGNvdXJzZUlkPzogc3RyaW5nKTogUHJvbWlzZTxMYWJQcm9ncmVzc1tdPiB7XG4gIGNvbnN0IHJlc3VsdCA9IGF3YWl0IGRvY0NsaWVudC5zZW5kKG5ldyBRdWVyeUNvbW1hbmQoe1xuICAgIFRhYmxlTmFtZTogUFJPR1JFU1NfVEFCTEUsXG4gICAgS2V5Q29uZGl0aW9uRXhwcmVzc2lvbjogY291cnNlSWRcbiAgICAgID8gJ3VzZXJJZCA9IDp1IEFORCBiZWdpbnNfd2l0aChwcm9ncmVzc0tleSwgOmMpJ1xuICAgICAgOiAndXNlcklkID0gOnUnLFxuICAgIEV4cHJlc3Npb25BdHRyaWJ1dGVWYWx1ZXM6IGNvdXJzZUlkXG4gICAgICA/IHsgJzp1JzogdXNlcklkLCAnOmMnOiBgJHtjb3Vyc2VJZH0jYCB9XG4gICAgICA6IHsgJzp1JzogdXNlcklkIH0sXG4gIH0pKTtcbiAgcmV0dXJuIChyZXN1bHQuSXRlbXMgfHwgW10pIGFzIExhYlByb2dyZXNzW107XG59XG5cbmFzeW5jIGZ1bmN0aW9uIHNhdmVQcm9ncmVzcyhyZWNvcmQ6IExhYlByb2dyZXNzKTogUHJvbWlzZTx2b2lkPiB7XG4gIGF3YWl0IGRvY0NsaWVudC5zZW5kKG5ldyBQdXRDb21tYW5kKHtcbiAgICBUYWJsZU5hbWU6IFBST0dSRVNTX1RBQkxFLFxuICAgIEl0ZW06IHJlY29yZCxcbiAgfSkpO1xufVxuXG4vLyBHZXQgc2FuZGJveCBkZXRhaWxzIHRvIHVzZSBpdHMgcm9sZVxuYXN5bmMgZnVuY3Rpb24gZ2V0U2FuZGJveChzYW5kYm94SWQ6IHN0cmluZyk6IFByb21pc2U8U2FuZGJveCB8IG51bGw+IHtcbiAgY29uc3QgcmVzdWx0ID0gYXdhaXQgZG9jQ2xpZW50LnNlbmQobmV3IEdldENvbW1hbmQoe1xuICAgIFRhYmxlTmFtZTogU0FOREJPWF9UQUJMRSxcbiAgICBLZXk6IHsgc2FuZGJveElkIH0sXG4gIH0pKTtcbiAgcmV0dXJuIHJlc3VsdC5JdGVtIGFzIFNhbmRib3ggfCBudWxsO1xufVxuXG4vLyBDcmVhdGUgRUMyIGNsaWVudCB1c2luZyBzYW5kYm94J3MgSUFNIHJvbGVcbmFzeW5jIGZ1bmN0aW9uIGdldEVDMkNsaWVudEZvclNhbmRib3gocm9sZUFybjogc3RyaW5nKTogUHJvbWlzZTxFQzJDbGllbnQ+IHtcbiAgY29uc3QgYXNzdW1lUm9sZVJlc3VsdCA9IGF3YWl0IHN0c0NsaWVudC5zZW5kKG5ldyBBc3N1bWVSb2xlQ29tbWFuZCh7XG4gICAgUm9sZUFybjogcm9sZUFybixcbiAgICBSb2xlU2Vzc2lvbk5hbWU6ICdMYWJQcm92aXNpb25pbmcnLFxuICAgIER1cmF0aW9uU2Vjb25kczogMzYwMCxcbiAgfSkpO1xuXG4gIGNvbnN0IGNyZWRlbnRpYWxzID0gYXNzdW1lUm9sZVJlc3VsdC5DcmVkZW50aWFscztcbiAgaWYgKCFjcmVkZW50aWFscykge1xuICAgIHRocm93IG5ldyBFcnJvcignRmFpbGVkIHRvIGFzc3VtZSBzYW5kYm94IHJvbGUnKTtcbiAgfVxuXG4gIHJldHVybiBuZXcgRUMyQ2xpZW50KHtcbiAgICBjcmVkZW50aWFsczoge1xuICAgICAgYWNjZXNzS2V5SWQ6IGNyZWRlbnRpYWxzLkFjY2Vzc0tleUlkISxcbiAgICAgIHNlY3JldEFjY2Vzc0tleTogY3JlZGVudGlhbHMuU2VjcmV0QWNjZXNzS2V5ISxcbiAgICAgIHNlc3Npb25Ub2tlbjogY3JlZGVudGlhbHMuU2Vzc2lvblRva2VuLFxuICAgIH0sXG4gIH0pO1xufVxuXG5hc3luYyBmdW5jdGlvbiBsaXN0VXNlckxhYnModXNlcklkOiBzdHJpbmcpOiBQcm9taXNlPExhYltdPiB7XG4gIGNvbnN0IHJlc3VsdCA9IGF3YWl0IGRvY0NsaWVudC5zZW5kKG5ldyBTY2FuQ29tbWFuZCh7XG4gICAgVGFibGVOYW1lOiBMQUJTX1RBQkxFLFxuICAgIEZpbHRlckV4cHJlc3Npb246ICd1c2VySWQgPSA6dXNlcklkJyxcbiAgICBFeHByZXNzaW9uQXR0cmlidXRlVmFsdWVzOiB7ICc6dXNlcklkJzogdXNlcklkIH0sXG4gIH0pKTtcbiAgcmV0dXJuIChyZXN1bHQuSXRlbXMgfHwgW10pIGFzIExhYltdO1xufVxuXG5hc3luYyBmdW5jdGlvbiBnZXRMYWJzQnlTYW5kYm94KHNhbmRib3hJZDogc3RyaW5nKTogUHJvbWlzZTxMYWJbXT4ge1xuICBjb25zdCByZXN1bHQgPSBhd2FpdCBkb2NDbGllbnQuc2VuZChuZXcgU2NhbkNvbW1hbmQoe1xuICAgIFRhYmxlTmFtZTogTEFCU19UQUJMRSxcbiAgICBGaWx0ZXJFeHByZXNzaW9uOiAnc2FuZGJveElkID0gOnNhbmRib3hJZCcsXG4gICAgRXhwcmVzc2lvbkF0dHJpYnV0ZVZhbHVlczogeyAnOnNhbmRib3hJZCc6IHNhbmRib3hJZCB9LFxuICB9KSk7XG4gIHJldHVybiAocmVzdWx0Lkl0ZW1zIHx8IFtdKSBhcyBMYWJbXTtcbn1cblxuYXN5bmMgZnVuY3Rpb24gZ2V0TGFiKGlkOiBzdHJpbmcpOiBQcm9taXNlPExhYiB8IG51bGw+IHtcbiAgY29uc3QgcmVzdWx0ID0gYXdhaXQgZG9jQ2xpZW50LnNlbmQobmV3IEdldENvbW1hbmQoe1xuICAgIFRhYmxlTmFtZTogTEFCU19UQUJMRSxcbiAgICBLZXk6IHsgaWQgfSxcbiAgfSkpO1xuICByZXR1cm4gcmVzdWx0Lkl0ZW0gYXMgTGFiIHwgbnVsbDtcbn1cblxuYXN5bmMgZnVuY3Rpb24gc2F2ZUxhYihsYWI6IExhYik6IFByb21pc2U8TGFiPiB7XG4gIGF3YWl0IGRvY0NsaWVudC5zZW5kKG5ldyBQdXRDb21tYW5kKHtcbiAgICBUYWJsZU5hbWU6IExBQlNfVEFCTEUsXG4gICAgSXRlbTogbGFiLFxuICB9KSk7XG4gIHJldHVybiBsYWI7XG59XG5cbmFzeW5jIGZ1bmN0aW9uIGRlbGV0ZUxhYihpZDogc3RyaW5nKTogUHJvbWlzZTx2b2lkPiB7XG4gIGF3YWl0IGRvY0NsaWVudC5zZW5kKG5ldyBEZWxldGVDb21tYW5kKHtcbiAgICBUYWJsZU5hbWU6IExBQlNfVEFCTEUsXG4gICAgS2V5OiB7IGlkIH0sXG4gIH0pKTtcbn1cblxuXG4vLyBBTUkgSURzIGZvciBBbWF6b24gTGludXggMjAyMyBieSByZWdpb25cbmNvbnN0IFJFR0lPTl9BTUlTOiBSZWNvcmQ8c3RyaW5nLCBzdHJpbmc+ID0ge1xuICAnYXAtc291dGgtMSc6ICdhbWktMGUzNWRkYWIwNTk1NWNmNTcnLCAvLyBBbWF6b24gTGludXggMjAyMyBpbiBNdW1iYWlcbiAgJ3VzLWVhc3QtMSc6ICdhbWktMGM1NWIxNTljYmZhZmUxZjAnLFxuICAndXMtd2VzdC0yJzogJ2FtaS0wYzU1YjE1OWNiZmFmZTFmMCcsXG59O1xuXG4vLyBQcm92aXNpb24gRUMyIGluc3RhbmNlIGluIHRoZSB1c2VyJ3Mgc2FuZGJveFxuYXN5bmMgZnVuY3Rpb24gcHJvdmlzaW9uTGFiSW5zdGFuY2UobGFiOiBMYWIsIGVjMkNsaWVudDogRUMyQ2xpZW50KTogUHJvbWlzZTxzdHJpbmc+IHtcbiAgY29uc3QgcmVnaW9uID0gcHJvY2Vzcy5lbnYuQVdTX1JFR0lPTiB8fCAnYXAtc291dGgtMSc7XG4gIC8vIFVzZSByZWdpb24tc3BlY2lmaWMgQU1JLCBpZ25vcmUgb2xkIGRlZmF1bHQgQU1JXG4gIGNvbnN0IG9sZERlZmF1bHRBbWkgPSAnYW1pLTBjNTViMTU5Y2JmYWZlMWYwJztcbiAgY29uc3QgY29uZmlnQW1pID0gbGFiLmxhYkNvbmZpZy5hbWlJZDtcbiAgY29uc3QgYW1pSWQgPSAoY29uZmlnQW1pICYmIGNvbmZpZ0FtaSAhPT0gb2xkRGVmYXVsdEFtaSkgPyBjb25maWdBbWkgOiAoUkVHSU9OX0FNSVNbcmVnaW9uXSB8fCBSRUdJT05fQU1JU1snYXAtc291dGgtMSddKTtcbiAgXG4gIGNvbnN0IHVzZXJEYXRhU2NyaXB0ID0gYCMhL2Jpbi9iYXNoXG5zZXQgLWVcbnl1bSB1cGRhdGUgLXlcbiMgSW5zdGFsbCBjb21tb24gZGV2ZWxvcG1lbnQgdG9vbHNcbnl1bSBpbnN0YWxsIC15IHB5dGhvbjMgcHl0aG9uMy1waXAgZ2l0IGRvY2tlclxuc3lzdGVtY3RsIHN0YXJ0IGRvY2tlclxuc3lzdGVtY3RsIGVuYWJsZSBkb2NrZXJcbiMgSW5zdGFsbCBTU00gYWdlbnQgZm9yIGJyb3dzZXItYmFzZWQgdGVybWluYWwgYWNjZXNzIChhbHJlYWR5IGluc3RhbGxlZCBvbiBBTDIwMjMpXG5zeXN0ZW1jdGwgZW5hYmxlIGFtYXpvbi1zc20tYWdlbnRcbnN5c3RlbWN0bCBzdGFydCBhbWF6b24tc3NtLWFnZW50XG4jIEluc3RhbGwgbGFuZ3VhZ2Utc3BlY2lmaWMgdG9vbHMgYmFzZWQgb24gY291cnNlXG4ke2xhYi5sYWJDb25maWcudG9vbHMuaW5jbHVkZXMoJ3B5dGhvbicpID8gJ3BpcDMgaW5zdGFsbCBqdXB5dGVyIHBhbmRhcyBudW1weSBtYXRwbG90bGliJyA6ICcnfVxuJHtsYWIubGFiQ29uZmlnLnRvb2xzLmluY2x1ZGVzKCdqYXZhJykgPyAneXVtIGluc3RhbGwgLXkgamF2YS0xMS1hbWF6b24tY29ycmV0dG8gamF2YS0xMS1hbWF6b24tY29ycmV0dG8tZGV2ZWwnIDogJyd9XG4ke2xhYi5sYWJDb25maWcudG9vbHMuaW5jbHVkZXMoJ25vZGVqcycpID8gJ3l1bSBpbnN0YWxsIC15IG5vZGVqcyBucG0gJiYgbnBtIGluc3RhbGwgLWcgdHlwZXNjcmlwdCB0cy1ub2RlJyA6ICcnfVxuIyBDdXN0b20gc2V0dXAgc2NyaXB0IGZyb20gY291cnNlXG4ke2xhYi5sYWJDb25maWcuc2V0dXBTY3JpcHQgfHwgJyd9XG5lY2hvIFwiTGFiICR7bGFiLmlkfSByZWFkeVwiID4gL3RtcC9sYWItcmVhZHlcbmA7XG5cbiAgY29uc3QgcnVuUGFyYW1zOiBhbnkgPSB7XG4gICAgSW1hZ2VJZDogYW1pSWQsXG4gICAgSW5zdGFuY2VUeXBlOiBsYWIubGFiQ29uZmlnLmluc3RhbmNlVHlwZSB8fCAndDMubWljcm8nLFxuICAgIE1pbkNvdW50OiAxLFxuICAgIE1heENvdW50OiAxLFxuICAgIFVzZXJEYXRhOiBCdWZmZXIuZnJvbSh1c2VyRGF0YVNjcmlwdCkudG9TdHJpbmcoJ2Jhc2U2NCcpLFxuICAgIC8vIEF0dGFjaCB0aGUgU1NNLW1hbmFnZWQgaW5zdGFuY2UgcHJvZmlsZSBzbyB0aGUgZ3JhZGVyIChTU00gUnVuIENvbW1hbmQpXG4gICAgLy8gY2FuIHJ1biB2YWxpZGF0aW9uIHNjcmlwdHMgb24gdGhpcyBpbnN0YW5jZSB0byBjb25maXJtIGxhYiBjb21wbGV0aW9uLlxuICAgIC4uLihMQUJfSU5TVEFOQ0VfUFJPRklMRV9BUk4gPyB7IElhbUluc3RhbmNlUHJvZmlsZTogeyBBcm46IExBQl9JTlNUQU5DRV9QUk9GSUxFX0FSTiB9IH0gOiB7fSksXG4gICAgVGFnU3BlY2lmaWNhdGlvbnM6IFt7XG4gICAgICBSZXNvdXJjZVR5cGU6ICdpbnN0YW5jZScsXG4gICAgICBUYWdzOiBbXG4gICAgICAgIHsgS2V5OiAnTmFtZScsIFZhbHVlOiBgTGFiLSR7bGFiLmNvdXJzZU5hbWV9LSR7bGFiLmlkLnNsaWNlKC02KX1gIH0sXG4gICAgICAgIHsgS2V5OiAnTGFiSWQnLCBWYWx1ZTogbGFiLmlkIH0sXG4gICAgICAgIHsgS2V5OiAnU2FuZGJveElkJywgVmFsdWU6IGxhYi5zYW5kYm94SWQgfSxcbiAgICAgICAgeyBLZXk6ICdDb3Vyc2VJZCcsIFZhbHVlOiBsYWIuY291cnNlSWQgfSxcbiAgICAgICAgeyBLZXk6ICdVc2VySWQnLCBWYWx1ZTogbGFiLnVzZXJJZCB9LFxuICAgICAgXSxcbiAgICB9XSxcbiAgfTtcblxuICBjb25zdCByZXN1bHQgPSBhd2FpdCBlYzJDbGllbnQuc2VuZChuZXcgUnVuSW5zdGFuY2VzQ29tbWFuZChydW5QYXJhbXMpKTtcbiAgcmV0dXJuIHJlc3VsdC5JbnN0YW5jZXM/LlswXT8uSW5zdGFuY2VJZCB8fCAnJztcbn1cblxuYXN5bmMgZnVuY3Rpb24gZ2V0SW5zdGFuY2VTdGF0dXMoZWMyQ2xpZW50OiBFQzJDbGllbnQsIGluc3RhbmNlSWQ6IHN0cmluZyk6IFByb21pc2U8e1xuICBzdGF0ZTogc3RyaW5nO1xuICBwdWJsaWNJcD86IHN0cmluZztcbiAgcHJpdmF0ZUlwPzogc3RyaW5nO1xufT4ge1xuICB0cnkge1xuICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IGVjMkNsaWVudC5zZW5kKG5ldyBEZXNjcmliZUluc3RhbmNlc0NvbW1hbmQoe1xuICAgICAgSW5zdGFuY2VJZHM6IFtpbnN0YW5jZUlkXSxcbiAgICB9KSk7XG4gICAgY29uc3QgaW5zdGFuY2UgPSByZXN1bHQuUmVzZXJ2YXRpb25zPy5bMF0/Lkluc3RhbmNlcz8uWzBdO1xuICAgIHJldHVybiB7XG4gICAgICBzdGF0ZTogaW5zdGFuY2U/LlN0YXRlPy5OYW1lIHx8ICd1bmtub3duJyxcbiAgICAgIHB1YmxpY0lwOiBpbnN0YW5jZT8uUHVibGljSXBBZGRyZXNzLFxuICAgICAgcHJpdmF0ZUlwOiBpbnN0YW5jZT8uUHJpdmF0ZUlwQWRkcmVzcyxcbiAgICB9O1xuICB9IGNhdGNoIHtcbiAgICByZXR1cm4geyBzdGF0ZTogJ3Vua25vd24nIH07XG4gIH1cbn1cblxuLy8gQnVpbGQgYW4gU1NNIGNsaWVudCB1c2luZyB0aGUgc2FuZGJveCdzIElBTSByb2xlIGlmIGF2YWlsYWJsZSwgb3RoZXJ3aXNlXG4vLyB0aGUgTGFtYmRhJ3Mgb3duIGNyZWRlbnRpYWxzIChpbnN0YW5jZSBpbiB0aGUgaHViIGFjY291bnQpLlxuYXN5bmMgZnVuY3Rpb24gZ2V0U1NNQ2xpZW50Rm9yU2FuZGJveChyb2xlQXJuPzogc3RyaW5nKTogUHJvbWlzZTxTU01DbGllbnQ+IHtcbiAgaWYgKCFyb2xlQXJuKSByZXR1cm4gbmV3IFNTTUNsaWVudCh7fSk7XG4gIGNvbnN0IGFzc3VtZVJvbGVSZXN1bHQgPSBhd2FpdCBzdHNDbGllbnQuc2VuZChuZXcgQXNzdW1lUm9sZUNvbW1hbmQoe1xuICAgIFJvbGVBcm46IHJvbGVBcm4sXG4gICAgUm9sZVNlc3Npb25OYW1lOiAnTGFiR3JhZGluZycsXG4gICAgRHVyYXRpb25TZWNvbmRzOiA5MDAsXG4gIH0pKTtcbiAgY29uc3QgY3JlZGVudGlhbHMgPSBhc3N1bWVSb2xlUmVzdWx0LkNyZWRlbnRpYWxzO1xuICBpZiAoIWNyZWRlbnRpYWxzKSB0aHJvdyBuZXcgRXJyb3IoJ0ZhaWxlZCB0byBhc3N1bWUgc2FuZGJveCByb2xlJyk7XG4gIHJldHVybiBuZXcgU1NNQ2xpZW50KHtcbiAgICBjcmVkZW50aWFsczoge1xuICAgICAgYWNjZXNzS2V5SWQ6IGNyZWRlbnRpYWxzLkFjY2Vzc0tleUlkISxcbiAgICAgIHNlY3JldEFjY2Vzc0tleTogY3JlZGVudGlhbHMuU2VjcmV0QWNjZXNzS2V5ISxcbiAgICAgIHNlc3Npb25Ub2tlbjogY3JlZGVudGlhbHMuU2Vzc2lvblRva2VuLFxuICAgIH0sXG4gIH0pO1xufVxuXG5jb25zdCBzbGVlcCA9IChtczogbnVtYmVyKSA9PiBuZXcgUHJvbWlzZShyZXNvbHZlID0+IHNldFRpbWVvdXQocmVzb2x2ZSwgbXMpKTtcblxuaW50ZXJmYWNlIEdyYWRlUmVzdWx0IHtcbiAgcGFzc2VkOiBib29sZWFuO1xuICBleGl0Q29kZTogbnVtYmVyO1xuICBvdXRwdXQ6IHN0cmluZztcbiAgZXJyb3I/OiBzdHJpbmc7XG59XG5cbi8qKlxuICogUnVuIGFuIGFkbWluLWRlZmluZWQgdmFsaWRhdGlvbiBzY3JpcHQgb24gdGhlIGxhYiBpbnN0YW5jZSB2aWEgU1NNIFJ1biBDb21tYW5kXG4gKiBhbmQgd2FpdCBmb3IgdGhlIHJlc3VsdC4gRXhpdCBjb2RlIDAgPT0gc3R1ZGVudCBwYXNzZWQgKEtvZGVLb2RlLXN0eWxlIGNoZWNrKS5cbiAqL1xuYXN5bmMgZnVuY3Rpb24gcnVuR3JhZGVyT25JbnN0YW5jZShcbiAgc3NtQ2xpZW50OiBTU01DbGllbnQsXG4gIGluc3RhbmNlSWQ6IHN0cmluZyxcbiAgc2NyaXB0OiBzdHJpbmcsXG4gIHRpbWVvdXRTZWNvbmRzOiBudW1iZXIsXG4pOiBQcm9taXNlPEdyYWRlUmVzdWx0PiB7XG4gIC8vIFdyYXAgdGhlIHNjcmlwdCBzbyB3ZSBhbHdheXMgc3VyZmFjZSBhIGRldGVybWluaXN0aWMgZXhpdCBjb2RlLlxuICBjb25zdCB3cmFwcGVkID0gWycjIS9iaW4vYmFzaCcsICdzZXQgLW8gcGlwZWZhaWwnLCBzY3JpcHRdLmpvaW4oJ1xcbicpO1xuXG4gIGxldCBjb21tYW5kSWQ6IHN0cmluZztcbiAgdHJ5IHtcbiAgICBjb25zdCBzZW5kID0gYXdhaXQgc3NtQ2xpZW50LnNlbmQobmV3IFNlbmRDb21tYW5kQ29tbWFuZCh7XG4gICAgICBJbnN0YW5jZUlkczogW2luc3RhbmNlSWRdLFxuICAgICAgRG9jdW1lbnROYW1lOiAnQVdTLVJ1blNoZWxsU2NyaXB0JyxcbiAgICAgIENvbW1lbnQ6ICdJbm5vdmF0aW9uIFNhbmRib3ggbGFiIGNvbXBsZXRpb24gZ3JhZGVyJyxcbiAgICAgIFRpbWVvdXRTZWNvbmRzOiBNYXRoLm1heCgzMCwgdGltZW91dFNlY29uZHMpLFxuICAgICAgUGFyYW1ldGVyczoge1xuICAgICAgICBjb21tYW5kczogW3dyYXBwZWRdLFxuICAgICAgICBleGVjdXRpb25UaW1lb3V0OiBbU3RyaW5nKE1hdGgubWF4KDMwLCB0aW1lb3V0U2Vjb25kcykpXSxcbiAgICAgIH0sXG4gICAgfSkpO1xuICAgIGNvbW1hbmRJZCA9IHNlbmQuQ29tbWFuZD8uQ29tbWFuZElkIHx8ICcnO1xuICB9IGNhdGNoIChlcnIpIHtcbiAgICByZXR1cm4ge1xuICAgICAgcGFzc2VkOiBmYWxzZSxcbiAgICAgIGV4aXRDb2RlOiAtMSxcbiAgICAgIG91dHB1dDogJycsXG4gICAgICBlcnJvcjogYENvdWxkIG5vdCBzZW5kIGdyYWRlciB0byBpbnN0YW5jZSAoaXMgaXQgU1NNLW1hbmFnZWQgYW5kIHJ1bm5pbmc/KTogJHtlcnIgaW5zdGFuY2VvZiBFcnJvciA/IGVyci5tZXNzYWdlIDogJ3Vua25vd24gZXJyb3InfWAsXG4gICAgfTtcbiAgfVxuXG4gIGlmICghY29tbWFuZElkKSB7XG4gICAgcmV0dXJuIHsgcGFzc2VkOiBmYWxzZSwgZXhpdENvZGU6IC0xLCBvdXRwdXQ6ICcnLCBlcnJvcjogJ05vIGNvbW1hbmQgSUQgcmV0dXJuZWQgYnkgU1NNJyB9O1xuICB9XG5cbiAgLy8gUG9sbCBmb3IgY29tcGxldGlvbiAoU1NNIGludm9jYXRpb24gaXMgYXN5bmMpLlxuICBjb25zdCBkZWFkbGluZSA9IERhdGUubm93KCkgKyAodGltZW91dFNlY29uZHMgKyAxNSkgKiAxMDAwO1xuICB3aGlsZSAoRGF0ZS5ub3coKSA8IGRlYWRsaW5lKSB7XG4gICAgYXdhaXQgc2xlZXAoMjAwMCk7XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IGludiA9IGF3YWl0IHNzbUNsaWVudC5zZW5kKG5ldyBHZXRDb21tYW5kSW52b2NhdGlvbkNvbW1hbmQoe1xuICAgICAgICBDb21tYW5kSWQ6IGNvbW1hbmRJZCxcbiAgICAgICAgSW5zdGFuY2VJZDogaW5zdGFuY2VJZCxcbiAgICAgIH0pKTtcbiAgICAgIGNvbnN0IHN0YXR1cyA9IGludi5TdGF0dXM7IC8vIFBlbmRpbmcgfCBJblByb2dyZXNzIHwgU3VjY2VzcyB8IEZhaWxlZCB8IENhbmNlbGxlZCB8IFRpbWVkT3V0XG4gICAgICBpZiAoc3RhdHVzICYmIFsnU3VjY2VzcycsICdGYWlsZWQnLCAnQ2FuY2VsbGVkJywgJ1RpbWVkT3V0J10uaW5jbHVkZXMoc3RhdHVzKSkge1xuICAgICAgICBjb25zdCBleGl0Q29kZSA9IGludi5SZXNwb25zZUNvZGUgPz8gLTE7XG4gICAgICAgIGNvbnN0IHN0ZG91dCA9IChpbnYuU3RhbmRhcmRPdXRwdXRDb250ZW50IHx8ICcnKS5zbGljZSgtMzAwMCk7XG4gICAgICAgIGNvbnN0IHN0ZGVyciA9IChpbnYuU3RhbmRhcmRFcnJvckNvbnRlbnQgfHwgJycpLnNsaWNlKC0yMDAwKTtcbiAgICAgICAgY29uc3Qgb3V0cHV0ID0gW3N0ZG91dCwgc3RkZXJyICYmIGBcXG5bc3RkZXJyXVxcbiR7c3RkZXJyfWBdLmZpbHRlcihCb29sZWFuKS5qb2luKCcnKTtcbiAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICBwYXNzZWQ6IHN0YXR1cyA9PT0gJ1N1Y2Nlc3MnICYmIGV4aXRDb2RlID09PSAwLFxuICAgICAgICAgIGV4aXRDb2RlLFxuICAgICAgICAgIG91dHB1dDogb3V0cHV0IHx8ICcobm8gb3V0cHV0KScsXG4gICAgICAgIH07XG4gICAgICB9XG4gICAgfSBjYXRjaCAoZXJyKSB7XG4gICAgICAvLyBJbnZvY2F0aW9uRG9lc05vdEV4aXN0IGNhbiBvY2N1ciBicmllZmx5IHJpZ2h0IGFmdGVyIFNlbmRDb21tYW5kOyBrZWVwIHBvbGxpbmcuXG4gICAgICBpZiAoRGF0ZS5ub3coKSA+PSBkZWFkbGluZSkge1xuICAgICAgICByZXR1cm4geyBwYXNzZWQ6IGZhbHNlLCBleGl0Q29kZTogLTEsIG91dHB1dDogJycsIGVycm9yOiBlcnIgaW5zdGFuY2VvZiBFcnJvciA/IGVyci5tZXNzYWdlIDogJ0dyYWRlciBwb2xsaW5nIGZhaWxlZCcgfTtcbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICByZXR1cm4geyBwYXNzZWQ6IGZhbHNlLCBleGl0Q29kZTogLTEsIG91dHB1dDogJycsIGVycm9yOiAnR3JhZGVyIHRpbWVkIG91dCB3YWl0aW5nIGZvciByZXN1bHQnIH07XG59XG5cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBoYW5kbGVyKGV2ZW50OiBBUElHYXRld2F5UHJveHlFdmVudCk6IFByb21pc2U8QVBJR2F0ZXdheVByb3h5UmVzdWx0PiB7XG4gIGNvbnN0IHBhdGggPSBldmVudC5wYXRoO1xuICBjb25zdCBtZXRob2QgPSBldmVudC5odHRwTWV0aG9kO1xuICBjb25zdCBwYXRoUGFyYW1zID0gZXZlbnQucGF0aFBhcmFtZXRlcnM7XG4gIGNvbnN0IHF1ZXJ5UGFyYW1zID0gZXZlbnQucXVlcnlTdHJpbmdQYXJhbWV0ZXJzIHx8IHt9O1xuICBjb25zdCBhdXRoQ29udGV4dCA9IGdldEF1dGhDb250ZXh0KGV2ZW50KTtcblxuICB0cnkge1xuICAgIC8vIEdFVCAvYWRtaW4vcHJvZ3Jlc3MgLSBDb21wbGV0aW9uIHJlcG9ydCBhY3Jvc3MgYWxsIHVzZXJzIChhZG1pbiBvbmx5KVxuICAgIGlmIChtZXRob2QgPT09ICdHRVQnICYmIHBhdGggPT09ICcvYWRtaW4vcHJvZ3Jlc3MnKSB7XG4gICAgICBjb25zdCBhZG1pbkNoZWNrID0gcmVxdWlyZUFkbWluKGV2ZW50KTtcbiAgICAgIGlmICghYWRtaW5DaGVjay5hdXRob3JpemVkKSB7XG4gICAgICAgIHJldHVybiByZXNwb25zZSg0MDMsIHsgZXJyb3I6IGFkbWluQ2hlY2suZXJyb3IgfSk7XG4gICAgICB9XG4gICAgICBjb25zdCBjb3Vyc2VJZCA9IHF1ZXJ5UGFyYW1zLmNvdXJzZUlkO1xuICAgICAgY29uc3Qgc2NhblJlc3VsdCA9IGF3YWl0IGRvY0NsaWVudC5zZW5kKG5ldyBTY2FuQ29tbWFuZCh7IFRhYmxlTmFtZTogUFJPR1JFU1NfVEFCTEUgfSkpO1xuICAgICAgbGV0IHJlY29yZHMgPSAoc2NhblJlc3VsdC5JdGVtcyB8fCBbXSkgYXMgTGFiUHJvZ3Jlc3NbXTtcbiAgICAgIGlmIChjb3Vyc2VJZCkge1xuICAgICAgICByZWNvcmRzID0gcmVjb3Jkcy5maWx0ZXIociA9PiByLmNvdXJzZUlkID09PSBjb3Vyc2VJZCk7XG4gICAgICB9XG4gICAgICByZXR1cm4gcmVzcG9uc2UoMjAwLCB7IHByb2dyZXNzOiByZWNvcmRzIH0pO1xuICAgIH1cblxuICAgIC8vIEdFVCAvbGFicyAtIExpc3QgdXNlcidzIGxhYnMgb3IgYWxsIGxhYnMgKGFkbWluKVxuICAgIGlmIChtZXRob2QgPT09ICdHRVQnICYmIHBhdGggPT09ICcvbGFicycpIHtcbiAgICAgIGNvbnN0IHNhbmRib3hJZCA9IHF1ZXJ5UGFyYW1zLnNhbmRib3hJZDtcbiAgICAgIGNvbnN0IGFsbCA9IHF1ZXJ5UGFyYW1zLmFsbDtcbiAgICAgIFxuICAgICAgLy8gQWRtaW46IGxpc3QgYWxsIGxhYnMgKHJlcXVpcmVzIGFkbWluKVxuICAgICAgaWYgKGFsbCA9PT0gJ3RydWUnKSB7XG4gICAgICAgIGNvbnN0IGFkbWluQ2hlY2sgPSByZXF1aXJlQWRtaW4oZXZlbnQpO1xuICAgICAgICBpZiAoIWFkbWluQ2hlY2suYXV0aG9yaXplZCkge1xuICAgICAgICAgIHJldHVybiByZXNwb25zZSg0MDMsIHsgZXJyb3I6IGFkbWluQ2hlY2suZXJyb3IgfSk7XG4gICAgICAgIH1cbiAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgZG9jQ2xpZW50LnNlbmQobmV3IFNjYW5Db21tYW5kKHtcbiAgICAgICAgICBUYWJsZU5hbWU6IExBQlNfVEFCTEUsXG4gICAgICAgIH0pKTtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDIwMCwgeyBsYWJzOiByZXN1bHQuSXRlbXMgfHwgW10gfSk7XG4gICAgICB9XG4gICAgICBcbiAgICAgIGlmIChzYW5kYm94SWQpIHtcbiAgICAgICAgY29uc3QgbGFicyA9IGF3YWl0IGdldExhYnNCeVNhbmRib3goc2FuZGJveElkKTtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDIwMCwgeyBsYWJzIH0pO1xuICAgICAgfVxuICAgICAgXG4gICAgICAvLyBVc2UgYXV0aGVudGljYXRlZCB1c2VyJ3MgSURcbiAgICAgIGlmIChhdXRoQ29udGV4dC5lbWFpbCkge1xuICAgICAgICBjb25zdCBsYWJzID0gYXdhaXQgbGlzdFVzZXJMYWJzKGF1dGhDb250ZXh0LmVtYWlsKTtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDIwMCwgeyBsYWJzIH0pO1xuICAgICAgfVxuICAgICAgcmV0dXJuIHJlc3BvbnNlKDQwMCwgeyBlcnJvcjogJ0NvdWxkIG5vdCBkZXRlcm1pbmUgdXNlciBpZGVudGl0eScgfSk7XG4gICAgfVxuXG4gICAgLy8gUE9TVCAvbGFicyAtIENyZWF0ZSBhIG5ldyBsYWIgaW4gdXNlcidzIHNhbmRib3hcbiAgICBpZiAobWV0aG9kID09PSAnUE9TVCcgJiYgcGF0aCA9PT0gJy9sYWJzJykge1xuICAgICAgY29uc3QgYm9keSA9IEpTT04ucGFyc2UoZXZlbnQuYm9keSB8fCAne30nKTtcbiAgICAgIFxuICAgICAgaWYgKCFib2R5LnNhbmRib3hJZCB8fCAhYm9keS5jb3Vyc2VJZCB8fCAhYm9keS51c2VySWQpIHtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDQwMCwgeyBlcnJvcjogJ3NhbmRib3hJZCwgY291cnNlSWQsIGFuZCB1c2VySWQgYXJlIHJlcXVpcmVkJyB9KTtcbiAgICAgIH1cblxuICAgICAgLy8gR2V0IHNhbmRib3ggdG8gdmVyaWZ5IG93bmVyc2hpcCBhbmQgZ2V0IHJvbGVcbiAgICAgIGNvbnN0IHNhbmRib3ggPSBhd2FpdCBnZXRTYW5kYm94KGJvZHkuc2FuZGJveElkKTtcbiAgICAgIGlmICghc2FuZGJveCkge1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoNDA0LCB7IGVycm9yOiAnU2FuZGJveCBub3QgZm91bmQnIH0pO1xuICAgICAgfVxuICAgICAgaWYgKHNhbmRib3gub3duZXJJZCAhPT0gYm9keS51c2VySWQgJiYgc2FuZGJveC5vd25lckVtYWlsICE9PSBib2R5LnVzZXJFbWFpbCkge1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoNDAzLCB7IGVycm9yOiAnTm90IGF1dGhvcml6ZWQgdG8gY3JlYXRlIGxhYiBpbiB0aGlzIHNhbmRib3gnIH0pO1xuICAgICAgfVxuICAgICAgaWYgKHNhbmRib3guc3RhdHVzICE9PSAnQUNUSVZFJykge1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoNDAwLCB7IGVycm9yOiAnU2FuZGJveCBpcyBub3QgYWN0aXZlJyB9KTtcbiAgICAgIH1cbiAgICAgIC8vIE5vdGU6IHJvbGVBcm4gaXMgb3B0aW9uYWwgZm9yIGRlbW8gLSBsYWJzIHdpbGwgYmUgY3JlYXRlZCBidXQgRUMyIHdvbid0IGJlIHByb3Zpc2lvbmVkXG4gICAgICBjb25zdCBoYXNSb2xlID0gISFzYW5kYm94LnJvbGVBcm47XG5cbiAgICAgIGNvbnN0IG5vdyA9IG5ldyBEYXRlKCk7XG4gICAgICBjb25zdCBleHBpcmVzQXQgPSBuZXcgRGF0ZShub3cuZ2V0VGltZSgpICsgNCAqIDYwICogNjAgKiAxMDAwKTsgLy8gNCBob3Vyc1xuXG4gICAgICBjb25zdCBsYWI6IExhYiA9IHtcbiAgICAgICAgaWQ6IGdlbmVyYXRlSWQoKSxcbiAgICAgICAgc2FuZGJveElkOiBib2R5LnNhbmRib3hJZCxcbiAgICAgICAgY291cnNlSWQ6IGJvZHkuY291cnNlSWQsXG4gICAgICAgIGNvdXJzZU5hbWU6IGJvZHkuY291cnNlTmFtZSB8fCAnTGFiJyxcbiAgICAgICAgbW9kdWxlSWQ6IGJvZHkubW9kdWxlSWQsXG4gICAgICAgIHVzZXJJZDogYm9keS51c2VySWQsXG4gICAgICAgIHVzZXJFbWFpbDogYm9keS51c2VyRW1haWwgfHwgJycsXG4gICAgICAgIGluc3RhbmNlU3RhdGU6ICdwcm92aXNpb25pbmcnLFxuICAgICAgICBjcmVhdGVkQXQ6IG5vdy50b0lTT1N0cmluZygpLFxuICAgICAgICBleHBpcmVzQXQ6IGV4cGlyZXNBdC50b0lTT1N0cmluZygpLFxuICAgICAgICBsYWJDb25maWc6IHtcbiAgICAgICAgICBpbnN0YW5jZVR5cGU6IGJvZHkuaW5zdGFuY2VUeXBlIHx8ICd0My5taWNybycsXG4gICAgICAgICAgYW1pSWQ6IGJvZHkuYW1pSWQgfHwgUkVHSU9OX0FNSVNbcHJvY2Vzcy5lbnYuQVdTX1JFR0lPTiB8fCAnYXAtc291dGgtMSddIHx8ICdhbWktMGUzNWRkYWIwNTk1NWNmNTcnLFxuICAgICAgICAgIHNldHVwU2NyaXB0OiBib2R5LnNldHVwU2NyaXB0LFxuICAgICAgICAgIHRvb2xzOiBib2R5LnRvb2xzIHx8IFsncHl0aG9uJ10sXG4gICAgICAgIH0sXG4gICAgICB9O1xuXG4gICAgICAvLyBTYXZlIGxhYiBmaXJzdFxuICAgICAgYXdhaXQgc2F2ZUxhYihsYWIpO1xuXG4gICAgICAvLyBQcm92aXNpb24gRUMyIC0gdXNlIHNhbmRib3ggcm9sZSBpZiBhdmFpbGFibGUsIG90aGVyd2lzZSB1c2UgTGFtYmRhJ3Mgcm9sZSAoY3VycmVudCBhY2NvdW50KVxuICAgICAgdHJ5IHtcbiAgICAgICAgbGV0IGVjMkNsaWVudDogRUMyQ2xpZW50O1xuICAgICAgICBpZiAoaGFzUm9sZSAmJiBzYW5kYm94LnJvbGVBcm4pIHtcbiAgICAgICAgICBlYzJDbGllbnQgPSBhd2FpdCBnZXRFQzJDbGllbnRGb3JTYW5kYm94KHNhbmRib3gucm9sZUFybik7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgLy8gVXNlIExhbWJkYSdzIGRlZmF1bHQgY3JlZGVudGlhbHMgKGN1cnJlbnQgYWNjb3VudClcbiAgICAgICAgICBlYzJDbGllbnQgPSBuZXcgRUMyQ2xpZW50KHt9KTtcbiAgICAgICAgfVxuICAgICAgICBcbiAgICAgICAgY29uc3QgaW5zdGFuY2VJZCA9IGF3YWl0IHByb3Zpc2lvbkxhYkluc3RhbmNlKGxhYiwgZWMyQ2xpZW50KTtcbiAgICAgICAgbGFiLmluc3RhbmNlSWQgPSBpbnN0YW5jZUlkO1xuICAgICAgICBsYWIuaW5zdGFuY2VTdGF0ZSA9ICdwZW5kaW5nJztcbiAgICAgICAgYXdhaXQgc2F2ZUxhYihsYWIpO1xuICAgICAgfSBjYXRjaCAoZXJyKSB7XG4gICAgICAgIGxhYi5pbnN0YW5jZVN0YXRlID0gJ2ZhaWxlZCc7XG4gICAgICAgIGxhYi5lcnJvck1lc3NhZ2UgPSBlcnIgaW5zdGFuY2VvZiBFcnJvciA/IGVyci5tZXNzYWdlIDogJ0ZhaWxlZCB0byBwcm92aXNpb24nO1xuICAgICAgICBhd2FpdCBzYXZlTGFiKGxhYik7XG4gICAgICB9XG5cbiAgICAgIHJldHVybiByZXNwb25zZSgyMDEsIHsgbWVzc2FnZTogJ0xhYiBjcmVhdGVkJywgbGFiIH0pO1xuICAgIH1cblxuICAgIC8vIEdFVCAvbGFicy97aWR9IC0gR2V0IGxhYiBkZXRhaWxzXG4gICAgaWYgKG1ldGhvZCA9PT0gJ0dFVCcgJiYgcGF0aFBhcmFtcz8uaWQgJiYgIXBhdGguZW5kc1dpdGgoJy9wcm9ncmVzcycpKSB7XG4gICAgICBjb25zdCBsYWIgPSBhd2FpdCBnZXRMYWIocGF0aFBhcmFtcy5pZCk7XG4gICAgICBpZiAoIWxhYikge1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoNDA0LCB7IGVycm9yOiAnTGFiIG5vdCBmb3VuZCcgfSk7XG4gICAgICB9XG5cbiAgICAgIC8vIFVwZGF0ZSBpbnN0YW5jZSBzdGF0dXMgaWYgd2UgaGF2ZSBhbiBpbnN0YW5jZVxuICAgICAgaWYgKGxhYi5pbnN0YW5jZUlkKSB7XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgY29uc3Qgc2FuZGJveCA9IGxhYi5zYW5kYm94SWQgPyBhd2FpdCBnZXRTYW5kYm94KGxhYi5zYW5kYm94SWQpIDogbnVsbDtcbiAgICAgICAgICAvLyBVc2Ugc2FuZGJveCByb2xlIGlmIGF2YWlsYWJsZSwgb3RoZXJ3aXNlIHVzZSBMYW1iZGEncyBkZWZhdWx0IGNyZWRlbnRpYWxzXG4gICAgICAgICAgY29uc3QgZWMyQ2xpZW50ID0gc2FuZGJveD8ucm9sZUFybiBcbiAgICAgICAgICAgID8gYXdhaXQgZ2V0RUMyQ2xpZW50Rm9yU2FuZGJveChzYW5kYm94LnJvbGVBcm4pXG4gICAgICAgICAgICA6IG5ldyBFQzJDbGllbnQoe30pO1xuICAgICAgICAgIFxuICAgICAgICAgIGNvbnN0IHN0YXR1cyA9IGF3YWl0IGdldEluc3RhbmNlU3RhdHVzKGVjMkNsaWVudCwgbGFiLmluc3RhbmNlSWQpO1xuICAgICAgICAgIGxhYi5pbnN0YW5jZVN0YXRlID0gc3RhdHVzLnN0YXRlIGFzIExhYlsnaW5zdGFuY2VTdGF0ZSddO1xuICAgICAgICAgIGxhYi5wdWJsaWNJcCA9IHN0YXR1cy5wdWJsaWNJcDtcbiAgICAgICAgICBsYWIucHJpdmF0ZUlwID0gc3RhdHVzLnByaXZhdGVJcDtcbiAgICAgICAgICBcbiAgICAgICAgICAvLyBHZW5lcmF0ZSBTU00gc2Vzc2lvbiBVUkwgZm9yIGJyb3dzZXIgdGVybWluYWxcbiAgICAgICAgICBpZiAoc3RhdHVzLnN0YXRlID09PSAncnVubmluZycpIHtcbiAgICAgICAgICAgIGNvbnN0IHJlZ2lvbiA9IHByb2Nlc3MuZW52LkFXU19SRUdJT04gfHwgJ3VzLWVhc3QtMSc7XG4gICAgICAgICAgICBsYWIuc3NtU2Vzc2lvblVybCA9IGBodHRwczovLyR7cmVnaW9ufS5jb25zb2xlLmF3cy5hbWF6b24uY29tL3N5c3RlbXMtbWFuYWdlci9zZXNzaW9uLW1hbmFnZXIvJHtsYWIuaW5zdGFuY2VJZH0/cmVnaW9uPSR7cmVnaW9ufWA7XG4gICAgICAgICAgfVxuICAgICAgICAgIFxuICAgICAgICAgIGF3YWl0IHNhdmVMYWIobGFiKTtcbiAgICAgICAgfSBjYXRjaCAoZXJyKSB7XG4gICAgICAgICAgY29uc29sZS5sb2coJ1N0YXR1cyB1cGRhdGUgZXJyb3I6JywgZXJyKTtcbiAgICAgICAgICAvLyBJZ25vcmUgc3RhdHVzIHVwZGF0ZSBlcnJvcnNcbiAgICAgICAgfVxuICAgICAgfVxuXG4gICAgICByZXR1cm4gcmVzcG9uc2UoMjAwLCB7IGxhYiB9KTtcbiAgICB9XG5cbiAgICAvLyBQT1NUIC9sYWJzL3tpZH0vc3RhcnQgLSBTdGFydCBsYWIgaW5zdGFuY2UgKG93bmVyIG9ubHkpXG4gICAgaWYgKG1ldGhvZCA9PT0gJ1BPU1QnICYmIHBhdGhQYXJhbXM/LmlkICYmIHBhdGguZW5kc1dpdGgoJy9zdGFydCcpKSB7XG4gICAgICBjb25zdCBsYWIgPSBhd2FpdCBnZXRMYWIocGF0aFBhcmFtcy5pZCk7XG4gICAgICBpZiAoIWxhYikgcmV0dXJuIHJlc3BvbnNlKDQwNCwgeyBlcnJvcjogJ0xhYiBub3QgZm91bmQnIH0pO1xuICAgICAgXG4gICAgICAvLyBWZXJpZnkgb3duZXJzaGlwIC0gdXNlciBjYW4gb25seSBzdGFydCB0aGVpciBvd24gbGFic1xuICAgICAgY29uc3QgY3VycmVudFVzZXIgPSBhdXRoQ29udGV4dC5lbWFpbCB8fCBhdXRoQ29udGV4dC51c2VySWQ7XG4gICAgICBpZiAobGFiLnVzZXJJZCAhPT0gY3VycmVudFVzZXIgJiYgbGFiLnVzZXJFbWFpbCAhPT0gY3VycmVudFVzZXIpIHtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDQwMywgeyBlcnJvcjogJ1lvdSBjYW4gb25seSBzdGFydCB5b3VyIG93biBsYWJzJyB9KTtcbiAgICAgIH1cbiAgICAgIFxuICAgICAgaWYgKCFsYWIuaW5zdGFuY2VJZCkgcmV0dXJuIHJlc3BvbnNlKDQwMCwgeyBlcnJvcjogJ0xhYiBoYXMgbm8gaW5zdGFuY2UnIH0pO1xuXG4gICAgICBjb25zdCBzYW5kYm94ID0gYXdhaXQgZ2V0U2FuZGJveChsYWIuc2FuZGJveElkKTtcbiAgICAgIC8vIFVzZSBzYW5kYm94IHJvbGUgaWYgYXZhaWxhYmxlLCBvdGhlcndpc2UgdXNlIExhbWJkYSdzIGRlZmF1bHQgY3JlZGVudGlhbHNcbiAgICAgIGNvbnN0IGVjMkNsaWVudCA9IHNhbmRib3g/LnJvbGVBcm4gXG4gICAgICAgID8gYXdhaXQgZ2V0RUMyQ2xpZW50Rm9yU2FuZGJveChzYW5kYm94LnJvbGVBcm4pXG4gICAgICAgIDogbmV3IEVDMkNsaWVudCh7fSk7XG5cbiAgICAgIGF3YWl0IGVjMkNsaWVudC5zZW5kKG5ldyBTdGFydEluc3RhbmNlc0NvbW1hbmQoeyBJbnN0YW5jZUlkczogW2xhYi5pbnN0YW5jZUlkXSB9KSk7XG4gICAgICBcbiAgICAgIGxhYi5pbnN0YW5jZVN0YXRlID0gJ3BlbmRpbmcnO1xuICAgICAgYXdhaXQgc2F2ZUxhYihsYWIpO1xuXG4gICAgICByZXR1cm4gcmVzcG9uc2UoMjAwLCB7IG1lc3NhZ2U6ICdMYWIgc3RhcnRpbmcnLCBsYWIgfSk7XG4gICAgfVxuXG4gICAgLy8gUE9TVCAvbGFicy97aWR9L3N0b3AgLSBTdG9wIGxhYiBpbnN0YW5jZSAob3duZXIgb25seSlcbiAgICBpZiAobWV0aG9kID09PSAnUE9TVCcgJiYgcGF0aFBhcmFtcz8uaWQgJiYgcGF0aC5lbmRzV2l0aCgnL3N0b3AnKSkge1xuICAgICAgY29uc3QgbGFiID0gYXdhaXQgZ2V0TGFiKHBhdGhQYXJhbXMuaWQpO1xuICAgICAgaWYgKCFsYWIpIHJldHVybiByZXNwb25zZSg0MDQsIHsgZXJyb3I6ICdMYWIgbm90IGZvdW5kJyB9KTtcbiAgICAgIFxuICAgICAgLy8gVmVyaWZ5IG93bmVyc2hpcCAtIHVzZXIgY2FuIG9ubHkgc3RvcCB0aGVpciBvd24gbGFic1xuICAgICAgY29uc3QgY3VycmVudFVzZXIgPSBhdXRoQ29udGV4dC5lbWFpbCB8fCBhdXRoQ29udGV4dC51c2VySWQ7XG4gICAgICBpZiAobGFiLnVzZXJJZCAhPT0gY3VycmVudFVzZXIgJiYgbGFiLnVzZXJFbWFpbCAhPT0gY3VycmVudFVzZXIpIHtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDQwMywgeyBlcnJvcjogJ1lvdSBjYW4gb25seSBzdG9wIHlvdXIgb3duIGxhYnMnIH0pO1xuICAgICAgfVxuICAgICAgXG4gICAgICBpZiAoIWxhYi5pbnN0YW5jZUlkKSByZXR1cm4gcmVzcG9uc2UoNDAwLCB7IGVycm9yOiAnTGFiIGhhcyBubyBpbnN0YW5jZScgfSk7XG5cbiAgICAgIGNvbnN0IHNhbmRib3ggPSBhd2FpdCBnZXRTYW5kYm94KGxhYi5zYW5kYm94SWQpO1xuICAgICAgLy8gVXNlIHNhbmRib3ggcm9sZSBpZiBhdmFpbGFibGUsIG90aGVyd2lzZSB1c2UgTGFtYmRhJ3MgZGVmYXVsdCBjcmVkZW50aWFsc1xuICAgICAgY29uc3QgZWMyQ2xpZW50ID0gc2FuZGJveD8ucm9sZUFybiBcbiAgICAgICAgPyBhd2FpdCBnZXRFQzJDbGllbnRGb3JTYW5kYm94KHNhbmRib3gucm9sZUFybilcbiAgICAgICAgOiBuZXcgRUMyQ2xpZW50KHt9KTtcblxuICAgICAgYXdhaXQgZWMyQ2xpZW50LnNlbmQobmV3IFN0b3BJbnN0YW5jZXNDb21tYW5kKHsgSW5zdGFuY2VJZHM6IFtsYWIuaW5zdGFuY2VJZF0gfSkpO1xuICAgICAgXG4gICAgICBsYWIuaW5zdGFuY2VTdGF0ZSA9ICdzdG9wcGluZyc7XG4gICAgICBhd2FpdCBzYXZlTGFiKGxhYik7XG5cbiAgICAgIHJldHVybiByZXNwb25zZSgyMDAsIHsgbWVzc2FnZTogJ0xhYiBzdG9wcGluZycsIGxhYiB9KTtcbiAgICB9XG5cbiAgICAvLyBQT1NUIC9sYWJzL3tpZH0vd2hpdGVsaXN0IC0gV2hpdGVsaXN0IElQIGZvciBTU0ggYWNjZXNzIChvd25lciBvbmx5KVxuICAgIGlmIChtZXRob2QgPT09ICdQT1NUJyAmJiBwYXRoUGFyYW1zPy5pZCAmJiBwYXRoLmVuZHNXaXRoKCcvd2hpdGVsaXN0JykpIHtcbiAgICAgIGNvbnN0IGxhYiA9IGF3YWl0IGdldExhYihwYXRoUGFyYW1zLmlkKTtcbiAgICAgIGlmICghbGFiKSByZXR1cm4gcmVzcG9uc2UoNDA0LCB7IGVycm9yOiAnTGFiIG5vdCBmb3VuZCcgfSk7XG4gICAgICBcbiAgICAgIC8vIFZlcmlmeSBvd25lcnNoaXAgLSB1c2VyIGNhbiBvbmx5IHdoaXRlbGlzdCBJUHMgZm9yIHRoZWlyIG93biBsYWJzXG4gICAgICBjb25zdCBjdXJyZW50VXNlciA9IGF1dGhDb250ZXh0LmVtYWlsIHx8IGF1dGhDb250ZXh0LnVzZXJJZDtcbiAgICAgIGlmIChsYWIudXNlcklkICE9PSBjdXJyZW50VXNlciAmJiBsYWIudXNlckVtYWlsICE9PSBjdXJyZW50VXNlcikge1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoNDAzLCB7IGVycm9yOiAnWW91IGNhbiBvbmx5IHdoaXRlbGlzdCBJUHMgZm9yIHlvdXIgb3duIGxhYnMnIH0pO1xuICAgICAgfVxuXG4gICAgICBjb25zdCBib2R5ID0gSlNPTi5wYXJzZShldmVudC5ib2R5IHx8ICd7fScpO1xuICAgICAgY29uc3QgaXBBZGRyZXNzID0gYm9keS5pcEFkZHJlc3M7XG4gICAgICBcbiAgICAgIGlmICghaXBBZGRyZXNzIHx8ICFpcEFkZHJlc3MubWF0Y2goL15cXGR7MSwzfVxcLlxcZHsxLDN9XFwuXFxkezEsM31cXC5cXGR7MSwzfSQvKSkge1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoNDAwLCB7IGVycm9yOiAnVmFsaWQgSVAgYWRkcmVzcyByZXF1aXJlZCcgfSk7XG4gICAgICB9XG5cbiAgICAgIC8vIEluIGRlbW8gbW9kZSwganVzdCBhY2tub3dsZWRnZSB0aGUgcmVxdWVzdFxuICAgICAgaWYgKCFsYWIuaW5zdGFuY2VJZCkge1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoMjAwLCB7IFxuICAgICAgICAgIG1lc3NhZ2U6IGBJUCAke2lwQWRkcmVzc30gd2hpdGVsaXN0ZWQgZm9yIFNTSCBhY2Nlc3MgKGRlbW8gbW9kZSlgLFxuICAgICAgICAgIGlwQWRkcmVzcyxcbiAgICAgICAgfSk7XG4gICAgICB9XG5cbiAgICAgIC8vIEZvciByZWFsIGluc3RhbmNlcywgYWRkIHNlY3VyaXR5IGdyb3VwIHJ1bGVcbiAgICAgIGNvbnN0IHNhbmRib3ggPSBhd2FpdCBnZXRTYW5kYm94KGxhYi5zYW5kYm94SWQpO1xuICAgICAgaWYgKHNhbmRib3g/LnJvbGVBcm4pIHtcbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICBjb25zdCBlYzJDbGllbnQgPSBhd2FpdCBnZXRFQzJDbGllbnRGb3JTYW5kYm94KHNhbmRib3gucm9sZUFybik7XG4gICAgICAgICAgLy8gR2V0IGluc3RhbmNlIHNlY3VyaXR5IGdyb3VwcyBhbmQgYWRkIFNTSCBydWxlXG4gICAgICAgICAgY29uc3QgZGVzY3JpYmVSZXN1bHQgPSBhd2FpdCBlYzJDbGllbnQuc2VuZChuZXcgRGVzY3JpYmVJbnN0YW5jZXNDb21tYW5kKHtcbiAgICAgICAgICAgIEluc3RhbmNlSWRzOiBbbGFiLmluc3RhbmNlSWRdLFxuICAgICAgICAgIH0pKTtcbiAgICAgICAgICBjb25zdCBzZWN1cml0eUdyb3VwcyA9IGRlc2NyaWJlUmVzdWx0LlJlc2VydmF0aW9ucz8uWzBdPy5JbnN0YW5jZXM/LlswXT8uU2VjdXJpdHlHcm91cHM7XG4gICAgICAgICAgXG4gICAgICAgICAgaWYgKHNlY3VyaXR5R3JvdXBzICYmIHNlY3VyaXR5R3JvdXBzLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgIGNvbnN0IHsgQXV0aG9yaXplU2VjdXJpdHlHcm91cEluZ3Jlc3NDb21tYW5kIH0gPSBhd2FpdCBpbXBvcnQoJ0Bhd3Mtc2RrL2NsaWVudC1lYzInKTtcbiAgICAgICAgICAgIGF3YWl0IGVjMkNsaWVudC5zZW5kKG5ldyBBdXRob3JpemVTZWN1cml0eUdyb3VwSW5ncmVzc0NvbW1hbmQoe1xuICAgICAgICAgICAgICBHcm91cElkOiBzZWN1cml0eUdyb3Vwc1swXS5Hcm91cElkLFxuICAgICAgICAgICAgICBJcFBlcm1pc3Npb25zOiBbe1xuICAgICAgICAgICAgICAgIElwUHJvdG9jb2w6ICd0Y3AnLFxuICAgICAgICAgICAgICAgIEZyb21Qb3J0OiAyMixcbiAgICAgICAgICAgICAgICBUb1BvcnQ6IDIyLFxuICAgICAgICAgICAgICAgIElwUmFuZ2VzOiBbeyBDaWRySXA6IGAke2lwQWRkcmVzc30vMzJgLCBEZXNjcmlwdGlvbjogYFNTSCBhY2Nlc3MgZm9yICR7bGFiLnVzZXJJZH1gIH1dLFxuICAgICAgICAgICAgICB9XSxcbiAgICAgICAgICAgIH0pKTtcbiAgICAgICAgICB9XG4gICAgICAgIH0gY2F0Y2ggKGVycikge1xuICAgICAgICAgIC8vIE1heSBmYWlsIGlmIHJ1bGUgYWxyZWFkeSBleGlzdHMgLSB0aGF0J3Mgb2tcbiAgICAgICAgICBjb25zb2xlLmxvZygnU2VjdXJpdHkgZ3JvdXAgdXBkYXRlOicsIGVycik7XG4gICAgICAgIH1cbiAgICAgIH1cblxuICAgICAgcmV0dXJuIHJlc3BvbnNlKDIwMCwge1xuICAgICAgICBtZXNzYWdlOiBgSVAgJHtpcEFkZHJlc3N9IHdoaXRlbGlzdGVkIGZvciBTU0ggYWNjZXNzYCxcbiAgICAgICAgaXBBZGRyZXNzLFxuICAgICAgfSk7XG4gICAgfVxuXG4gICAgLy8gR0VUIC9sYWJzL3tpZH0vcHJvZ3Jlc3MgLSBHZXQgdGhlIHVzZXIncyBjb21wbGV0aW9uIHByb2dyZXNzIGZvciB0aGlzIGxhYidzIGNvdXJzZVxuICAgIGlmIChtZXRob2QgPT09ICdHRVQnICYmIHBhdGhQYXJhbXM/LmlkICYmIHBhdGguZW5kc1dpdGgoJy9wcm9ncmVzcycpKSB7XG4gICAgICBjb25zdCBsYWIgPSBhd2FpdCBnZXRMYWIocGF0aFBhcmFtcy5pZCk7XG4gICAgICBpZiAoIWxhYikgcmV0dXJuIHJlc3BvbnNlKDQwNCwgeyBlcnJvcjogJ0xhYiBub3QgZm91bmQnIH0pO1xuXG4gICAgICBjb25zdCBjdXJyZW50VXNlciA9IGF1dGhDb250ZXh0LmVtYWlsIHx8IGF1dGhDb250ZXh0LnVzZXJJZDtcbiAgICAgIGNvbnN0IGlzT3duZXIgPSBsYWIudXNlcklkID09PSBjdXJyZW50VXNlciB8fCBsYWIudXNlckVtYWlsID09PSBjdXJyZW50VXNlcjtcbiAgICAgIGlmICghaXNPd25lciAmJiAhYXV0aENvbnRleHQuaXNBZG1pbikge1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoNDAzLCB7IGVycm9yOiAnWW91IGNhbiBvbmx5IHZpZXcgeW91ciBvd24gcHJvZ3Jlc3MnIH0pO1xuICAgICAgfVxuXG4gICAgICBjb25zdCBvd25lciA9IGxhYi51c2VyRW1haWwgfHwgbGFiLnVzZXJJZDtcbiAgICAgIGNvbnN0IHJlY29yZHMgPSBhd2FpdCBnZXRVc2VyUHJvZ3Jlc3Mob3duZXIsIGxhYi5jb3Vyc2VJZCk7XG4gICAgICBjb25zdCBjb3Vyc2UgPSBhd2FpdCBnZXRDb3Vyc2UobGFiLmNvdXJzZUlkKTtcbiAgICAgIGNvbnN0IGdyYWRhYmxlID0gKGNvdXJzZT8ubW9kdWxlcyB8fCBbXSlcbiAgICAgICAgLmZsYXRNYXAobSA9PiBtLmV4ZXJjaXNlcyB8fCBbXSlcbiAgICAgICAgLmZpbHRlcihlID0+IGUudmFsaWRhdGlvbiAmJiBlLnZhbGlkYXRpb24udHlwZSA9PT0gJ3NjcmlwdCcpO1xuICAgICAgY29uc3QgcGFzc2VkID0gcmVjb3Jkcy5maWx0ZXIociA9PiByLnN0YXR1cyA9PT0gJ3Bhc3NlZCcpO1xuICAgICAgY29uc3QgcGVyY2VudENvbXBsZXRlID0gZ3JhZGFibGUubGVuZ3RoID4gMFxuICAgICAgICA/IE1hdGgucm91bmQoKHBhc3NlZC5sZW5ndGggLyBncmFkYWJsZS5sZW5ndGgpICogMTAwKVxuICAgICAgICA6IDA7XG5cbiAgICAgIHJldHVybiByZXNwb25zZSgyMDAsIHtcbiAgICAgICAgcHJvZ3Jlc3M6IHJlY29yZHMsXG4gICAgICAgIHN1bW1hcnk6IHtcbiAgICAgICAgICBjb3Vyc2VJZDogbGFiLmNvdXJzZUlkLFxuICAgICAgICAgIGdyYWRhYmxlRXhlcmNpc2VzOiBncmFkYWJsZS5sZW5ndGgsXG4gICAgICAgICAgcGFzc2VkRXhlcmNpc2VzOiBwYXNzZWQubGVuZ3RoLFxuICAgICAgICAgIHBlcmNlbnRDb21wbGV0ZSxcbiAgICAgICAgfSxcbiAgICAgIH0pO1xuICAgIH1cblxuICAgIC8vIFBPU1QgL2xhYnMve2lkfS92ZXJpZnkgLSBHcmFkZSBhIHNpbmdsZSBleGVyY2lzZSBvbiB0aGUgbGFiIGluc3RhbmNlIChvd25lciBvbmx5KVxuICAgIGlmIChtZXRob2QgPT09ICdQT1NUJyAmJiBwYXRoUGFyYW1zPy5pZCAmJiBwYXRoLmVuZHNXaXRoKCcvdmVyaWZ5JykpIHtcbiAgICAgIGNvbnN0IGxhYiA9IGF3YWl0IGdldExhYihwYXRoUGFyYW1zLmlkKTtcbiAgICAgIGlmICghbGFiKSByZXR1cm4gcmVzcG9uc2UoNDA0LCB7IGVycm9yOiAnTGFiIG5vdCBmb3VuZCcgfSk7XG5cbiAgICAgIGNvbnN0IGN1cnJlbnRVc2VyID0gYXV0aENvbnRleHQuZW1haWwgfHwgYXV0aENvbnRleHQudXNlcklkO1xuICAgICAgaWYgKGxhYi51c2VySWQgIT09IGN1cnJlbnRVc2VyICYmIGxhYi51c2VyRW1haWwgIT09IGN1cnJlbnRVc2VyKSB7XG4gICAgICAgIHJldHVybiByZXNwb25zZSg0MDMsIHsgZXJyb3I6ICdZb3UgY2FuIG9ubHkgdmVyaWZ5IHlvdXIgb3duIGxhYnMnIH0pO1xuICAgICAgfVxuXG4gICAgICBjb25zdCBib2R5ID0gSlNPTi5wYXJzZShldmVudC5ib2R5IHx8ICd7fScpO1xuICAgICAgY29uc3QgZXhlcmNpc2VJZCA9IGJvZHkuZXhlcmNpc2VJZDtcbiAgICAgIGlmICghZXhlcmNpc2VJZCkge1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoNDAwLCB7IGVycm9yOiAnZXhlcmNpc2VJZCBpcyByZXF1aXJlZCcgfSk7XG4gICAgICB9XG5cbiAgICAgIGlmICghbGFiLmluc3RhbmNlSWQpIHtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDQwMCwgeyBlcnJvcjogJ0xhYiBoYXMgbm8gcnVubmluZyBpbnN0YW5jZSB0byBncmFkZScgfSk7XG4gICAgICB9XG4gICAgICBpZiAobGFiLmluc3RhbmNlU3RhdGUgIT09ICdydW5uaW5nJykge1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoNDAwLCB7IGVycm9yOiBgTGFiIGluc3RhbmNlIG11c3QgYmUgcnVubmluZyB0byB2ZXJpZnkgKGN1cnJlbnQ6ICR7bGFiLmluc3RhbmNlU3RhdGV9KS4gU3RhcnQgdGhlIGxhYiBhbmQgdHJ5IGFnYWluLmAgfSk7XG4gICAgICB9XG5cbiAgICAgIC8vIExvb2sgdXAgdGhlIGV4ZXJjaXNlJ3MgZ3JhZGVyIGZyb20gdGhlIGNvdXJzZSBkZWZpbml0aW9uLlxuICAgICAgY29uc3QgY291cnNlID0gYXdhaXQgZ2V0Q291cnNlKGxhYi5jb3Vyc2VJZCk7XG4gICAgICBpZiAoIWNvdXJzZSkge1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoNDA0LCB7IGVycm9yOiAnQ291cnNlIGZvciB0aGlzIGxhYiB3YXMgbm90IGZvdW5kJyB9KTtcbiAgICAgIH1cbiAgICAgIGNvbnN0IGZvdW5kID0gZmluZEV4ZXJjaXNlKGNvdXJzZSwgZXhlcmNpc2VJZCk7XG4gICAgICBpZiAoIWZvdW5kKSB7XG4gICAgICAgIHJldHVybiByZXNwb25zZSg0MDQsIHsgZXJyb3I6ICdFeGVyY2lzZSBub3QgZm91bmQgaW4gY291cnNlJyB9KTtcbiAgICAgIH1cbiAgICAgIGNvbnN0IHsgbW9kdWxlLCBleGVyY2lzZSB9ID0gZm91bmQ7XG4gICAgICBpZiAoIWV4ZXJjaXNlLnZhbGlkYXRpb24gfHwgZXhlcmNpc2UudmFsaWRhdGlvbi50eXBlICE9PSAnc2NyaXB0JyB8fCAhZXhlcmNpc2UudmFsaWRhdGlvbi5zY3JpcHQ/LnRyaW0oKSkge1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoNDAwLCB7IGVycm9yOiAnVGhpcyBleGVyY2lzZSBoYXMgbm8gdmFsaWRhdGlvbiBzY3JpcHQgY29uZmlndXJlZCcgfSk7XG4gICAgICB9XG5cbiAgICAgIGNvbnN0IG1heFNjb3JlID0gZXhlcmNpc2UudmFsaWRhdGlvbi5wb2ludHMgPz8gMTtcbiAgICAgIGNvbnN0IHRpbWVvdXRTZWNvbmRzID0gTWF0aC5taW4oZXhlcmNpc2UudmFsaWRhdGlvbi50aW1lb3V0U2Vjb25kcyA/PyA2MCwgMzAwKTtcblxuICAgICAgLy8gUnVuIHRoZSBncmFkZXIgb24gdGhlIGluc3RhbmNlIChzYW5kYm94IHJvbGUgaWYgcHJlc2VudCwgZWxzZSBodWIgY3JlZHMpLlxuICAgICAgY29uc3Qgc2FuZGJveCA9IGF3YWl0IGdldFNhbmRib3gobGFiLnNhbmRib3hJZCk7XG4gICAgICBjb25zdCBzc21DbGllbnQgPSBhd2FpdCBnZXRTU01DbGllbnRGb3JTYW5kYm94KHNhbmRib3g/LnJvbGVBcm4pO1xuICAgICAgY29uc3QgZ3JhZGUgPSBhd2FpdCBydW5HcmFkZXJPbkluc3RhbmNlKHNzbUNsaWVudCwgbGFiLmluc3RhbmNlSWQsIGV4ZXJjaXNlLnZhbGlkYXRpb24uc2NyaXB0LCB0aW1lb3V0U2Vjb25kcyk7XG5cbiAgICAgIC8vIFJlY29yZCB0aGUgYXR0ZW1wdCAocHJlc2VydmUgYXR0ZW1wdCBjb3VudCBhY3Jvc3MgcmV0cmllcykuXG4gICAgICBjb25zdCBvd25lciA9IGxhYi51c2VyRW1haWwgfHwgbGFiLnVzZXJJZDtcbiAgICAgIGNvbnN0IGtleSA9IHByb2dyZXNzS2V5Rm9yKGxhYi5jb3Vyc2VJZCwgZXhlcmNpc2VJZCk7XG4gICAgICBjb25zdCBleGlzdGluZyA9IChhd2FpdCBkb2NDbGllbnQuc2VuZChuZXcgR2V0Q29tbWFuZCh7XG4gICAgICAgIFRhYmxlTmFtZTogUFJPR1JFU1NfVEFCTEUsXG4gICAgICAgIEtleTogeyB1c2VySWQ6IG93bmVyLCBwcm9ncmVzc0tleToga2V5IH0sXG4gICAgICB9KSkpLkl0ZW0gYXMgTGFiUHJvZ3Jlc3MgfCB1bmRlZmluZWQ7XG5cbiAgICAgIGNvbnN0IHJlY29yZDogTGFiUHJvZ3Jlc3MgPSB7XG4gICAgICAgIHVzZXJJZDogb3duZXIsXG4gICAgICAgIHByb2dyZXNzS2V5OiBrZXksXG4gICAgICAgIGNvdXJzZUlkOiBsYWIuY291cnNlSWQsXG4gICAgICAgIGNvdXJzZU5hbWU6IGxhYi5jb3Vyc2VOYW1lLFxuICAgICAgICBtb2R1bGVJZDogbW9kdWxlLmlkLFxuICAgICAgICBleGVyY2lzZUlkLFxuICAgICAgICBleGVyY2lzZVRpdGxlOiBleGVyY2lzZS50aXRsZSxcbiAgICAgICAgbGFiSWQ6IGxhYi5pZCxcbiAgICAgICAgc3RhdHVzOiBncmFkZS5wYXNzZWQgPyAncGFzc2VkJyA6ICdmYWlsZWQnLFxuICAgICAgICBzY29yZTogZ3JhZGUucGFzc2VkID8gbWF4U2NvcmUgOiAwLFxuICAgICAgICBtYXhTY29yZSxcbiAgICAgICAgYXR0ZW1wdHM6IChleGlzdGluZz8uYXR0ZW1wdHMgPz8gMCkgKyAxLFxuICAgICAgICBvdXRwdXQ6IChncmFkZS5lcnJvciA/IGAke2dyYWRlLmVycm9yfVxcbmAgOiAnJykgKyBncmFkZS5vdXRwdXQsXG4gICAgICAgIHVzZXJFbWFpbDogbGFiLnVzZXJFbWFpbCB8fCAnJyxcbiAgICAgICAgdmVyaWZpZWRBdDogbmV3IERhdGUoKS50b0lTT1N0cmluZygpLFxuICAgICAgfTtcbiAgICAgIGF3YWl0IHNhdmVQcm9ncmVzcyhyZWNvcmQpO1xuXG4gICAgICAvLyBSZWNvbXB1dGUgb3ZlcmFsbCBjb3Vyc2UgcHJvZ3Jlc3MgZm9yIHRoZSByZXNwb25zZS5cbiAgICAgIGNvbnN0IGFsbFJlY29yZHMgPSBhd2FpdCBnZXRVc2VyUHJvZ3Jlc3Mob3duZXIsIGxhYi5jb3Vyc2VJZCk7XG4gICAgICBjb25zdCBncmFkYWJsZSA9IChjb3Vyc2UubW9kdWxlcyB8fCBbXSlcbiAgICAgICAgLmZsYXRNYXAobSA9PiBtLmV4ZXJjaXNlcyB8fCBbXSlcbiAgICAgICAgLmZpbHRlcihlID0+IGUudmFsaWRhdGlvbiAmJiBlLnZhbGlkYXRpb24udHlwZSA9PT0gJ3NjcmlwdCcpO1xuICAgICAgY29uc3QgcGFzc2VkQ291bnQgPSBhbGxSZWNvcmRzLmZpbHRlcihyID0+IHIuc3RhdHVzID09PSAncGFzc2VkJykubGVuZ3RoO1xuICAgICAgY29uc3QgcGVyY2VudENvbXBsZXRlID0gZ3JhZGFibGUubGVuZ3RoID4gMFxuICAgICAgICA/IE1hdGgucm91bmQoKHBhc3NlZENvdW50IC8gZ3JhZGFibGUubGVuZ3RoKSAqIDEwMClcbiAgICAgICAgOiAwO1xuXG4gICAgICByZXR1cm4gcmVzcG9uc2UoMjAwLCB7XG4gICAgICAgIHBhc3NlZDogZ3JhZGUucGFzc2VkLFxuICAgICAgICBleGl0Q29kZTogZ3JhZGUuZXhpdENvZGUsXG4gICAgICAgIG91dHB1dDogcmVjb3JkLm91dHB1dCxcbiAgICAgICAgZXJyb3I6IGdyYWRlLmVycm9yLFxuICAgICAgICByZWNvcmQsXG4gICAgICAgIHN1bW1hcnk6IHtcbiAgICAgICAgICBjb3Vyc2VJZDogbGFiLmNvdXJzZUlkLFxuICAgICAgICAgIGdyYWRhYmxlRXhlcmNpc2VzOiBncmFkYWJsZS5sZW5ndGgsXG4gICAgICAgICAgcGFzc2VkRXhlcmNpc2VzOiBwYXNzZWRDb3VudCxcbiAgICAgICAgICBwZXJjZW50Q29tcGxldGUsXG4gICAgICAgIH0sXG4gICAgICB9KTtcbiAgICB9XG5cbiAgICAvLyBERUxFVEUgL2xhYnMve2lkfSAtIFRlcm1pbmF0ZSBsYWIgKG93bmVyIG9ubHkpXG4gICAgaWYgKG1ldGhvZCA9PT0gJ0RFTEVURScgJiYgcGF0aFBhcmFtcz8uaWQpIHtcbiAgICAgIGNvbnN0IGxhYiA9IGF3YWl0IGdldExhYihwYXRoUGFyYW1zLmlkKTtcbiAgICAgIGlmICghbGFiKSByZXR1cm4gcmVzcG9uc2UoNDA0LCB7IGVycm9yOiAnTGFiIG5vdCBmb3VuZCcgfSk7XG5cbiAgICAgIC8vIFZlcmlmeSBvd25lcnNoaXAgLSB1c2VyIGNhbiBvbmx5IHRlcm1pbmF0ZSB0aGVpciBvd24gbGFic1xuICAgICAgY29uc3QgY3VycmVudFVzZXIgPSBhdXRoQ29udGV4dC5lbWFpbCB8fCBhdXRoQ29udGV4dC51c2VySWQ7XG4gICAgICBpZiAobGFiLnVzZXJJZCAhPT0gY3VycmVudFVzZXIgJiYgbGFiLnVzZXJFbWFpbCAhPT0gY3VycmVudFVzZXIpIHtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDQwMywgeyBlcnJvcjogJ1lvdSBjYW4gb25seSB0ZXJtaW5hdGUgeW91ciBvd24gbGFicycgfSk7XG4gICAgICB9XG5cbiAgICAgIC8vIFRlcm1pbmF0ZSBFQzIgaWYgZXhpc3RzXG4gICAgICBpZiAobGFiLmluc3RhbmNlSWQpIHtcbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICBjb25zdCBzYW5kYm94ID0gbGFiLnNhbmRib3hJZCA/IGF3YWl0IGdldFNhbmRib3gobGFiLnNhbmRib3hJZCkgOiBudWxsO1xuICAgICAgICAgIC8vIFVzZSBzYW5kYm94IHJvbGUgaWYgYXZhaWxhYmxlLCBvdGhlcndpc2UgdXNlIExhbWJkYSdzIGRlZmF1bHQgY3JlZGVudGlhbHNcbiAgICAgICAgICBjb25zdCBlYzJDbGllbnQgPSBzYW5kYm94Py5yb2xlQXJuIFxuICAgICAgICAgICAgPyBhd2FpdCBnZXRFQzJDbGllbnRGb3JTYW5kYm94KHNhbmRib3gucm9sZUFybilcbiAgICAgICAgICAgIDogbmV3IEVDMkNsaWVudCh7fSk7XG4gICAgICAgICAgYXdhaXQgZWMyQ2xpZW50LnNlbmQobmV3IFRlcm1pbmF0ZUluc3RhbmNlc0NvbW1hbmQoeyBJbnN0YW5jZUlkczogW2xhYi5pbnN0YW5jZUlkXSB9KSk7XG4gICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgIC8vIENvbnRpbnVlIGV2ZW4gaWYgdGVybWluYXRpb24gZmFpbHNcbiAgICAgICAgfVxuICAgICAgfVxuXG4gICAgICBhd2FpdCBkZWxldGVMYWIobGFiLmlkKTtcbiAgICAgIHJldHVybiByZXNwb25zZSgyMDAsIHsgbWVzc2FnZTogJ0xhYiB0ZXJtaW5hdGVkJyB9KTtcbiAgICB9XG5cbiAgICByZXR1cm4gcmVzcG9uc2UoNDA0LCB7IGVycm9yOiAnTm90IGZvdW5kJyB9KTtcblxuICB9IGNhdGNoIChlcnJvcikge1xuICAgIGNvbnNvbGUuZXJyb3IoJ0xhYiBoYW5kbGVyIGVycm9yOicsIGVycm9yKTtcbiAgICByZXR1cm4gcmVzcG9uc2UoNTAwLCB7IGVycm9yOiBlcnJvciBpbnN0YW5jZW9mIEVycm9yID8gZXJyb3IubWVzc2FnZSA6ICdJbnRlcm5hbCBzZXJ2ZXIgZXJyb3InIH0pO1xuICB9XG59XG4iXX0=