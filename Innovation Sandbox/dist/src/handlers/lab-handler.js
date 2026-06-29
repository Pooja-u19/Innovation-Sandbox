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
async function handler(event) {
    const path = event.path;
    const method = event.httpMethod;
    const pathParams = event.pathParameters;
    const queryParams = event.queryStringParameters || {};
    const authContext = (0, auth_utils_1.getAuthContext)(event);
    try {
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
        if (method === 'GET' && pathParams?.id) {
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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibGFiLWhhbmRsZXIuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi9zcmMvaGFuZGxlcnMvbGFiLWhhbmRsZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7Ozs7Ozs7OztHQVdHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQTJOSCwwQkF1U0M7QUEvZkQsOERBQTBEO0FBQzFELHdEQUFtSDtBQUNuSCxvREFBbUU7QUFDbkUsb0RBQXVLO0FBQ3ZLLDZDQUE0RDtBQUU1RCxNQUFNLFlBQVksR0FBRyxJQUFJLGdDQUFjLENBQUMsRUFBRSxDQUFDLENBQUM7QUFDNUMsTUFBTSxTQUFTLEdBQUcscUNBQXNCLENBQUMsSUFBSSxDQUFDLFlBQVksRUFBRTtJQUMxRCxlQUFlLEVBQUU7UUFDZixxQkFBcUIsRUFBRSxJQUFJO0tBQzVCO0NBQ0YsQ0FBQyxDQUFDO0FBQ0gsTUFBTSxTQUFTLEdBQUcsSUFBSSxzQkFBUyxDQUFDLEVBQUUsQ0FBQyxDQUFDO0FBRXBDLE1BQU0sVUFBVSxHQUFHLE9BQU8sQ0FBQyxHQUFHLENBQUMsZUFBZSxJQUFJLGFBQWEsQ0FBQztBQUNoRSxNQUFNLGFBQWEsR0FBRyxPQUFPLENBQUMsR0FBRyxDQUFDLGtCQUFrQixJQUFJLGNBQWMsQ0FBQztBQUV2RSxTQUFTLFFBQVEsQ0FBQyxVQUFrQixFQUFFLElBQWE7SUFDakQsT0FBTztRQUNMLFVBQVU7UUFDVixPQUFPLEVBQUU7WUFDUCxjQUFjLEVBQUUsa0JBQWtCO1lBQ2xDLDZCQUE2QixFQUFFLEdBQUc7U0FDbkM7UUFDRCxJQUFJLEVBQUUsSUFBSSxDQUFDLFNBQVMsQ0FBQyxJQUFJLENBQUM7S0FDM0IsQ0FBQztBQUNKLENBQUM7QUFxQ0QsU0FBUyxVQUFVO0lBQ2pCLE9BQU8sT0FBTyxJQUFJLENBQUMsR0FBRyxFQUFFLElBQUksSUFBSSxDQUFDLE1BQU0sRUFBRSxDQUFDLFFBQVEsQ0FBQyxFQUFFLENBQUMsQ0FBQyxNQUFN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RyxDQUFDO0FBQ0gsQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogTGFtYmRhIGhhbmRsZXIgZm9yIExhYiBFbnZpcm9ubWVudCBtYW5hZ2VtZW50XG4gKiBMYWJzIGFyZSBjcmVhdGVkIHdpdGhpbiB0aGUgdXNlcidzIGFzc2lnbmVkIHNhbmRib3ggZW52aXJvbm1lbnRcbiAqIFxuICogRW5kcG9pbnRzOlxuICogLSBHRVQgL2xhYnMgLSBMaXN0IHVzZXIncyBsYWJzXG4gKiAtIFBPU1QgL2xhYnMgLSBDcmVhdGUgbGFiIGluIHVzZXIncyBzYW5kYm94XG4gKiAtIEdFVCAvbGFicy97aWR9IC0gR2V0IGxhYiBkZXRhaWxzIHdpdGggYWNjZXNzIGluZm9cbiAqIC0gREVMRVRFIC9sYWJzL3tpZH0gLSBUZXJtaW5hdGUgbGFiXG4gKiAtIFBPU1QgL2xhYnMve2lkfS9zdGFydCAtIFN0YXJ0IGxhYiBpbnN0YW5jZVxuICogLSBQT1NUIC9sYWJzL3tpZH0vc3RvcCAtIFN0b3AgbGFiIGluc3RhbmNlXG4gKi9cblxuaW1wb3J0IHsgQVBJR2F0ZXdheVByb3h5RXZlbnQsIEFQSUdhdGV3YXlQcm94eVJlc3VsdCB9IGZyb20gJ2F3cy1sYW1iZGEnO1xuaW1wb3J0IHsgRHluYW1vREJDbGllbnQgfSBmcm9tICdAYXdzLXNkay9jbGllbnQtZHluYW1vZGInO1xuaW1wb3J0IHsgRHluYW1vREJEb2N1bWVudENsaWVudCwgR2V0Q29tbWFuZCwgUHV0Q29tbWFuZCwgRGVsZXRlQ29tbWFuZCwgU2NhbkNvbW1hbmQgfSBmcm9tICdAYXdzLXNkay9saWItZHluYW1vZGInO1xuaW1wb3J0IHsgU1RTQ2xpZW50LCBBc3N1bWVSb2xlQ29tbWFuZCB9IGZyb20gJ0Bhd3Mtc2RrL2NsaWVudC1zdHMnO1xuaW1wb3J0IHsgRUMyQ2xpZW50LCBSdW5JbnN0YW5jZXNDb21tYW5kLCBUZXJtaW5hdGVJbnN0YW5jZXNDb21tYW5kLCBTdGFydEluc3RhbmNlc0NvbW1hbmQsIFN0b3BJbnN0YW5jZXNDb21tYW5kLCBEZXNjcmliZUluc3RhbmNlc0NvbW1hbmQgfSBmcm9tICdAYXdzLXNkay9jbGllbnQtZWMyJztcbmltcG9ydCB7IGdldEF1dGhDb250ZXh0LCByZXF1aXJlQWRtaW4gfSBmcm9tICcuL2F1dGgtdXRpbHMnO1xuXG5jb25zdCBkeW5hbW9DbGllbnQgPSBuZXcgRHluYW1vREJDbGllbnQoe30pO1xuY29uc3QgZG9jQ2xpZW50ID0gRHluYW1vREJEb2N1bWVudENsaWVudC5mcm9tKGR5bmFtb0NsaWVudCwge1xuICBtYXJzaGFsbE9wdGlvbnM6IHtcbiAgICByZW1vdmVVbmRlZmluZWRWYWx1ZXM6IHRydWUsXG4gIH0sXG59KTtcbmNvbnN0IHN0c0NsaWVudCA9IG5ldyBTVFNDbGllbnQoe30pO1xuXG5jb25zdCBMQUJTX1RBQkxFID0gcHJvY2Vzcy5lbnYuTEFCU19UQUJMRV9OQU1FIHx8ICdTYW5kYm94TGFicyc7XG5jb25zdCBTQU5EQk9YX1RBQkxFID0gcHJvY2Vzcy5lbnYuU0FOREJPWF9UQUJMRV9OQU1FIHx8ICdTYW5kYm94U3RhdGUnO1xuXG5mdW5jdGlvbiByZXNwb25zZShzdGF0dXNDb2RlOiBudW1iZXIsIGJvZHk6IHVua25vd24pOiBBUElHYXRld2F5UHJveHlSZXN1bHQge1xuICByZXR1cm4ge1xuICAgIHN0YXR1c0NvZGUsXG4gICAgaGVhZGVyczoge1xuICAgICAgJ0NvbnRlbnQtVHlwZSc6ICdhcHBsaWNhdGlvbi9qc29uJyxcbiAgICAgICdBY2Nlc3MtQ29udHJvbC1BbGxvdy1PcmlnaW4nOiAnKicsXG4gICAgfSxcbiAgICBib2R5OiBKU09OLnN0cmluZ2lmeShib2R5KSxcbiAgfTtcbn1cblxuaW50ZXJmYWNlIExhYiB7XG4gIGlkOiBzdHJpbmc7XG4gIHNhbmRib3hJZDogc3RyaW5nO1xuICBjb3Vyc2VJZDogc3RyaW5nO1xuICBjb3Vyc2VOYW1lOiBzdHJpbmc7XG4gIG1vZHVsZUlkPzogc3RyaW5nO1xuICB1c2VySWQ6IHN0cmluZztcbiAgdXNlckVtYWlsOiBzdHJpbmc7XG4gIGluc3RhbmNlSWQ/OiBzdHJpbmc7XG4gIGluc3RhbmNlU3RhdGU6ICdwZW5kaW5nJyB8ICdydW5uaW5nJyB8ICdzdG9wcGluZycgfCAnc3RvcHBlZCcgfCAndGVybWluYXRlZCcgfCAncHJvdmlzaW9uaW5nJyB8ICdmYWlsZWQnO1xuICBwdWJsaWNJcD86IHN0cmluZztcbiAgcHJpdmF0ZUlwPzogc3RyaW5nO1xuICBzc21TZXNzaW9uVXJsPzogc3RyaW5nO1xuICBjcmVhdGVkQXQ6IHN0cmluZztcbiAgZXhwaXJlc0F0OiBzdHJpbmc7XG4gIGxhc3RBY2Nlc3NlZEF0Pzogc3RyaW5nO1xuICBsYWJDb25maWc6IExhYkNvbmZpZztcbiAgZXJyb3JNZXNzYWdlPzogc3RyaW5nO1xufVxuXG5pbnRlcmZhY2UgTGFiQ29uZmlnIHtcbiAgaW5zdGFuY2VUeXBlOiBzdHJpbmc7XG4gIGFtaUlkOiBzdHJpbmc7XG4gIHNldHVwU2NyaXB0Pzogc3RyaW5nO1xuICB0b29sczogc3RyaW5nW107XG59XG5cbmludGVyZmFjZSBTYW5kYm94IHtcbiAgc2FuZGJveElkOiBzdHJpbmc7XG4gIG93bmVySWQ6IHN0cmluZztcbiAgb3duZXJFbWFpbDogc3RyaW5nO1xuICByb2xlQXJuPzogc3RyaW5nO1xuICBzdGF0dXM6IHN0cmluZztcbn1cblxuZnVuY3Rpb24gZ2VuZXJhdGVJZCgpOiBzdHJpbmcge1xuICByZXR1cm4gYGxhYi0ke0RhdGUubm93KCl9LSR7TWF0aC5yYW5kb20oKS50b1N0cmluZygzNikuc3Vic3RyKDIsIDkpfWA7XG59XG5cbi8vIEdldCBzYW5kYm94IGRldGFpbHMgdG8gdXNlIGl0cyByb2xlXG5hc3luYyBmdW5jdGlvbiBnZXRTYW5kYm94KHNhbmRib3hJZDogc3RyaW5nKTogUHJvbWlzZTxTYW5kYm94IHwgbnVsbD4ge1xuICBjb25zdCByZXN1bHQgPSBhd2FpdCBkb2NDbGllbnQuc2VuZChuZXcgR2V0Q29tbWFuZCh7XG4gICAgVGFibGVOYW1lOiBTQU5EQk9YX1RBQkxFLFxuICAgIEtleTogeyBzYW5kYm94SWQgfSxcbiAgfSkpO1xuICByZXR1cm4gcmVzdWx0Lkl0ZW0gYXMgU2FuZGJveCB8IG51bGw7XG59XG5cbi8vIENyZWF0ZSBFQzIgY2xpZW50IHVzaW5nIHNhbmRib3gncyBJQU0gcm9sZVxuYXN5bmMgZnVuY3Rpb24gZ2V0RUMyQ2xpZW50Rm9yU2FuZGJveChyb2xlQXJuOiBzdHJpbmcpOiBQcm9taXNlPEVDMkNsaWVudD4ge1xuICBjb25zdCBhc3N1bWVSb2xlUmVzdWx0ID0gYXdhaXQgc3RzQ2xpZW50LnNlbmQobmV3IEFzc3VtZVJvbGVDb21tYW5kKHtcbiAgICBSb2xlQXJuOiByb2xlQXJuLFxuICAgIFJvbGVTZXNzaW9uTmFtZTogJ0xhYlByb3Zpc2lvbmluZycsXG4gICAgRHVyYXRpb25TZWNvbmRzOiAzNjAwLFxuICB9KSk7XG5cbiAgY29uc3QgY3JlZGVudGlhbHMgPSBhc3N1bWVSb2xlUmVzdWx0LkNyZWRlbnRpYWxzO1xuICBpZiAoIWNyZWRlbnRpYWxzKSB7XG4gICAgdGhyb3cgbmV3IEVycm9yKCdGYWlsZWQgdG8gYXNzdW1lIHNhbmRib3ggcm9sZScpO1xuICB9XG5cbiAgcmV0dXJuIG5ldyBFQzJDbGllbnQoe1xuICAgIGNyZWRlbnRpYWxzOiB7XG4gICAgICBhY2Nlc3NLZXlJZDogY3JlZGVudGlhbHMuQWNjZXNzS2V5SWQhLFxuICAgICAgc2VjcmV0QWNjZXNzS2V5OiBjcmVkZW50aWFscy5TZWNyZXRBY2Nlc3NLZXkhLFxuICAgICAgc2Vzc2lvblRva2VuOiBjcmVkZW50aWFscy5TZXNzaW9uVG9rZW4sXG4gICAgfSxcbiAgfSk7XG59XG5cbmFzeW5jIGZ1bmN0aW9uIGxpc3RVc2VyTGFicyh1c2VySWQ6IHN0cmluZyk6IFByb21pc2U8TGFiW10+IHtcbiAgY29uc3QgcmVzdWx0ID0gYXdhaXQgZG9jQ2xpZW50LnNlbmQobmV3IFNjYW5Db21tYW5kKHtcbiAgICBUYWJsZU5hbWU6IExBQlNfVEFCTEUsXG4gICAgRmlsdGVyRXhwcmVzc2lvbjogJ3VzZXJJZCA9IDp1c2VySWQnLFxuICAgIEV4cHJlc3Npb25BdHRyaWJ1dGVWYWx1ZXM6IHsgJzp1c2VySWQnOiB1c2VySWQgfSxcbiAgfSkpO1xuICByZXR1cm4gKHJlc3VsdC5JdGVtcyB8fCBbXSkgYXMgTGFiW107XG59XG5cbmFzeW5jIGZ1bmN0aW9uIGdldExhYnNCeVNhbmRib3goc2FuZGJveElkOiBzdHJpbmcpOiBQcm9taXNlPExhYltdPiB7XG4gIGNvbnN0IHJlc3VsdCA9IGF3YWl0IGRvY0NsaWVudC5zZW5kKG5ldyBTY2FuQ29tbWFuZCh7XG4gICAgVGFibGVOYW1lOiBMQUJTX1RBQkxFLFxuICAgIEZpbHRlckV4cHJlc3Npb246ICdzYW5kYm94SWQgPSA6c2FuZGJveElkJyxcbiAgICBFeHByZXNzaW9uQXR0cmlidXRlVmFsdWVzOiB7ICc6c2FuZGJveElkJzogc2FuZGJveElkIH0sXG4gIH0pKTtcbiAgcmV0dXJuIChyZXN1bHQuSXRlbXMgfHwgW10pIGFzIExhYltdO1xufVxuXG5hc3luYyBmdW5jdGlvbiBnZXRMYWIoaWQ6IHN0cmluZyk6IFByb21pc2U8TGFiIHwgbnVsbD4ge1xuICBjb25zdCByZXN1bHQgPSBhd2FpdCBkb2NDbGllbnQuc2VuZChuZXcgR2V0Q29tbWFuZCh7XG4gICAgVGFibGVOYW1lOiBMQUJTX1RBQkxFLFxuICAgIEtleTogeyBpZCB9LFxuICB9KSk7XG4gIHJldHVybiByZXN1bHQuSXRlbSBhcyBMYWIgfCBudWxsO1xufVxuXG5hc3luYyBmdW5jdGlvbiBzYXZlTGFiKGxhYjogTGFiKTogUHJvbWlzZTxMYWI+IHtcbiAgYXdhaXQgZG9jQ2xpZW50LnNlbmQobmV3IFB1dENvbW1hbmQoe1xuICAgIFRhYmxlTmFtZTogTEFCU19UQUJMRSxcbiAgICBJdGVtOiBsYWIsXG4gIH0pKTtcbiAgcmV0dXJuIGxhYjtcbn1cblxuYXN5bmMgZnVuY3Rpb24gZGVsZXRlTGFiKGlkOiBzdHJpbmcpOiBQcm9taXNlPHZvaWQ+IHtcbiAgYXdhaXQgZG9jQ2xpZW50LnNlbmQobmV3IERlbGV0ZUNvbW1hbmQoe1xuICAgIFRhYmxlTmFtZTogTEFCU19UQUJMRSxcbiAgICBLZXk6IHsgaWQgfSxcbiAgfSkpO1xufVxuXG5cbi8vIEFNSSBJRHMgZm9yIEFtYXpvbiBMaW51eCAyMDIzIGJ5IHJlZ2lvblxuY29uc3QgUkVHSU9OX0FNSVM6IFJlY29yZDxzdHJpbmcsIHN0cmluZz4gPSB7XG4gICdhcC1zb3V0aC0xJzogJ2FtaS0wZTM1ZGRhYjA1OTU1Y2Y1NycsIC8vIEFtYXpvbiBMaW51eCAyMDIzIGluIE11bWJhaVxuICAndXMtZWFzdC0xJzogJ2FtaS0wYzU1YjE1OWNiZmFmZTFmMCcsXG4gICd1cy13ZXN0LTInOiAnYW1pLTBjNTViMTU5Y2JmYWZlMWYwJyxcbn07XG5cbi8vIFByb3Zpc2lvbiBFQzIgaW5zdGFuY2UgaW4gdGhlIHVzZXIncyBzYW5kYm94XG5hc3luYyBmdW5jdGlvbiBwcm92aXNpb25MYWJJbnN0YW5jZShsYWI6IExhYiwgZWMyQ2xpZW50OiBFQzJDbGllbnQpOiBQcm9taXNlPHN0cmluZz4ge1xuICBjb25zdCByZWdpb24gPSBwcm9jZXNzLmVudi5BV1NfUkVHSU9OIHx8ICdhcC1zb3V0aC0xJztcbiAgLy8gVXNlIHJlZ2lvbi1zcGVjaWZpYyBBTUksIGlnbm9yZSBvbGQgZGVmYXVsdCBBTUlcbiAgY29uc3Qgb2xkRGVmYXVsdEFtaSA9ICdhbWktMGM1NWIxNTljYmZhZmUxZjAnO1xuICBjb25zdCBjb25maWdBbWkgPSBsYWIubGFiQ29uZmlnLmFtaUlkO1xuICBjb25zdCBhbWlJZCA9IChjb25maWdBbWkgJiYgY29uZmlnQW1pICE9PSBvbGREZWZhdWx0QW1pKSA/IGNvbmZpZ0FtaSA6IChSRUdJT05fQU1JU1tyZWdpb25dIHx8IFJFR0lPTl9BTUlTWydhcC1zb3V0aC0xJ10pO1xuICBcbiAgY29uc3QgdXNlckRhdGFTY3JpcHQgPSBgIyEvYmluL2Jhc2hcbnNldCAtZVxueXVtIHVwZGF0ZSAteVxuIyBJbnN0YWxsIGNvbW1vbiBkZXZlbG9wbWVudCB0b29sc1xueXVtIGluc3RhbGwgLXkgcHl0aG9uMyBweXRob24zLXBpcCBnaXQgZG9ja2VyXG5zeXN0ZW1jdGwgc3RhcnQgZG9ja2VyXG5zeXN0ZW1jdGwgZW5hYmxlIGRvY2tlclxuIyBJbnN0YWxsIFNTTSBhZ2VudCBmb3IgYnJvd3Nlci1iYXNlZCB0ZXJtaW5hbCBhY2Nlc3MgKGFscmVhZHkgaW5zdGFsbGVkIG9uIEFMMjAyMylcbnN5c3RlbWN0bCBlbmFibGUgYW1hem9uLXNzbS1hZ2VudFxuc3lzdGVtY3RsIHN0YXJ0IGFtYXpvbi1zc20tYWdlbnRcbiMgSW5zdGFsbCBsYW5ndWFnZS1zcGVjaWZpYyB0b29scyBiYXNlZCBvbiBjb3Vyc2VcbiR7bGFiLmxhYkNvbmZpZy50b29scy5pbmNsdWRlcygncHl0aG9uJykgPyAncGlwMyBpbnN0YWxsIGp1cHl0ZXIgcGFuZGFzIG51bXB5IG1hdHBsb3RsaWInIDogJyd9XG4ke2xhYi5sYWJDb25maWcudG9vbHMuaW5jbHVkZXMoJ2phdmEnKSA/ICd5dW0gaW5zdGFsbCAteSBqYXZhLTExLWFtYXpvbi1jb3JyZXR0byBqYXZhLTExLWFtYXpvbi1jb3JyZXR0by1kZXZlbCcgOiAnJ31cbiR7bGFiLmxhYkNvbmZpZy50b29scy5pbmNsdWRlcygnbm9kZWpzJykgPyAneXVtIGluc3RhbGwgLXkgbm9kZWpzIG5wbSAmJiBucG0gaW5zdGFsbCAtZyB0eXBlc2NyaXB0IHRzLW5vZGUnIDogJyd9XG4jIEN1c3RvbSBzZXR1cCBzY3JpcHQgZnJvbSBjb3Vyc2VcbiR7bGFiLmxhYkNvbmZpZy5zZXR1cFNjcmlwdCB8fCAnJ31cbmVjaG8gXCJMYWIgJHtsYWIuaWR9IHJlYWR5XCIgPiAvdG1wL2xhYi1yZWFkeVxuYDtcblxuICBjb25zdCBydW5QYXJhbXM6IGFueSA9IHtcbiAgICBJbWFnZUlkOiBhbWlJZCxcbiAgICBJbnN0YW5jZVR5cGU6IGxhYi5sYWJDb25maWcuaW5zdGFuY2VUeXBlIHx8ICd0My5taWNybycsXG4gICAgTWluQ291bnQ6IDEsXG4gICAgTWF4Q291bnQ6IDEsXG4gICAgVXNlckRhdGE6IEJ1ZmZlci5mcm9tKHVzZXJEYXRhU2NyaXB0KS50b1N0cmluZygnYmFzZTY0JyksXG4gICAgVGFnU3BlY2lmaWNhdGlvbnM6IFt7XG4gICAgICBSZXNvdXJjZVR5cGU6ICdpbnN0YW5jZScsXG4gICAgICBUYWdzOiBbXG4gICAgICAgIHsgS2V5OiAnTmFtZScsIFZhbHVlOiBgTGFiLSR7bGFiLmNvdXJzZU5hbWV9LSR7bGFiLmlkLnNsaWNlKC02KX1gIH0sXG4gICAgICAgIHsgS2V5OiAnTGFiSWQnLCBWYWx1ZTogbGFiLmlkIH0sXG4gICAgICAgIHsgS2V5OiAnU2FuZGJveElkJywgVmFsdWU6IGxhYi5zYW5kYm94SWQgfSxcbiAgICAgICAgeyBLZXk6ICdDb3Vyc2VJZCcsIFZhbHVlOiBsYWIuY291cnNlSWQgfSxcbiAgICAgICAgeyBLZXk6ICdVc2VySWQnLCBWYWx1ZTogbGFiLnVzZXJJZCB9LFxuICAgICAgXSxcbiAgICB9XSxcbiAgfTtcblxuICBjb25zdCByZXN1bHQgPSBhd2FpdCBlYzJDbGllbnQuc2VuZChuZXcgUnVuSW5zdGFuY2VzQ29tbWFuZChydW5QYXJhbXMpKTtcbiAgcmV0dXJuIHJlc3VsdC5JbnN0YW5jZXM/LlswXT8uSW5zdGFuY2VJZCB8fCAnJztcbn1cblxuYXN5bmMgZnVuY3Rpb24gZ2V0SW5zdGFuY2VTdGF0dXMoZWMyQ2xpZW50OiBFQzJDbGllbnQsIGluc3RhbmNlSWQ6IHN0cmluZyk6IFByb21pc2U8e1xuICBzdGF0ZTogc3RyaW5nO1xuICBwdWJsaWNJcD86IHN0cmluZztcbiAgcHJpdmF0ZUlwPzogc3RyaW5nO1xufT4ge1xuICB0cnkge1xuICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IGVjMkNsaWVudC5zZW5kKG5ldyBEZXNjcmliZUluc3RhbmNlc0NvbW1hbmQoe1xuICAgICAgSW5zdGFuY2VJZHM6IFtpbnN0YW5jZUlkXSxcbiAgICB9KSk7XG4gICAgY29uc3QgaW5zdGFuY2UgPSByZXN1bHQuUmVzZXJ2YXRpb25zPy5bMF0/Lkluc3RhbmNlcz8uWzBdO1xuICAgIHJldHVybiB7XG4gICAgICBzdGF0ZTogaW5zdGFuY2U/LlN0YXRlPy5OYW1lIHx8ICd1bmtub3duJyxcbiAgICAgIHB1YmxpY0lwOiBpbnN0YW5jZT8uUHVibGljSXBBZGRyZXNzLFxuICAgICAgcHJpdmF0ZUlwOiBpbnN0YW5jZT8uUHJpdmF0ZUlwQWRkcmVzcyxcbiAgICB9O1xuICB9IGNhdGNoIHtcbiAgICByZXR1cm4geyBzdGF0ZTogJ3Vua25vd24nIH07XG4gIH1cbn1cblxuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGhhbmRsZXIoZXZlbnQ6IEFQSUdhdGV3YXlQcm94eUV2ZW50KTogUHJvbWlzZTxBUElHYXRld2F5UHJveHlSZXN1bHQ+IHtcbiAgY29uc3QgcGF0aCA9IGV2ZW50LnBhdGg7XG4gIGNvbnN0IG1ldGhvZCA9IGV2ZW50Lmh0dHBNZXRob2Q7XG4gIGNvbnN0IHBhdGhQYXJhbXMgPSBldmVudC5wYXRoUGFyYW1ldGVycztcbiAgY29uc3QgcXVlcnlQYXJhbXMgPSBldmVudC5xdWVyeVN0cmluZ1BhcmFtZXRlcnMgfHwge307XG4gIGNvbnN0IGF1dGhDb250ZXh0ID0gZ2V0QXV0aENvbnRleHQoZXZlbnQpO1xuXG4gIHRyeSB7XG4gICAgLy8gR0VUIC9sYWJzIC0gTGlzdCB1c2VyJ3MgbGFicyBvciBhbGwgbGFicyAoYWRtaW4pXG4gICAgaWYgKG1ldGhvZCA9PT0gJ0dFVCcgJiYgcGF0aCA9PT0gJy9sYWJzJykge1xuICAgICAgY29uc3Qgc2FuZGJveElkID0gcXVlcnlQYXJhbXMuc2FuZGJveElkO1xuICAgICAgY29uc3QgYWxsID0gcXVlcnlQYXJhbXMuYWxsO1xuICAgICAgXG4gICAgICAvLyBBZG1pbjogbGlzdCBhbGwgbGFicyAocmVxdWlyZXMgYWRtaW4pXG4gICAgICBpZiAoYWxsID09PSAndHJ1ZScpIHtcbiAgICAgICAgY29uc3QgYWRtaW5DaGVjayA9IHJlcXVpcmVBZG1pbihldmVudCk7XG4gICAgICAgIGlmICghYWRtaW5DaGVjay5hdXRob3JpemVkKSB7XG4gICAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDQwMywgeyBlcnJvcjogYWRtaW5DaGVjay5lcnJvciB9KTtcbiAgICAgICAgfVxuICAgICAgICBjb25zdCByZXN1bHQgPSBhd2FpdCBkb2NDbGllbnQuc2VuZChuZXcgU2NhbkNvbW1hbmQoe1xuICAgICAgICAgIFRhYmxlTmFtZTogTEFCU19UQUJMRSxcbiAgICAgICAgfSkpO1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoMjAwLCB7IGxhYnM6IHJlc3VsdC5JdGVtcyB8fCBbXSB9KTtcbiAgICAgIH1cbiAgICAgIFxuICAgICAgaWYgKHNhbmRib3hJZCkge1xuICAgICAgICBjb25zdCBsYWJzID0gYXdhaXQgZ2V0TGFic0J5U2FuZGJveChzYW5kYm94SWQpO1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoMjAwLCB7IGxhYnMgfSk7XG4gICAgICB9XG4gICAgICBcbiAgICAgIC8vIFVzZSBhdXRoZW50aWNhdGVkIHVzZXIncyBJRFxuICAgICAgaWYgKGF1dGhDb250ZXh0LmVtYWlsKSB7XG4gICAgICAgIGNvbnN0IGxhYnMgPSBhd2FpdCBsaXN0VXNlckxhYnMoYXV0aENvbnRleHQuZW1haWwpO1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoMjAwLCB7IGxhYnMgfSk7XG4gICAgICB9XG4gICAgICByZXR1cm4gcmVzcG9uc2UoNDAwLCB7IGVycm9yOiAnQ291bGQgbm90IGRldGVybWluZSB1c2VyIGlkZW50aXR5JyB9KTtcbiAgICB9XG5cbiAgICAvLyBQT1NUIC9sYWJzIC0gQ3JlYXRlIGEgbmV3IGxhYiBpbiB1c2VyJ3Mgc2FuZGJveFxuICAgIGlmIChtZXRob2QgPT09ICdQT1NUJyAmJiBwYXRoID09PSAnL2xhYnMnKSB7XG4gICAgICBjb25zdCBib2R5ID0gSlNPTi5wYXJzZShldmVudC5ib2R5IHx8ICd7fScpO1xuICAgICAgXG4gICAgICBpZiAoIWJvZHkuc2FuZGJveElkIHx8ICFib2R5LmNvdXJzZUlkIHx8ICFib2R5LnVzZXJJZCkge1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoNDAwLCB7IGVycm9yOiAnc2FuZGJveElkLCBjb3Vyc2VJZCwgYW5kIHVzZXJJZCBhcmUgcmVxdWlyZWQnIH0pO1xuICAgICAgfVxuXG4gICAgICAvLyBHZXQgc2FuZGJveCB0byB2ZXJpZnkgb3duZXJzaGlwIGFuZCBnZXQgcm9sZVxuICAgICAgY29uc3Qgc2FuZGJveCA9IGF3YWl0IGdldFNhbmRib3goYm9keS5zYW5kYm94SWQpO1xuICAgICAgaWYgKCFzYW5kYm94KSB7XG4gICAgICAgIHJldHVybiByZXNwb25zZSg0MDQsIHsgZXJyb3I6ICdTYW5kYm94IG5vdCBmb3VuZCcgfSk7XG4gICAgICB9XG4gICAgICBpZiAoc2FuZGJveC5vd25lcklkICE9PSBib2R5LnVzZXJJZCAmJiBzYW5kYm94Lm93bmVyRW1haWwgIT09IGJvZHkudXNlckVtYWlsKSB7XG4gICAgICAgIHJldHVybiByZXNwb25zZSg0MDMsIHsgZXJyb3I6ICdOb3QgYXV0aG9yaXplZCB0byBjcmVhdGUgbGFiIGluIHRoaXMgc2FuZGJveCcgfSk7XG4gICAgICB9XG4gICAgICBpZiAoc2FuZGJveC5zdGF0dXMgIT09ICdBQ1RJVkUnKSB7XG4gICAgICAgIHJldHVybiByZXNwb25zZSg0MDAsIHsgZXJyb3I6ICdTYW5kYm94IGlzIG5vdCBhY3RpdmUnIH0pO1xuICAgICAgfVxuICAgICAgLy8gTm90ZTogcm9sZUFybiBpcyBvcHRpb25hbCBmb3IgZGVtbyAtIGxhYnMgd2lsbCBiZSBjcmVhdGVkIGJ1dCBFQzIgd29uJ3QgYmUgcHJvdmlzaW9uZWRcbiAgICAgIGNvbnN0IGhhc1JvbGUgPSAhIXNhbmRib3gucm9sZUFybjtcblxuICAgICAgY29uc3Qgbm93ID0gbmV3IERhdGUoKTtcbiAgICAgIGNvbnN0IGV4cGlyZXNBdCA9IG5ldyBEYXRlKG5vdy5nZXRUaW1lKCkgKyA0ICogNjAgKiA2MCAqIDEwMDApOyAvLyA0IGhvdXJzXG5cbiAgICAgIGNvbnN0IGxhYjogTGFiID0ge1xuICAgICAgICBpZDogZ2VuZXJhdGVJZCgpLFxuICAgICAgICBzYW5kYm94SWQ6IGJvZHkuc2FuZGJveElkLFxuICAgICAgICBjb3Vyc2VJZDogYm9keS5jb3Vyc2VJZCxcbiAgICAgICAgY291cnNlTmFtZTogYm9keS5jb3Vyc2VOYW1lIHx8ICdMYWInLFxuICAgICAgICBtb2R1bGVJZDogYm9keS5tb2R1bGVJZCxcbiAgICAgICAgdXNlcklkOiBib2R5LnVzZXJJZCxcbiAgICAgICAgdXNlckVtYWlsOiBib2R5LnVzZXJFbWFpbCB8fCAnJyxcbiAgICAgICAgaW5zdGFuY2VTdGF0ZTogJ3Byb3Zpc2lvbmluZycsXG4gICAgICAgIGNyZWF0ZWRBdDogbm93LnRvSVNPU3RyaW5nKCksXG4gICAgICAgIGV4cGlyZXNBdDogZXhwaXJlc0F0LnRvSVNPU3RyaW5nKCksXG4gICAgICAgIGxhYkNvbmZpZzoge1xuICAgICAgICAgIGluc3RhbmNlVHlwZTogYm9keS5pbnN0YW5jZVR5cGUgfHwgJ3QzLm1pY3JvJyxcbiAgICAgICAgICBhbWlJZDogYm9keS5hbWlJZCB8fCBSRUdJT05fQU1JU1twcm9jZXNzLmVudi5BV1NfUkVHSU9OIHx8ICdhcC1zb3V0aC0xJ10gfHwgJ2FtaS0wZTM1ZGRhYjA1OTU1Y2Y1NycsXG4gICAgICAgICAgc2V0dXBTY3JpcHQ6IGJvZHkuc2V0dXBTY3JpcHQsXG4gICAgICAgICAgdG9vbHM6IGJvZHkudG9vbHMgfHwgWydweXRob24nXSxcbiAgICAgICAgfSxcbiAgICAgIH07XG5cbiAgICAgIC8vIFNhdmUgbGFiIGZpcnN0XG4gICAgICBhd2FpdCBzYXZlTGFiKGxhYik7XG5cbiAgICAgIC8vIFByb3Zpc2lvbiBFQzIgLSB1c2Ugc2FuZGJveCByb2xlIGlmIGF2YWlsYWJsZSwgb3RoZXJ3aXNlIHVzZSBMYW1iZGEncyByb2xlIChjdXJyZW50IGFjY291bnQpXG4gICAgICB0cnkge1xuICAgICAgICBsZXQgZWMyQ2xpZW50OiBFQzJDbGllbnQ7XG4gICAgICAgIGlmIChoYXNSb2xlICYmIHNhbmRib3gucm9sZUFybikge1xuICAgICAgICAgIGVjMkNsaWVudCA9IGF3YWl0IGdldEVDMkNsaWVudEZvclNhbmRib3goc2FuZGJveC5yb2xlQXJuKTtcbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAvLyBVc2UgTGFtYmRhJ3MgZGVmYXVsdCBjcmVkZW50aWFscyAoY3VycmVudCBhY2NvdW50KVxuICAgICAgICAgIGVjMkNsaWVudCA9IG5ldyBFQzJDbGllbnQoe30pO1xuICAgICAgICB9XG4gICAgICAgIFxuICAgICAgICBjb25zdCBpbnN0YW5jZUlkID0gYXdhaXQgcHJvdmlzaW9uTGFiSW5zdGFuY2UobGFiLCBlYzJDbGllbnQpO1xuICAgICAgICBsYWIuaW5zdGFuY2VJZCA9IGluc3RhbmNlSWQ7XG4gICAgICAgIGxhYi5pbnN0YW5jZVN0YXRlID0gJ3BlbmRpbmcnO1xuICAgICAgICBhd2FpdCBzYXZlTGFiKGxhYik7XG4gICAgICB9IGNhdGNoIChlcnIpIHtcbiAgICAgICAgbGFiLmluc3RhbmNlU3RhdGUgPSAnZmFpbGVkJztcbiAgICAgICAgbGFiLmVycm9yTWVzc2FnZSA9IGVyciBpbnN0YW5jZW9mIEVycm9yID8gZXJyLm1lc3NhZ2UgOiAnRmFpbGVkIHRvIHByb3Zpc2lvbic7XG4gICAgICAgIGF3YWl0IHNhdmVMYWIobGFiKTtcbiAgICAgIH1cblxuICAgICAgcmV0dXJuIHJlc3BvbnNlKDIwMSwgeyBtZXNzYWdlOiAnTGFiIGNyZWF0ZWQnLCBsYWIgfSk7XG4gICAgfVxuXG4gICAgLy8gR0VUIC9sYWJzL3tpZH0gLSBHZXQgbGFiIGRldGFpbHNcbiAgICBpZiAobWV0aG9kID09PSAnR0VUJyAmJiBwYXRoUGFyYW1zPy5pZCkge1xuICAgICAgY29uc3QgbGFiID0gYXdhaXQgZ2V0TGFiKHBhdGhQYXJhbXMuaWQpO1xuICAgICAgaWYgKCFsYWIpIHtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDQwNCwgeyBlcnJvcjogJ0xhYiBub3QgZm91bmQnIH0pO1xuICAgICAgfVxuXG4gICAgICAvLyBVcGRhdGUgaW5zdGFuY2Ugc3RhdHVzIGlmIHdlIGhhdmUgYW4gaW5zdGFuY2VcbiAgICAgIGlmIChsYWIuaW5zdGFuY2VJZCkge1xuICAgICAgICB0cnkge1xuICAgICAgICAgIGNvbnN0IHNhbmRib3ggPSBsYWIuc2FuZGJveElkID8gYXdhaXQgZ2V0U2FuZGJveChsYWIuc2FuZGJveElkKSA6IG51bGw7XG4gICAgICAgICAgLy8gVXNlIHNhbmRib3ggcm9sZSBpZiBhdmFpbGFibGUsIG90aGVyd2lzZSB1c2UgTGFtYmRhJ3MgZGVmYXVsdCBjcmVkZW50aWFsc1xuICAgICAgICAgIGNvbnN0IGVjMkNsaWVudCA9IHNhbmRib3g/LnJvbGVBcm4gXG4gICAgICAgICAgICA/IGF3YWl0IGdldEVDMkNsaWVudEZvclNhbmRib3goc2FuZGJveC5yb2xlQXJuKVxuICAgICAgICAgICAgOiBuZXcgRUMyQ2xpZW50KHt9KTtcbiAgICAgICAgICBcbiAgICAgICAgICBjb25zdCBzdGF0dXMgPSBhd2FpdCBnZXRJbnN0YW5jZVN0YXR1cyhlYzJDbGllbnQsIGxhYi5pbnN0YW5jZUlkKTtcbiAgICAgICAgICBsYWIuaW5zdGFuY2VTdGF0ZSA9IHN0YXR1cy5zdGF0ZSBhcyBMYWJbJ2luc3RhbmNlU3RhdGUnXTtcbiAgICAgICAgICBsYWIucHVibGljSXAgPSBzdGF0dXMucHVibGljSXA7XG4gICAgICAgICAgbGFiLnByaXZhdGVJcCA9IHN0YXR1cy5wcml2YXRlSXA7XG4gICAgICAgICAgXG4gICAgICAgICAgLy8gR2VuZXJhdGUgU1NNIHNlc3Npb24gVVJMIGZvciBicm93c2VyIHRlcm1pbmFsXG4gICAgICAgICAgaWYgKHN0YXR1cy5zdGF0ZSA9PT0gJ3J1bm5pbmcnKSB7XG4gICAgICAgICAgICBjb25zdCByZWdpb24gPSBwcm9jZXNzLmVudi5BV1NfUkVHSU9OIHx8ICd1cy1lYXN0LTEnO1xuICAgICAgICAgICAgbGFiLnNzbVNlc3Npb25VcmwgPSBgaHR0cHM6Ly8ke3JlZ2lvbn0uY29uc29sZS5hd3MuYW1hem9uLmNvbS9zeXN0ZW1zLW1hbmFnZXIvc2Vzc2lvbi1tYW5hZ2VyLyR7bGFiLmluc3RhbmNlSWR9P3JlZ2lvbj0ke3JlZ2lvbn1gO1xuICAgICAgICAgIH1cbiAgICAgICAgICBcbiAgICAgICAgICBhd2FpdCBzYXZlTGFiKGxhYik7XG4gICAgICAgIH0gY2F0Y2ggKGVycikge1xuICAgICAgICAgIGNvbnNvbGUubG9nKCdTdGF0dXMgdXBkYXRlIGVycm9yOicsIGVycik7XG4gICAgICAgICAgLy8gSWdub3JlIHN0YXR1cyB1cGRhdGUgZXJyb3JzXG4gICAgICAgIH1cbiAgICAgIH1cblxuICAgICAgcmV0dXJuIHJlc3BvbnNlKDIwMCwgeyBsYWIgfSk7XG4gICAgfVxuXG4gICAgLy8gUE9TVCAvbGFicy97aWR9L3N0YXJ0IC0gU3RhcnQgbGFiIGluc3RhbmNlIChvd25lciBvbmx5KVxuICAgIGlmIChtZXRob2QgPT09ICdQT1NUJyAmJiBwYXRoUGFyYW1zPy5pZCAmJiBwYXRoLmVuZHNXaXRoKCcvc3RhcnQnKSkge1xuICAgICAgY29uc3QgbGFiID0gYXdhaXQgZ2V0TGFiKHBhdGhQYXJhbXMuaWQpO1xuICAgICAgaWYgKCFsYWIpIHJldHVybiByZXNwb25zZSg0MDQsIHsgZXJyb3I6ICdMYWIgbm90IGZvdW5kJyB9KTtcbiAgICAgIFxuICAgICAgLy8gVmVyaWZ5IG93bmVyc2hpcCAtIHVzZXIgY2FuIG9ubHkgc3RhcnQgdGhlaXIgb3duIGxhYnNcbiAgICAgIGNvbnN0IGN1cnJlbnRVc2VyID0gYXV0aENvbnRleHQuZW1haWwgfHwgYXV0aENvbnRleHQudXNlcklkO1xuICAgICAgaWYgKGxhYi51c2VySWQgIT09IGN1cnJlbnRVc2VyICYmIGxhYi51c2VyRW1haWwgIT09IGN1cnJlbnRVc2VyKSB7XG4gICAgICAgIHJldHVybiByZXNwb25zZSg0MDMsIHsgZXJyb3I6ICdZb3UgY2FuIG9ubHkgc3RhcnQgeW91ciBvd24gbGFicycgfSk7XG4gICAgICB9XG4gICAgICBcbiAgICAgIGlmICghbGFiLmluc3RhbmNlSWQpIHJldHVybiByZXNwb25zZSg0MDAsIHsgZXJyb3I6ICdMYWIgaGFzIG5vIGluc3RhbmNlJyB9KTtcblxuICAgICAgY29uc3Qgc2FuZGJveCA9IGF3YWl0IGdldFNhbmRib3gobGFiLnNhbmRib3hJZCk7XG4gICAgICAvLyBVc2Ugc2FuZGJveCByb2xlIGlmIGF2YWlsYWJsZSwgb3RoZXJ3aXNlIHVzZSBMYW1iZGEncyBkZWZhdWx0IGNyZWRlbnRpYWxzXG4gICAgICBjb25zdCBlYzJDbGllbnQgPSBzYW5kYm94Py5yb2xlQXJuIFxuICAgICAgICA/IGF3YWl0IGdldEVDMkNsaWVudEZvclNhbmRib3goc2FuZGJveC5yb2xlQXJuKVxuICAgICAgICA6IG5ldyBFQzJDbGllbnQoe30pO1xuXG4gICAgICBhd2FpdCBlYzJDbGllbnQuc2VuZChuZXcgU3RhcnRJbnN0YW5jZXNDb21tYW5kKHsgSW5zdGFuY2VJZHM6IFtsYWIuaW5zdGFuY2VJZF0gfSkpO1xuICAgICAgXG4gICAgICBsYWIuaW5zdGFuY2VTdGF0ZSA9ICdwZW5kaW5nJztcbiAgICAgIGF3YWl0IHNhdmVMYWIobGFiKTtcblxuICAgICAgcmV0dXJuIHJlc3BvbnNlKDIwMCwgeyBtZXNzYWdlOiAnTGFiIHN0YXJ0aW5nJywgbGFiIH0pO1xuICAgIH1cblxuICAgIC8vIFBPU1QgL2xhYnMve2lkfS9zdG9wIC0gU3RvcCBsYWIgaW5zdGFuY2UgKG93bmVyIG9ubHkpXG4gICAgaWYgKG1ldGhvZCA9PT0gJ1BPU1QnICYmIHBhdGhQYXJhbXM/LmlkICYmIHBhdGguZW5kc1dpdGgoJy9zdG9wJykpIHtcbiAgICAgIGNvbnN0IGxhYiA9IGF3YWl0IGdldExhYihwYXRoUGFyYW1zLmlkKTtcbiAgICAgIGlmICghbGFiKSByZXR1cm4gcmVzcG9uc2UoNDA0LCB7IGVycm9yOiAnTGFiIG5vdCBmb3VuZCcgfSk7XG4gICAgICBcbiAgICAgIC8vIFZlcmlmeSBvd25lcnNoaXAgLSB1c2VyIGNhbiBvbmx5IHN0b3AgdGhlaXIgb3duIGxhYnNcbiAgICAgIGNvbnN0IGN1cnJlbnRVc2VyID0gYXV0aENvbnRleHQuZW1haWwgfHwgYXV0aENvbnRleHQudXNlcklkO1xuICAgICAgaWYgKGxhYi51c2VySWQgIT09IGN1cnJlbnRVc2VyICYmIGxhYi51c2VyRW1haWwgIT09IGN1cnJlbnRVc2VyKSB7XG4gICAgICAgIHJldHVybiByZXNwb25zZSg0MDMsIHsgZXJyb3I6ICdZb3UgY2FuIG9ubHkgc3RvcCB5b3VyIG93biBsYWJzJyB9KTtcbiAgICAgIH1cbiAgICAgIFxuICAgICAgaWYgKCFsYWIuaW5zdGFuY2VJZCkgcmV0dXJuIHJlc3BvbnNlKDQwMCwgeyBlcnJvcjogJ0xhYiBoYXMgbm8gaW5zdGFuY2UnIH0pO1xuXG4gICAgICBjb25zdCBzYW5kYm94ID0gYXdhaXQgZ2V0U2FuZGJveChsYWIuc2FuZGJveElkKTtcbiAgICAgIC8vIFVzZSBzYW5kYm94IHJvbGUgaWYgYXZhaWxhYmxlLCBvdGhlcndpc2UgdXNlIExhbWJkYSdzIGRlZmF1bHQgY3JlZGVudGlhbHNcbiAgICAgIGNvbnN0IGVjMkNsaWVudCA9IHNhbmRib3g/LnJvbGVBcm4gXG4gICAgICAgID8gYXdhaXQgZ2V0RUMyQ2xpZW50Rm9yU2FuZGJveChzYW5kYm94LnJvbGVBcm4pXG4gICAgICAgIDogbmV3IEVDMkNsaWVudCh7fSk7XG5cbiAgICAgIGF3YWl0IGVjMkNsaWVudC5zZW5kKG5ldyBTdG9wSW5zdGFuY2VzQ29tbWFuZCh7IEluc3RhbmNlSWRzOiBbbGFiLmluc3RhbmNlSWRdIH0pKTtcbiAgICAgIFxuICAgICAgbGFiLmluc3RhbmNlU3RhdGUgPSAnc3RvcHBpbmcnO1xuICAgICAgYXdhaXQgc2F2ZUxhYihsYWIpO1xuXG4gICAgICByZXR1cm4gcmVzcG9uc2UoMjAwLCB7IG1lc3NhZ2U6ICdMYWIgc3RvcHBpbmcnLCBsYWIgfSk7XG4gICAgfVxuXG4gICAgLy8gUE9TVCAvbGFicy97aWR9L3doaXRlbGlzdCAtIFdoaXRlbGlzdCBJUCBmb3IgU1NIIGFjY2VzcyAob3duZXIgb25seSlcbiAgICBpZiAobWV0aG9kID09PSAnUE9TVCcgJiYgcGF0aFBhcmFtcz8uaWQgJiYgcGF0aC5lbmRzV2l0aCgnL3doaXRlbGlzdCcpKSB7XG4gICAgICBjb25zdCBsYWIgPSBhd2FpdCBnZXRMYWIocGF0aFBhcmFtcy5pZCk7XG4gICAgICBpZiAoIWxhYikgcmV0dXJuIHJlc3BvbnNlKDQwNCwgeyBlcnJvcjogJ0xhYiBub3QgZm91bmQnIH0pO1xuICAgICAgXG4gICAgICAvLyBWZXJpZnkgb3duZXJzaGlwIC0gdXNlciBjYW4gb25seSB3aGl0ZWxpc3QgSVBzIGZvciB0aGVpciBvd24gbGFic1xuICAgICAgY29uc3QgY3VycmVudFVzZXIgPSBhdXRoQ29udGV4dC5lbWFpbCB8fCBhdXRoQ29udGV4dC51c2VySWQ7XG4gICAgICBpZiAobGFiLnVzZXJJZCAhPT0gY3VycmVudFVzZXIgJiYgbGFiLnVzZXJFbWFpbCAhPT0gY3VycmVudFVzZXIpIHtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDQwMywgeyBlcnJvcjogJ1lvdSBjYW4gb25seSB3aGl0ZWxpc3QgSVBzIGZvciB5b3VyIG93biBsYWJzJyB9KTtcbiAgICAgIH1cblxuICAgICAgY29uc3QgYm9keSA9IEpTT04ucGFyc2UoZXZlbnQuYm9keSB8fCAne30nKTtcbiAgICAgIGNvbnN0IGlwQWRkcmVzcyA9IGJvZHkuaXBBZGRyZXNzO1xuICAgICAgXG4gICAgICBpZiAoIWlwQWRkcmVzcyB8fCAhaXBBZGRyZXNzLm1hdGNoKC9eXFxkezEsM31cXC5cXGR7MSwzfVxcLlxcZHsxLDN9XFwuXFxkezEsM30kLykpIHtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDQwMCwgeyBlcnJvcjogJ1ZhbGlkIElQIGFkZHJlc3MgcmVxdWlyZWQnIH0pO1xuICAgICAgfVxuXG4gICAgICAvLyBJbiBkZW1vIG1vZGUsIGp1c3QgYWNrbm93bGVkZ2UgdGhlIHJlcXVlc3RcbiAgICAgIGlmICghbGFiLmluc3RhbmNlSWQpIHtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDIwMCwgeyBcbiAgICAgICAgICBtZXNzYWdlOiBgSVAgJHtpcEFkZHJlc3N9IHdoaXRlbGlzdGVkIGZvciBTU0ggYWNjZXNzIChkZW1vIG1vZGUpYCxcbiAgICAgICAgICBpcEFkZHJlc3MsXG4gICAgICAgIH0pO1xuICAgICAgfVxuXG4gICAgICAvLyBGb3IgcmVhbCBpbnN0YW5jZXMsIGFkZCBzZWN1cml0eSBncm91cCBydWxlXG4gICAgICBjb25zdCBzYW5kYm94ID0gYXdhaXQgZ2V0U2FuZGJveChsYWIuc2FuZGJveElkKTtcbiAgICAgIGlmIChzYW5kYm94Py5yb2xlQXJuKSB7XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgY29uc3QgZWMyQ2xpZW50ID0gYXdhaXQgZ2V0RUMyQ2xpZW50Rm9yU2FuZGJveChzYW5kYm94LnJvbGVBcm4pO1xuICAgICAgICAgIC8vIEdldCBpbnN0YW5jZSBzZWN1cml0eSBncm91cHMgYW5kIGFkZCBTU0ggcnVsZVxuICAgICAgICAgIGNvbnN0IGRlc2NyaWJlUmVzdWx0ID0gYXdhaXQgZWMyQ2xpZW50LnNlbmQobmV3IERlc2NyaWJlSW5zdGFuY2VzQ29tbWFuZCh7XG4gICAgICAgICAgICBJbnN0YW5jZUlkczogW2xhYi5pbnN0YW5jZUlkXSxcbiAgICAgICAgICB9KSk7XG4gICAgICAgICAgY29uc3Qgc2VjdXJpdHlHcm91cHMgPSBkZXNjcmliZVJlc3VsdC5SZXNlcnZhdGlvbnM/LlswXT8uSW5zdGFuY2VzPy5bMF0/LlNlY3VyaXR5R3JvdXBzO1xuICAgICAgICAgIFxuICAgICAgICAgIGlmIChzZWN1cml0eUdyb3VwcyAmJiBzZWN1cml0eUdyb3Vwcy5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgICBjb25zdCB7IEF1dGhvcml6ZVNlY3VyaXR5R3JvdXBJbmdyZXNzQ29tbWFuZCB9ID0gYXdhaXQgaW1wb3J0KCdAYXdzLXNkay9jbGllbnQtZWMyJyk7XG4gICAgICAgICAgICBhd2FpdCBlYzJDbGllbnQuc2VuZChuZXcgQXV0aG9yaXplU2VjdXJpdHlHcm91cEluZ3Jlc3NDb21tYW5kKHtcbiAgICAgICAgICAgICAgR3JvdXBJZDogc2VjdXJpdHlHcm91cHNbMF0uR3JvdXBJZCxcbiAgICAgICAgICAgICAgSXBQZXJtaXNzaW9uczogW3tcbiAgICAgICAgICAgICAgICBJcFByb3RvY29sOiAndGNwJyxcbiAgICAgICAgICAgICAgICBGcm9tUG9ydDogMjIsXG4gICAgICAgICAgICAgICAgVG9Qb3J0OiAyMixcbiAgICAgICAgICAgICAgICBJcFJhbmdlczogW3sgQ2lkcklwOiBgJHtpcEFkZHJlc3N9LzMyYCwgRGVzY3JpcHRpb246IGBTU0ggYWNjZXNzIGZvciAke2xhYi51c2VySWR9YCB9XSxcbiAgICAgICAgICAgICAgfV0sXG4gICAgICAgICAgICB9KSk7XG4gICAgICAgICAgfVxuICAgICAgICB9IGNhdGNoIChlcnIpIHtcbiAgICAgICAgICAvLyBNYXkgZmFpbCBpZiBydWxlIGFscmVhZHkgZXhpc3RzIC0gdGhhdCdzIG9rXG4gICAgICAgICAgY29uc29sZS5sb2coJ1NlY3VyaXR5IGdyb3VwIHVwZGF0ZTonLCBlcnIpO1xuICAgICAgICB9XG4gICAgICB9XG5cbiAgICAgIHJldHVybiByZXNwb25zZSgyMDAsIHsgXG4gICAgICAgIG1lc3NhZ2U6IGBJUCAke2lwQWRkcmVzc30gd2hpdGVsaXN0ZWQgZm9yIFNTSCBhY2Nlc3NgLFxuICAgICAgICBpcEFkZHJlc3MsXG4gICAgICB9KTtcbiAgICB9XG5cbiAgICAvLyBERUxFVEUgL2xhYnMve2lkfSAtIFRlcm1pbmF0ZSBsYWIgKG93bmVyIG9ubHkpXG4gICAgaWYgKG1ldGhvZCA9PT0gJ0RFTEVURScgJiYgcGF0aFBhcmFtcz8uaWQpIHtcbiAgICAgIGNvbnN0IGxhYiA9IGF3YWl0IGdldExhYihwYXRoUGFyYW1zLmlkKTtcbiAgICAgIGlmICghbGFiKSByZXR1cm4gcmVzcG9uc2UoNDA0LCB7IGVycm9yOiAnTGFiIG5vdCBmb3VuZCcgfSk7XG5cbiAgICAgIC8vIFZlcmlmeSBvd25lcnNoaXAgLSB1c2VyIGNhbiBvbmx5IHRlcm1pbmF0ZSB0aGVpciBvd24gbGFic1xuICAgICAgY29uc3QgY3VycmVudFVzZXIgPSBhdXRoQ29udGV4dC5lbWFpbCB8fCBhdXRoQ29udGV4dC51c2VySWQ7XG4gICAgICBpZiAobGFiLnVzZXJJZCAhPT0gY3VycmVudFVzZXIgJiYgbGFiLnVzZXJFbWFpbCAhPT0gY3VycmVudFVzZXIpIHtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDQwMywgeyBlcnJvcjogJ1lvdSBjYW4gb25seSB0ZXJtaW5hdGUgeW91ciBvd24gbGFicycgfSk7XG4gICAgICB9XG5cbiAgICAgIC8vIFRlcm1pbmF0ZSBFQzIgaWYgZXhpc3RzXG4gICAgICBpZiAobGFiLmluc3RhbmNlSWQpIHtcbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICBjb25zdCBzYW5kYm94ID0gbGFiLnNhbmRib3hJZCA/IGF3YWl0IGdldFNhbmRib3gobGFiLnNhbmRib3hJZCkgOiBudWxsO1xuICAgICAgICAgIC8vIFVzZSBzYW5kYm94IHJvbGUgaWYgYXZhaWxhYmxlLCBvdGhlcndpc2UgdXNlIExhbWJkYSdzIGRlZmF1bHQgY3JlZGVudGlhbHNcbiAgICAgICAgICBjb25zdCBlYzJDbGllbnQgPSBzYW5kYm94Py5yb2xlQXJuIFxuICAgICAgICAgICAgPyBhd2FpdCBnZXRFQzJDbGllbnRGb3JTYW5kYm94KHNhbmRib3gucm9sZUFybilcbiAgICAgICAgICAgIDogbmV3IEVDMkNsaWVudCh7fSk7XG4gICAgICAgICAgYXdhaXQgZWMyQ2xpZW50LnNlbmQobmV3IFRlcm1pbmF0ZUluc3RhbmNlc0NvbW1hbmQoeyBJbnN0YW5jZUlkczogW2xhYi5pbnN0YW5jZUlkXSB9KSk7XG4gICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgIC8vIENvbnRpbnVlIGV2ZW4gaWYgdGVybWluYXRpb24gZmFpbHNcbiAgICAgICAgfVxuICAgICAgfVxuXG4gICAgICBhd2FpdCBkZWxldGVMYWIobGFiLmlkKTtcbiAgICAgIHJldHVybiByZXNwb25zZSgyMDAsIHsgbWVzc2FnZTogJ0xhYiB0ZXJtaW5hdGVkJyB9KTtcbiAgICB9XG5cbiAgICByZXR1cm4gcmVzcG9uc2UoNDA0LCB7IGVycm9yOiAnTm90IGZvdW5kJyB9KTtcblxuICB9IGNhdGNoIChlcnJvcikge1xuICAgIGNvbnNvbGUuZXJyb3IoJ0xhYiBoYW5kbGVyIGVycm9yOicsIGVycm9yKTtcbiAgICByZXR1cm4gcmVzcG9uc2UoNTAwLCB7IGVycm9yOiBlcnJvciBpbnN0YW5jZW9mIEVycm9yID8gZXJyb3IubWVzc2FnZSA6ICdJbnRlcm5hbCBzZXJ2ZXIgZXJyb3InIH0pO1xuICB9XG59XG4iXX0=