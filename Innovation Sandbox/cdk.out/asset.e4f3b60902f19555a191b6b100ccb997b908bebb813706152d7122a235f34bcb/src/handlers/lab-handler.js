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
        // POST /labs/{id}/start - Start lab instance
        if (method === 'POST' && pathParams?.id && path.endsWith('/start')) {
            const lab = await getLab(pathParams.id);
            if (!lab)
                return response(404, { error: 'Lab not found' });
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
        // POST /labs/{id}/stop - Stop lab instance
        if (method === 'POST' && pathParams?.id && path.endsWith('/stop')) {
            const lab = await getLab(pathParams.id);
            if (!lab)
                return response(404, { error: 'Lab not found' });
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
        // POST /labs/{id}/whitelist - Whitelist IP for SSH access
        if (method === 'POST' && pathParams?.id && path.endsWith('/whitelist')) {
            const lab = await getLab(pathParams.id);
            if (!lab)
                return response(404, { error: 'Lab not found' });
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
        // DELETE /labs/{id} - Terminate lab
        if (method === 'DELETE' && pathParams?.id) {
            const lab = await getLab(pathParams.id);
            if (!lab)
                return response(404, { error: 'Lab not found' });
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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibGFiLWhhbmRsZXIuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi9zcmMvaGFuZGxlcnMvbGFiLWhhbmRsZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7Ozs7Ozs7OztHQVdHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQTJOSCwwQkE2UUM7QUFyZUQsOERBQTBEO0FBQzFELHdEQUFtSDtBQUNuSCxvREFBbUU7QUFDbkUsb0RBQXVLO0FBQ3ZLLDZDQUE0RDtBQUU1RCxNQUFNLFlBQVksR0FBRyxJQUFJLGdDQUFjLENBQUMsRUFBRSxDQUFDLENBQUM7QUFDNUMsTUFBTSxTQUFTLEdBQUcscUNBQXNCLENBQUMsSUFBSSxDQUFDLFlBQVksRUFBRTtJQUMxRCxlQUFlLEVBQUU7UUFDZixxQkFBcUIsRUFBRSxJQUFJO0tBQzVCO0NBQ0YsQ0FBQyxDQUFDO0FBQ0gsTUFBTSxTQUFTLEdBQUcsSUFBSSxzQkFBUyxDQUFDLEVBQUUsQ0FBQyxDQUFDO0FBRXBDLE1BQU0sVUFBVSxHQUFHLE9BQU8sQ0FBQyxHQUFHLENBQUMsZUFBZSxJQUFJLGFBQWEsQ0FBQztBQUNoRSxNQUFNLGFBQWEsR0FBRyxPQUFPLENBQUMsR0FBRyxDQUFDLGtCQUFrQixJQUFJLGNBQWMsQ0FBQztBQUV2RSxTQUFTLFFBQVEsQ0FBQyxVQUFrQixFQUFFLElBQWE7SUFDakQsT0FBTztRQUNMLFVBQVU7UUFDVixPQUFPLEVBQUU7WUFDUCxjQUFjLEVBQUUsa0JBQWtCO1lBQ2xDLDZCQUE2QixFQUFFLEdBQUc7U0FDbkM7UUFDRCxJQUFJLEVBQUUsSUFBSSxDQUFDLFNBQVMsQ0FBQyxJQUFJLENBQUM7S0FDM0IsQ0FBQztBQUNKLENBQUM7QUFxQ0QsU0FBUyxVQUFVO0lBQ2pCLE9BQU8sT0FBTyxJQUFJLENBQUMsR0FBRyxFQUFFLElBQUksSUFBSSxDQUFDLE1BQU0sRUFBRSxDQUFDLFFBQVEsQ0FBQyxFQUFFLENBQUMsQ0FBQyxNQUFNLENBQUMsQ0FBQyxFQUFFLENBQUMsQ0FBQyxFQUFFLENBQUM7QUFDeEUsQ0FBQztBQUVELHNDQUFzQztBQUN0QyxLQUFLLFVBQVUsVUFBVSxDQUFDLFNBQWlCO0lBQ3pDLE1BQU0sTUFBTSxHQUFHLE1BQU0sU0FBUyxDQUFDLElBQUksQ0FBQyxJQUFJLHlCQUFVLENBQUM7UUFDakQsU0FBUyxFQUFFLGFBQWE7UUFDeEIsR0FBRyxFQUFFLEVBQUUsU0FBUyxFQUFFO0tBQ25CLENBQUMsQ0FBQyxDQUFDO0lBQ0osT0FBTyxNQUFNLENBQUMsSUFBc0IsQ0FBQztBQUN2QyxDQUFDO0FBRUQsNkNBQTZDO0FBQzdDLEtBQUssVUFBVSxzQkFBc0IsQ0FBQyxPQUFlO0lBQ25ELE1BQU0sZ0JBQWdCLEdBQUcsTUFBTSxTQUFTLENBQUMsSUFBSSxDQUFDLElBQUksOEJBQWlCLENBQUM7UUFDbEUsT0FBTyxFQUFFLE9BQU87UUFDaEIsZUFBZSxFQUFFLGlCQUFpQjtRQUNsQyxlQUFlLEVBQUUsSUFBSTtLQUN0QixDQUFDLENBQUMsQ0FBQztJQUVKLE1BQU0sV0FBVyxHQUFHLGdCQUFnQixDQUFDLFdBQVcsQ0FBQztJQUNqRCxJQUFJLENBQUMsV0FBVyxFQUFFLENBQUM7UUFDakIsTUFBTSxJQUFJLEtBQUssQ0FBQywrQkFBK0IsQ0FBQyxDQUFDO0lBQ25ELENBQUM7SUFFRCxPQUFPLElBQUksc0JBQVMsQ0FBQztRQUNuQixXQUFXLEVBQUU7WUFDWCxXQUFXLEVBQUUsV0FBVyxDQUFDLFdBQVk7WUFDckMsZUFBZSxFQUFFLFdBQVcsQ0FBQyxlQUFnQjtZQUM3QyxZQUFZLEVBQUUsV0FBVyxDQUFDLFlBQVk7U0FDdkM7S0FDRixDQUFDLENBQUM7QUFDTCxDQUFDO0FBRUQsS0FBSyxVQUFVLFlBQVksQ0FBQyxNQUFjO0lBQ3hDLE1BQU0sTUFBTSxHQUFHLE1BQU0sU0FBUyxDQUFDLElBQUksQ0FBQyxJQUFJLDBCQUFXLENBQUM7UUFDbEQsU0FBUyxFQUFFLFVBQVU7UUFDckIsZ0JBQWdCLEVBQUUsa0JBQWtCO1FBQ3BDLHlCQUF5QixFQUFFLEVBQUUsU0FBUyxFQUFFLE1BQU0sRUFBRTtLQUNqRCxDQUFDLENBQUMsQ0FBQztJQUNKLE9BQU8sQ0FBQyxNQUFNLENBQUMsS0FBSyxJQUFJLEVBQUUsQ0FBVSxDQUFDO0FBQ3ZDLENBQUM7QUFFRCxLQUFLLFVBQVUsZ0JBQWdCLENBQUMsU0FBaUI7SUFDL0MsTUFBTSxNQUFNLEdBQUcsTUFBTSxTQUFTLENBQUMsSUFBSSxDQUFDLElBQUksMEJBQVcsQ0FBQztRQUNsRCxTQUFTLEVBQUUsVUFBVTtRQUNyQixnQkFBZ0IsRUFBRSx3QkFBd0I7UUFDMUMseUJBQXlCLEVBQUUsRUFBRSxZQUFZLEVBQUUsU0FBUyxFQUFFO0tBQ3ZELENBQUMsQ0FBQyxDQUFDO0lBQ0osT0FBTyxDQUFDLE1BQU0sQ0FBQyxLQUFLLElBQUksRUFBRSxDQUFVLENBQUM7QUFDdkMsQ0FBQztBQUVELEtBQUssVUFBVSxNQUFNLENBQUMsRUFBVTtJQUM5QixNQUFNLE1BQU0sR0FBRyxNQUFNLFNBQVMsQ0FBQyxJQUFJLENBQUMsSUFBSSx5QkFBVSxDQUFDO1FBQ2pELFNBQVMsRUFBRSxVQUFVO1FBQ3JCLEdBQUcsRUFBRSxFQUFFLEVBQUUsRUFBRTtLQUNaLENBQUMsQ0FBQyxDQUFDO0lBQ0osT0FBTyxNQUFNLENBQUMsSUFBa0IsQ0FBQztBQUNuQyxDQUFDO0FBRUQsS0FBSyxVQUFVLE9BQU8sQ0FBQyxHQUFRO0lBQzdCLE1BQU0sU0FBUyxDQUFDLElBQUksQ0FBQyxJQUFJLHlCQUFVLENBQUM7UUFDbEMsU0FBUyxFQUFFLFVBQVU7UUFDckIsSUFBSSxFQUFFLEdBQUc7S0FDVixDQUFDLENBQUMsQ0FBQztJQUNKLE9BQU8sR0FBRyxDQUFDO0FBQ2IsQ0FBQztBQUVELEtBQUssVUFBVSxTQUFTLENBQUMsRUFBVTtJQUNqQyxNQUFNLFNBQVMsQ0FBQyxJQUFJLENBQUMsSUFBSSw0QkFBYSxDQUFDO1FBQ3JDLFNBQVMsRUFBRSxVQUFVO1FBQ3JCLEdBQUcsRUFBRSxFQUFFLEVBQUUsRUFBRTtLQUNaLENBQUMsQ0FBQyxDQUFDO0FBQ04sQ0FBQztBQUdELDBDQUEwQztBQUMxQyxNQUFNLFdBQVcsR0FBMkI7SUFDMUMsWUFBWSxFQUFFLHVCQUF1QixFQUFFLDhCQUE4QjtJQUNyRSxXQUFXLEVBQUUsdUJBQXVCO0lBQ3BDLFdBQVcsRUFBRSx1QkFBdUI7Q0FDckMsQ0FBQztBQUVGLCtDQUErQztBQUMvQyxLQUFLLFVBQVUsb0JBQW9CLENBQUMsR0FBUSxFQUFFLFNBQW9CO0lBQ2hFLE1BQU0sTUFBTSxHQUFHLE9BQU8sQ0FBQyxHQUFHLENBQUMsVUFBVSxJQUFJLFlBQVksQ0FBQztJQUN0RCxrREFBa0Q7SUFDbEQsTUFBTSxhQUFhLEdBQUcsdUJBQXVCLENBQUM7SUFDOUMsTUFBTSxTQUFTLEdBQUcsR0FBRyxDQUFDLFNBQVMsQ0FBQyxLQUFLLENBQUM7SUFDdEMsTUFBTSxLQUFLLEdBQUcsQ0FBQyxTQUFTLElBQUksU0FBUyxLQUFLLGFBQWEsQ0FBQyxDQUFDLENBQUMsQ0FBQyxTQUFTLENBQUMsQ0FBQyxDQUFDLENBQUMsV0FBVyxDQUFDLE1BQU0sQ0FBQyxJQUFJLFdBQVcsQ0FBQyxZQUFZLENBQUMsQ0FBQyxDQUFDO0lBRTFILE1BQU0sY0FBYyxHQUFHOzs7Ozs7Ozs7OztFQVd2QixHQUFHLENBQUMsU0FBUyxDQUFDLEtBQUssQ0FBQyxRQUFRLENBQUMsUUFBUSxDQUFDLENBQUMsQ0FBQyxDQUFDLDhDQUE4QyxDQUFDLENBQUMsQ0FBQyxFQUFFO0VBQzVGLEdBQUcsQ0FBQyxTQUFTLENBQUMsS0FBSyxDQUFDLFFBQVEsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLENBQUMsc0VBQXNFLENBQUMsQ0FBQyxDQUFDLEVBQUU7RUFDbEgsR0FBRyxDQUFDLFNBQVMsQ0FBQyxLQUFLLENBQUMsUUFBUSxDQUFDLFFBQVEsQ0FBQyxDQUFDLENBQUMsQ0FBQyxnRUFBZ0UsQ0FBQyxDQUFDLENBQUMsRUFBRTs7RUFFOUcsR0FBRyxDQUFDLFNBQVMsQ0FBQyxXQUFXLElBQUksRUFBRTtZQUNyQixHQUFHLENBQUMsRUFBRTtDQUNqQixDQUFDO0lBRUEsTUFBTSxTQUFTLEdBQVE7UUFDckIsT0FBTyxFQUFFLEtBQUs7UUFDZCxZQUFZLEVBQUUsR0FBRyxDQUFDLFNBQVMsQ0FBQyxZQUFZLElBQUksVUFBVTtRQUN0RCxRQUFRLEVBQUUsQ0FBQztRQUNYLFFBQVEsRUFBRSxDQUFDO1FBQ1gsUUFBUSxFQUFFLE1BQU0sQ0FBQyxJQUFJLENBQUMsY0FBYyxDQUFDLENBQUMsUUFBUSxDQUFDLFFBQVEsQ0FBQztRQUN4RCxpQkFBaUIsRUFBRSxDQUFDO2dCQUNsQixZQUFZLEVBQUUsVUFBVTtnQkFDeEIsSUFBSSxFQUFFO29CQUNKLEVBQUUsR0FBRyxFQUFFLE1BQU0sRUFBRSxLQUFLLEVBQUUsT0FBTyxHQUFHLENBQUMsVUFBVSxJQUFJLEdBQUcsQ0FBQyxFQUFFLENBQUMsS0FBSyxDQUFDLENBQUMsQ0FBQyxDQUFDLEVBQUUsRUFBRTtvQkFDbkUsRUFBRSxHQUFHLEVBQUUsT0FBTyxFQUFFLEtBQUssRUFBRSxHQUFHLENBQUMsRUFBRSxFQUFFO29CQUMvQixFQUFFLEdBQUcsRUFBRSxXQUFXLEVBQUUsS0FBSyxFQUFFLEdBQUcsQ0FBQyxTQUFTLEVBQUU7b0JBQzFDLEVBQUUsR0FBRyxFQUFFLFVBQVUsRUFBRSxLQUFLLEVBQUUsR0FBRyxDQUFDLFFBQVEsRUFBRTtvQkFDeEMsRUFBRSxHQUFHLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxHQUFHLENBQUMsTUFBTSxFQUFFO2lCQUNyQzthQUNGLENBQUM7S0FDSCxDQUFDO0lBRUYsTUFBTSxNQUFNLEdBQUcsTUFBTSxTQUFTLENBQUMsSUFBSSxDQUFDLElBQUksZ0NBQW1CLENBQUMsU0FBUyxDQUFDLENBQUMsQ0FBQztJQUN4RSxPQUFPLE1BQU0sQ0FBQyxTQUFTLEVBQUUsQ0FBQyxDQUFDLENBQUMsRUFBRSxVQUFVLElBQUksRUFBRSxDQUFDO0FBQ2pELENBQUM7QUFFRCxLQUFLLFVBQVUsaUJBQWlCLENBQUMsU0FBb0IsRUFBRSxVQUFrQjtJQUt2RSxJQUFJLENBQUM7UUFDSCxNQUFNLE1BQU0sR0FBRyxNQUFNLFNBQVMsQ0FBQyxJQUFJLENBQUMsSUFBSSxxQ0FBd0IsQ0FBQztZQUMvRCxXQUFXLEVBQUUsQ0FBQyxVQUFVLENBQUM7U0FDMUIsQ0FBQyxDQUFDLENBQUM7UUFDSixNQUFNLFFBQVEsR0FBRyxNQUFNLENBQUMsWUFBWSxFQUFFLENBQUMsQ0FBQyxDQUFDLEVBQUUsU0FBUyxFQUFFLENBQUMsQ0FBQyxDQUFDLENBQUM7UUFDMUQsT0FBTztZQUNMLEtBQUssRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLElBQUksSUFBSSxTQUFTO1lBQ3pDLFFBQVEsRUFBRSxRQUFRLEVBQUUsZUFBZTtZQUNuQyxTQUFTLEVBQUUsUUFBUSxFQUFFLGdCQUFnQjtTQUN0QyxDQUFDO0lBQ0osQ0FBQztJQUFDLE1BQU0sQ0FBQztRQUNQLE9BQU8sRUFBRSxLQUFLLEVBQUUsU0FBUyxFQUFFLENBQUM7SUFDOUIsQ0FBQztBQUNILENBQUM7QUFFTSxLQUFLLFVBQVUsT0FBTyxDQUFDLEtBQTJCO0lBQ3ZELE1BQU0sSUFBSSxHQUFHLEtBQUssQ0FBQyxJQUFJLENBQUM7SUFDeEIsTUFBTSxNQUFNLEdBQUcsS0FBSyxDQUFDLFVBQVUsQ0FBQztJQUNoQyxNQUFNLFVBQVUsR0FBRyxLQUFLLENBQUMsY0FBYyxDQUFDO0lBQ3hDLE1BQU0sV0FBVyxHQUFHLEtBQUssQ0FBQyxxQkFBcUIsSUFBSSxFQUFFLENBQUM7SUFDdEQsTUFBTSxXQUFXLEdBQUcsSUFBQSwyQkFBYyxFQUFDLEtBQUssQ0FBQyxDQUFDO0lBRTFDLElBQUksQ0FBQztRQUNILG1EQUFtRDtRQUNuRCxJQUFJLE1BQU0sS0FBSyxLQUFLLElBQUksSUFBSSxLQUFLLE9BQU8sRUFBRSxDQUFDO1lBQ3pDLE1BQU0sU0FBUyxHQUFHLFdBQVcsQ0FBQyxTQUFTLENBQUM7WUFDeEMsTUFBTSxHQUFHLEdBQUcsV0FBVyxDQUFDLEdBQUcsQ0FBQztZQUU1Qix3Q0FBd0M7WUFDeEMsSUFBSSxHQUFHLEtBQUssTUFBTSxFQUFFLENBQUM7Z0JBQ25CLE1BQU0sVUFBVSxHQUFHLElBQUEseUJBQVksRUFBQyxLQUFLLENBQUMsQ0FBQztnQkFDdkMsSUFBSSxDQUFDLFVBQVUsQ0FBQyxVQUFVLEVBQUUsQ0FBQztvQkFDM0IsT0FBTyxRQUFRLENBQUMsR0FBRyxFQUFFLEVBQUUsS0FBSyxFQUFFLFVBQVUsQ0FBQyxLQUFLLEVBQUUsQ0FBQyxDQUFDO2dCQUNwRCxDQUFDO2dCQUNELE1BQU0sTUFBTSxHQUFHLE1BQU0sU0FBUyxDQUFDLElBQUksQ0FBQyxJQUFJLDBCQUFXLENBQUM7b0JBQ2xELFNBQVMsRUFBRSxVQUFVO2lCQUN0QixDQUFDLENBQUMsQ0FBQztnQkFDSixPQUFPLFFBQVEsQ0FBQyxHQUFHLEVBQUUsRUFBRSxJQUFJLEVBQUUsTUFBTSxDQUFDLEtBQUssSUFBSSxFQUFFLEVBQUUsQ0FBQyxDQUFDO1lBQ3JELENBQUM7WUFFRCxJQUFJLFNBQVMsRUFBRSxDQUFDO2dCQUNkLE1BQU0sSUFBSSxHQUFHLE1BQU0sZ0JBQWdCLENBQUMsU0FBUyxDQUFDLENBQUM7Z0JBQy9DLE9BQU8sUUFBUSxDQUFDLEdBQUcsRUFBRSxFQUFFLElBQUksRUFBRSxDQUFDLENBQUM7WUFDakMsQ0FBQztZQUVELDhCQUE4QjtZQUM5QixJQUFJLFdBQVcsQ0FBQyxLQUFLLEVBQUUsQ0FBQztnQkFDdEIsTUFBTSxJQUFJLEdBQUcsTUFBTSxZQUFZLENBQUMsV0FBVyxDQUFDLEtBQUssQ0FBQyxDQUFDO2dCQUNuRCxPQUFPLFFBQVEsQ0FBQyxHQUFHLEVBQUUsRUFBRSxJQUFJLEVBQUUsQ0FBQyxDQUFDO1lBQ2pDLENBQUM7WUFDRCxPQUFPLFFBQVEsQ0FBQyxHQUFHLEVBQUUsRUFBRSxLQUFLLEVBQUUsbUNBQW1DLEVBQUUsQ0FBQyxDQUFDO1FBQ3ZFLENBQUM7UUFFRCxrREFBa0Q7UUFDbEQsSUFBSSxNQUFNLEtBQUssTUFBTSxJQUFJLElBQUksS0FBSyxPQUFPLEVBQUUsQ0FBQztZQUMxQyxNQUFNLElBQUksR0FBRyxJQUFJLENBQUMsS0FBSyxDQUFDLEtBQUssQ0FBQyxJQUFJLElBQUksSUFBSSxDQUFDLENBQUM7WUFFNUMsSUFBSSxDQUFDLElBQUksQ0FBQyxTQUFTLElBQUksQ0FBQyxJQUFJLENBQUMsUUFBUSxJQUFJLENBQUMsSUFBSSxDQUFDLE1BQU0sRUFBRSxDQUFDO2dCQUN0RCxPQUFPLFFBQVEsQ0FBQyxHQUFHLEVBQUUsRUFBRSxLQUFLLEVBQUUsOENBQThDLEVBQUUsQ0FBQyxDQUFDO1lBQ2xGLENBQUM7WUFFRCwrQ0FBK0M7WUFDL0MsTUFBTSxPQUFPLEdBQUcsTUFBTSxVQUFVLENBQUMsSUFBSSxDQUFDLFNBQVMsQ0FBQyxDQUFDO1lBQ2pELElBQUksQ0FBQyxPQUFPLEVBQUUsQ0FBQztnQkFDYixPQUFPLFFBQVEsQ0FBQyxHQUFHLEVBQUUsRUFBRSxLQUFLLEVBQUUsbUJBQW1CLEVBQUUsQ0FBQyxDQUFDO1lBQ3ZELENBQUM7WUFDRCxJQUFJLE9BQU8sQ0FBQyxPQUFPLEtBQUssSUFBSSxDQUFDLE1BQU0sSUFBSSxPQUFPLENBQUMsVUFBVSxLQUFLLElBQUksQ0FBQyxTQUFTLEVBQUUsQ0FBQztnQkFDN0UsT0FBTyxRQUFRLENBQUMsR0FBRyxFQUFFLEVBQUUsS0FBSyxFQUFFLDhDQUE4QyxFQUFFLENBQUMsQ0FBQztZQUNsRixDQUFDO1lBQ0QsSUFBSSxPQUFPLENBQUMsTUFBTSxLQUFLLFFBQVEsRUFBRSxDQUFDO2dCQUNoQyxPQUFPLFFBQVEsQ0FBQyxHQUFHLEVBQUUsRUFBRSxLQUFLLEVBQUUsdUJBQXVCLEVBQUUsQ0FBQyxDQUFDO1lBQzNELENBQUM7WUFDRCx5RkFBeUY7WUFDekYsTUFBTSxPQUFPLEdBQUcsQ0FBQyxDQUFDLE9BQU8sQ0FBQyxPQUFPLENBQUM7WUFFbEMsTUFBTSxHQUFHLEdBQUcsSUFBSSxJQUFJLEVBQUUsQ0FBQztZQUN2QixNQUFNLFNBQVMsR0FBRyxJQUFJLElBQUksQ0FBQyxHQUFHLENBQUMsT0FBTyxFQUFFLEdBQUcsQ0FBQyxHQUFHLEVBQUUsR0FBRyxFQUFFLEdBQUcsSUFBSSxDQUFDLENBQUMsQ0FBQyxVQUFVO1lBRTFFLE1BQU0sR0FBRyxHQUFRO2dCQUNmLEVBQUUsRUFBRSxVQUFVLEVBQUU7Z0JBQ2hCLFNBQVMsRUFBRSxJQUFJLENBQUMsU0FBUztnQkFDekIsUUFBUSxFQUFFLElBQUksQ0FBQyxRQUFRO2dCQUN2QixVQUFVLEVBQUUsSUFBSSxDQUFDLFVBQVUsSUFBSSxLQUFLO2dCQUNwQyxRQUFRLEVBQUUsSUFBSSxDQUFDLFFBQVE7Z0JBQ3ZCLE1BQU0sRUFBRSxJQUFJLENBQUMsTUFBTTtnQkFDbkIsU0FBUyxFQUFFLElBQUksQ0FBQyxTQUFTLElBQUksRUFBRTtnQkFDL0IsYUFBYSxFQUFFLGNBQWM7Z0JBQzdCLFNBQVMsRUFBRSxHQUFHLENBQUMsV0FBVyxFQUFFO2dCQUM1QixTQUFTLEVBQUUsU0FBUyxDQUFDLFdBQVcsRUFBRTtnQkFDbEMsU0FBUyxFQUFFO29CQUNULFlBQVksRUFBRSxJQUFJLENBQUMsWUFBWSxJQUFJLFVBQVU7b0JBQzdDLEtBQUssRUFBRSxJQUFJLENBQUMsS0FBSyxJQUFJLFdBQVcsQ0FBQyxPQUFPLENBQUMsR0FBRyxDQUFDLFVBQVUsSUFBSSxZQUFZLENBQUMsSUFBSSx1QkFBdUI7b0JBQ25HLFdBQVcsRUFBRSxJQUFJLENBQUMsV0FBVztvQkFDN0IsS0FBSyxFQUFFLElBQUksQ0FBQyxLQUFLLElBQUksQ0FBQyxRQUFRLENBQUM7aUJBQ2hDO2FBQ0YsQ0FBQztZQUVGLGlCQUFpQjtZQUNqQixNQUFNLE9BQU8sQ0FBQyxHQUFHLENBQUMsQ0FBQztZQUVuQiwrRkFBK0Y7WUFDL0YsSUFBSSxDQUFDO2dCQUNILElBQUksU0FBb0IsQ0FBQztnQkFDekIsSUFBSSxPQUFPLElBQUksT0FBTyxDQUFDLE9BQU8sRUFBRSxDQUFDO29CQUMvQixTQUFTLEdBQUcsTUFBTSxzQkFBc0IsQ0FBQyxPQUFPLENBQUMsT0FBTyxDQUFDLENBQUM7Z0JBQzVELENBQUM7cUJBQU0sQ0FBQztvQkFDTixxREFBcUQ7b0JBQ3JELFNBQVMsR0FBRyxJQUFJLHNCQUFTLENBQUMsRUFBRSxDQUFDLENBQUM7Z0JBQ2hDLENBQUM7Z0JBRUQsTUFBTSxVQUFVLEdBQUcsTUFBTSxvQkFBb0IsQ0FBQyxHQUFHLEVBQUUsU0FBUyxDQUFDLENBQUM7Z0JBQzlELEdBQUcsQ0FBQyxVQUFVLEdBQUcsVUFBVSxDQUFDO2dCQUM1QixHQUFHLENBQUMsYUFBYSxHQUFHLFNBQVMsQ0FBQztnQkFDOUIsTUFBTSxPQUFPLENBQUMsR0FBRyxDQUFDLENBQUM7WUFDckIsQ0FBQztZQUFDLE9BQU8sR0FBRyxFQUFFLENBQUM7Z0JBQ2IsR0FBRyxDQUFDLGFBQWEsR0FBRyxRQUFRLENBQUM7Z0JBQzdCLEdBQUcsQ0FBQyxZQUFZLEdBQUcsR0FBRyxZQUFZLEtBQUssQ0FBQyxDQUFDLENBQUMsR0FBRyxDQUFDLE9BQU8sQ0FBQyxDQUFDLENBQUMscUJBQXFCLENBQUM7Z0JBQzlFLE1BQU0sT0FBTyxDQUFDLEdBQUcsQ0FBQyxDQUFDO1lBQ3JCLENBQUM7WUFFRCxPQUFPLFFBQVEsQ0FBQyxHQUFHLEVBQUUsRUFBRSxPQUFPLEVBQUUsYUFBYSxFQUFFLEdBQUcsRUFBRSxDQUFDLENBQUM7UUFDeEQsQ0FBQztRQUVELG1DQUFtQztRQUNuQyxJQUFJLE1BQU0sS0FBSyxLQUFLLElBQUksVUFBVSxFQUFFLEVBQUUsRUFBRSxDQUFDO1lBQ3ZDLE1BQU0sR0FBRyxHQUFHLE1BQU0sTUFBTSxDQUFDLFVBQVUsQ0FBQyxFQUFFLENBQUMsQ0FBQztZQUN4QyxJQUFJLENBQUMsR0FBRyxFQUFFLENBQUM7Z0JBQ1QsT0FBTyxRQUFRLENBQUMsR0FBRyxFQUFFLEVBQUUsS0FBSyxFQUFFLGVBQWUsRUFBRSxDQUFDLENBQUM7WUFDbkQsQ0FBQztZQUVELGdEQUFnRDtZQUNoRCxJQUFJLEdBQUcsQ0FBQyxVQUFVLEVBQUUsQ0FBQztnQkFDbkIsSUFBSSxDQUFDO29CQUNILE1BQU0sT0FBTyxHQUFHLEdBQUcsQ0FBQyxTQUFTLENBQUMsQ0FBQyxDQUFDLE1BQU0sVUFBVSxDQUFDLEdBQUcsQ0FBQyxTQUFTLENBQUMsQ0FBQyxDQUFDLENBQUMsSUFBSSxDQUFDO29CQUN2RSw0RUFBNEU7b0JBQzVFLE1BQU0sU0FBUyxHQUFHLE9BQU8sRUFBRSxPQUFPO3dCQUNoQyxDQUFDLENBQUMsTUFBTSxzQkFBc0IsQ0FBQyxPQUFPLENBQUMsT0FBTyxDQUFDO3dCQUMvQyxDQUFDLENBQUMsSUFBSSxzQkFBUyxDQUFDLEVBQUUsQ0FBQyxDQUFDO29CQUV0QixNQUFNLE1BQU0sR0FBRyxNQUFNLGlCQUFpQixDQUFDLFNBQVMsRUFBRSxHQUFHLENBQUMsVUFBVSxDQUFDLENBQUM7b0JBQ2xFLEdBQUcsQ0FBQyxhQUFhLEdBQUcsTUFBTSxDQUFDLEtBQTZCLENBQUM7b0JBQ3pELEdBQUcsQ0FBQyxRQUFRLEdBQUcsTUFBTSxDQUFDLFFBQVEsQ0FBQztvQkFDL0IsR0FBRyxDQUFDLFNBQVMsR0FBRyxNQUFNLENBQUMsU0FBUyxDQUFDO29CQUVqQyxnREFBZ0Q7b0JBQ2hELElBQUksTUFBTSxDQUFDLEtBQUssS0FBSyxTQUFTLEVBQUUsQ0FBQzt3QkFDL0IsTUFBTSxNQUFNLEdBQUcsT0FBTyxDQUFDLEdBQUcsQ0FBQyxVQUFVLElBQUksV0FBVyxDQUFDO3dCQUNyRCxHQUFHLENBQUMsYUFBYSxHQUFHLFdBQVcsTUFBTSwyREFBMkQsR0FBRyxDQUFDLFVBQVUsV0FBVyxNQUFNLEVBQUUsQ0FBQztvQkFDcEksQ0FBQztvQkFFRCxNQUFNLE9BQU8sQ0FBQyxHQUFHLENBQUMsQ0FBQztnQkFDckIsQ0FBQztnQkFBQyxPQUFPLEdBQUcsRUFBRSxDQUFDO29CQUNiLE9BQU8sQ0FBQyxHQUFHLENBQUMsc0JBQXNCLEVBQUUsR0FBRyxDQUFDLENBQUM7b0JBQ3pDLDhCQUE4QjtnQkFDaEMsQ0FBQztZQUNILENBQUM7WUFFRCxPQUFPLFFBQVEsQ0FBQyxHQUFHLEVBQUUsRUFBRSxHQUFHLEVBQUUsQ0FBQyxDQUFDO1FBQ2hDLENBQUM7UUFFRCw2Q0FBNkM7UUFDN0MsSUFBSSxNQUFNLEtBQUssTUFBTSxJQUFJLFVBQVUsRUFBRSxFQUFFLElBQUksSUFBSSxDQUFDLFFBQVEsQ0FBQyxRQUFRLENBQUMsRUFBRSxDQUFDO1lBQ25FLE1BQU0sR0FBRyxHQUFHLE1BQU0sTUFBTSxDQUFDLFVBQVUsQ0FBQyxFQUFFLENBQUMsQ0FBQztZQUN4QyxJQUFJLENBQUMsR0FBRztnQkFBRSxPQUFPLFFBQVEsQ0FBQyxHQUFHLEVBQUUsRUFBRSxLQUFLLEVBQUUsZUFBZSxFQUFFLENBQUMsQ0FBQztZQUMzRCxJQUFJLENBQUMsR0FBRyxDQUFDLFVBQVU7Z0JBQUUsT0FBTyxRQUFRLENBQUMsR0FBRyxFQUFFLEVBQUUsS0FBSyxFQUFFLHFCQUFxQixFQUFFLENBQUMsQ0FBQztZQUU1RSxNQUFNLE9BQU8sR0FBRyxNQUFNLFVBQVUsQ0FBQyxHQUFHLENBQUMsU0FBUyxDQUFDLENBQUM7WUFDaEQsNEVBQTRFO1lBQzVFLE1BQU0sU0FBUyxHQUFHLE9BQU8sRUFBRSxPQUFPO2dCQUNoQyxDQUFDLENBQUMsTUFBTSxzQkFBc0IsQ0FBQyxPQUFPLENBQUMsT0FBTyxDQUFDO2dCQUMvQyxDQUFDLENBQUMsSUFBSSxzQkFBUyxDQUFDLEVBQUUsQ0FBQyxDQUFDO1lBRXRCLE1BQU0sU0FBUyxDQUFDLElBQUksQ0FBQyxJQUFJLGtDQUFxQixDQUFDLEVBQUUsV0FBVyxFQUFFLENBQUMsR0FBRyxDQUFDLFVBQVUsQ0FBQyxFQUFFLENBQUMsQ0FBQyxDQUFDO1lBRW5GLEdBQUcsQ0FBQyxhQUFhLEdBQUcsU0FBUyxDQUFDO1lBQzlCLE1BQU0sT0FBTyxDQUFDLEdBQUcsQ0FBQyxDQUFDO1lBRW5CLE9BQU8sUUFBUSxDQUFDLEdBQUcsRUFBRSxFQUFFLE9BQU8sRUFBRSxjQUFjLEVBQUUsR0FBRyxFQUFFLENBQUMsQ0FBQztRQUN6RCxDQUFDO1FBRUQsMkNBQTJDO1FBQzNDLElBQUksTUFBTSxLQUFLLE1BQU0sSUFBSSxVQUFVLEVBQUUsRUFBRSxJQUFJLElBQUksQ0FBQyxRQUFRLENBQUMsT0FBTyxDQUFDLEVBQUUsQ0FBQztZQUNsRSxNQUFNLEdBQUcsR0FBRyxNQUFNLE1BQU0sQ0FBQyxVQUFVLENBQUMsRUFBRSxDQUFDLENBQUM7WUFDeEMsSUFBSSxDQUFDLEdBQUc7Z0JBQUUsT0FBTyxRQUFRLENBQUMsR0FBRyxFQUFFLEVBQUUsS0FBSyxFQUFFLGVBQWUsRUFBRSxDQUFDLENBQUM7WUFDM0QsSUFBSSxDQUFDLEdBQUcsQ0FBQyxVQUFVO2dCQUFFLE9BQU8sUUFBUSxDQUFDLEdBQUcsRUFBRSxFQUFFLEtBQUssRUFBRSxxQkFBcUIsRUFBRSxDQUFDLENBQUM7WUFFNUUsTUFBTSxPQUFPLEdBQUcsTUFBTSxVQUFVLENBQUMsR0FBRyxDQUFDLFNBQVMsQ0FBQyxDQUFDO1lBQ2hELDRFQUE0RTtZQUM1RSxNQUFNLFNBQVMsR0FBRyxPQUFPLEVBQUUsT0FBTztnQkFDaEMsQ0FBQyxDQUFDLE1BQU0sc0JBQXNCLENBQUMsT0FBTyxDQUFDLE9BQU8sQ0FBQztnQkFDL0MsQ0FBQyxDQUFDLElBQUksc0JBQVMsQ0FBQyxFQUFFLENBQUMsQ0FBQztZQUV0QixNQUFNLFNBQVMsQ0FBQyxJQUFJLENBQUMsSUFBSSxpQ0FBb0IsQ0FBQyxFQUFFLFdBQVcsRUFBRSxDQUFDLEdBQUcsQ0FBQyxVQUFVLENBQUMsRUFBRSxDQUFDLENBQUMsQ0FBQztZQUVsRixHQUFHLENBQUMsYUFBYSxHQUFHLFVBQVUsQ0FBQztZQUMvQixNQUFNLE9BQU8sQ0FBQyxHQUFHLENBQUMsQ0FBQztZQUVuQixPQUFPLFFBQVEsQ0FBQyxHQUFHLEVBQUUsRUFBRSxPQUFPLEVBQUUsY0FBYyxFQUFFLEdBQUcsRUFBRSxDQUFDLENBQUM7UUFDekQsQ0FBQztRQUVELDBEQUEwRDtRQUMxRCxJQUFJLE1BQU0sS0FBSyxNQUFNLElBQUksVUFBVSxFQUFFLEVBQUUsSUFBSSxJQUFJLENBQUMsUUFBUSxDQUFDLFlBQVksQ0FBQyxFQUFFLENBQUM7WUFDdkUsTUFBTSxHQUFHLEdBQUcsTUFBTSxNQUFNLENBQUMsVUFBVSxDQUFDLEVBQUUsQ0FBQyxDQUFDO1lBQ3hDLElBQUksQ0FBQyxHQUFHO2dCQUFFLE9BQU8sUUFBUSxDQUFDLEdBQUcsRUFBRSxFQUFFLEtBQUssRUFBRSxlQUFlLEVBQUUsQ0FBQyxDQUFDO1lBRTNELE1BQU0sSUFBSSxHQUFHLElBQUksQ0FBQyxLQUFLLENBQUMsS0FBSyxDQUFDLElBQUksSUFBSSxJQUFJLENBQUMsQ0FBQztZQUM1QyxNQUFNLFNBQVMsR0FBRyxJQUFJLENBQUMsU0FBUyxDQUFDO1lBRWpDLElBQUksQ0FBQyxTQUFTLElBQUksQ0FBQyxTQUFTLENBQUMsS0FBSyxDQUFDLHNDQUFzQyxDQUFDLEVBQUUsQ0FBQztnQkFDM0UsT0FBTyxRQUFRLENBQUMsR0FBRyxFQUFFLEVBQUUsS0FBSyxFQUFFLDJCQUEyQixFQUFFLENBQUMsQ0FBQztZQUMvRCxDQUFDO1lBRUQsNkNBQTZDO1lBQzdDLElBQUksQ0FBQyxHQUFHLENBQUMsVUFBVSxFQUFFLENBQUM7Z0JBQ3BCLE9BQU8sUUFBUSxDQUFDLEdBQUcsRUFBRTtvQkFDbkIsT0FBTyxFQUFFLE1BQU0sU0FBUyx5Q0FBeUM7b0JBQ2pFLFNBQVM7aUJBQ1YsQ0FBQyxDQUFDO1lBQ0wsQ0FBQztZQUVELDhDQUE4QztZQUM5QyxNQUFNLE9BQU8sR0FBRyxNQUFNLFVBQVUsQ0FBQyxHQUFHLENBQUMsU0FBUyxDQUFDLENBQUM7WUFDaEQsSUFBSSxPQUFPLEVBQUUsT0FBTyxFQUFFLENBQUM7Z0JBQ3JCLElBQUksQ0FBQztvQkFDSCxNQUFNLFNBQVMsR0FBRyxNQUFNLHNCQUFzQixDQUFDLE9BQU8sQ0FBQyxPQUFPLENBQUMsQ0FBQztvQkFDaEUsZ0RBQWdEO29CQUNoRCxNQUFNLGNBQWMsR0FBRyxNQUFNLFNBQVMsQ0FBQyxJQUFJLENBQUMsSUFBSSxxQ0FBd0IsQ0FBQzt3QkFDdkUsV0FBVyxFQUFFLENBQUMsR0FBRyxDQUFDLFVBQVUsQ0FBQztxQkFDOUIsQ0FBQyxDQUFDLENBQUM7b0JBQ0osTUFBTSxjQUFjLEdBQUcsY0FBYyxDQUFDLFlBQVksRUFBRSxDQUFDLENBQUMsQ0FBQyxFQUFFLFNBQVMsRUFBRSxDQUFDLENBQUMsQ0FBQyxFQUFFLGNBQWMsQ0FBQztvQkFFeEYsSUFBSSxjQUFjLElBQUksY0FBYyxDQUFDLE1BQU0sR0FBRyxDQUFDLEVBQUUsQ0FBQzt3QkFDaEQsTUFBTSxFQUFFLG9DQUFvQyxFQUFFLEdBQUcsd0RBQWEscUJBQXFCLEdBQUMsQ0FBQzt3QkFDckYsTUFBTSxTQUFTLENBQUMsSUFBSSxDQUFDLElBQUksb0NBQW9DLENBQUM7NEJBQzVELE9BQU8sRUFBRSxjQUFjLENBQUMsQ0FBQyxDQUFDLENBQUMsT0FBTzs0QkFDbEMsYUFBYSxFQUFFLENBQUM7b0NBQ2QsVUFBVSxFQUFFLEtBQUs7b0NBQ2pCLFFBQVEsRUFBRSxFQUFFO29DQUNaLE1BQU0sRUFBRSxFQUFFO29DQUNWLFFBQVEsRUFBRSxDQUFDLEVBQUUsTUFBTSxFQUFFLEdBQUcsU0FBUyxLQUFLLEVBQUUsV0FBVyxFQUFFLGtCQUFrQixHQUFHLENBQUMsTUFBTSxFQUFFLEVBQUUsQ0FBQztpQ0FDdkYsQ0FBQzt5QkFDSCxDQUFDLENBQUMsQ0FBQztvQkFDTixDQUFDO2dCQUNILENBQUM7Z0JBQUMsT0FBTyxHQUFHLEVBQUUsQ0FBQztvQkFDYiw4Q0FBOEM7b0JBQzlDLE9BQU8sQ0FBQyxHQUFHLENBQUMsd0JBQXdCLEVBQUUsR0FBRyxDQUFDLENBQUM7Z0JBQzdDLENBQUM7WUFDSCxDQUFDO1lBRUQsT0FBTyxRQUFRLENBQUMsR0FBRyxFQUFFO2dCQUNuQixPQUFPLEVBQUUsTUFBTSxTQUFTLDZCQUE2QjtnQkFDckQsU0FBUzthQUNWLENBQUMsQ0FBQztRQUNMLENBQUM7UUFFRCxvQ0FBb0M7UUFDcEMsSUFBSSxNQUFNLEtBQUssUUFBUSxJQUFJLFVBQVUsRUFBRSxFQUFFLEVBQUUsQ0FBQztZQUMxQyxNQUFNLEdBQUcsR0FBRyxNQUFNLE1BQU0sQ0FBQyxVQUFVLENBQUMsRUFBRSxDQUFDLENBQUM7WUFDeEMsSUFBSSxDQUFDLEdBQUc7Z0JBQUUsT0FBTyxRQUFRLENBQUMsR0FBRyxFQUFFLEVBQUUsS0FBSyxFQUFFLGVBQWUsRUFBRSxDQUFDLENBQUM7WUFFM0QsMEJBQTBCO1lBQzFCLElBQUksR0FBRyxDQUFDLFVBQVUsRUFBRSxDQUFDO2dCQUNuQixJQUFJLENBQUM7b0JBQ0gsTUFBTSxPQUFPLEdBQUcsR0FBRyxDQUFDLFNBQVMsQ0FBQyxDQUFDLENBQUMsTUFBTSxVQUFVLENBQUMsR0FBRyxDQUFDLFNBQVMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxJQUFJLENBQUM7b0JBQ3ZFLDRFQUE0RTtvQkFDNUUsTUFBTSxTQUFTLEdBQUcsT0FBTyxFQUFFLE9BQU87d0JBQ2hDLENBQUMsQ0FBQyxNQUFNLHNCQUFzQixDQUFDLE9BQU8sQ0FBQyxPQUFPLENBQUM7d0JBQy9DLENBQUMsQ0FBQyxJQUFJLHNCQUFTLENBQUMsRUFBRSxDQUFDLENBQUM7b0JBQ3RCLE1BQU0sU0FBUyxDQUFDLElBQUksQ0FBQyxJQUFJLHNDQUF5QixDQUFDLEVBQUUsV0FBVyxFQUFFLENBQUMsR0FBRyxDQUFDLFVBQVUsQ0FBQyxFQUFFLENBQUMsQ0FBQyxDQUFDO2dCQUN6RixDQUFDO2dCQUFDLE1BQU0sQ0FBQztvQkFDUCxxQ0FBcUM7Z0JBQ3ZDLENBQUM7WUFDSCxDQUFDO1lBRUQsTUFBTSxTQUFTLENBQUMsR0FBRyxDQUFDLEVBQUUsQ0FBQyxDQUFDO1lBQ3hCLE9BQU8sUUFBUSxDQUFDLEdBQUcsRUFBRSxFQUFFLE9BQU8sRUFBRSxnQkFBZ0IsRUFBRSxDQUFDLENBQUM7UUFDdEQsQ0FBQztRQUVELE9BQU8sUUFBUSxDQUFDLEdBQUcsRUFBRSxFQUFFLEtBQUssRUFBRSxXQUFXLEVBQUUsQ0FBQyxDQUFDO0lBRS9DLENBQUM7SUFBQyxPQUFPLEtBQUssRUFBRSxDQUFDO1FBQ2YsT0FBTyxDQUFDLEtBQUssQ0FBQyxvQkFBb0IsRUFBRSxLQUFLLENBQUMsQ0FBQztRQUMzQyxPQUFPLFFBQVEsQ0FBQyxHQUFHLEVBQUUsRUFBRSxLQUFLLEVBQUUsS0FBSyxZQUFZLEtBQUssQ0FBQyxDQUFDLENBQUMsS0FBSyxDQUFDLE9BQU8sQ0FBQyxDQUFDLENBQUMsdUJBQXVCLEVBQUUsQ0FBQyxDQUFDO0lBQ3BHLENBQUM7QUFDSCxDQUFDIiwic291cmNlc0NvbnRlbnQiOlsiLyoqXG4gKiBMYW1iZGEgaGFuZGxlciBmb3IgTGFiIEVudmlyb25tZW50IG1hbmFnZW1lbnRcbiAqIExhYnMgYXJlIGNyZWF0ZWQgd2l0aGluIHRoZSB1c2VyJ3MgYXNzaWduZWQgc2FuZGJveCBlbnZpcm9ubWVudFxuICogXG4gKiBFbmRwb2ludHM6XG4gKiAtIEdFVCAvbGFicyAtIExpc3QgdXNlcidzIGxhYnNcbiAqIC0gUE9TVCAvbGFicyAtIENyZWF0ZSBsYWIgaW4gdXNlcidzIHNhbmRib3hcbiAqIC0gR0VUIC9sYWJzL3tpZH0gLSBHZXQgbGFiIGRldGFpbHMgd2l0aCBhY2Nlc3MgaW5mb1xuICogLSBERUxFVEUgL2xhYnMve2lkfSAtIFRlcm1pbmF0ZSBsYWJcbiAqIC0gUE9TVCAvbGFicy97aWR9L3N0YXJ0IC0gU3RhcnQgbGFiIGluc3RhbmNlXG4gKiAtIFBPU1QgL2xhYnMve2lkfS9zdG9wIC0gU3RvcCBsYWIgaW5zdGFuY2VcbiAqL1xuXG5pbXBvcnQgeyBBUElHYXRld2F5UHJveHlFdmVudCwgQVBJR2F0ZXdheVByb3h5UmVzdWx0IH0gZnJvbSAnYXdzLWxhbWJkYSc7XG5pbXBvcnQgeyBEeW5hbW9EQkNsaWVudCB9IGZyb20gJ0Bhd3Mtc2RrL2NsaWVudC1keW5hbW9kYic7XG5pbXBvcnQgeyBEeW5hbW9EQkRvY3VtZW50Q2xpZW50LCBHZXRDb21tYW5kLCBQdXRDb21tYW5kLCBEZWxldGVDb21tYW5kLCBTY2FuQ29tbWFuZCB9IGZyb20gJ0Bhd3Mtc2RrL2xpYi1keW5hbW9kYic7XG5pbXBvcnQgeyBTVFNDbGllbnQsIEFzc3VtZVJvbGVDb21tYW5kIH0gZnJvbSAnQGF3cy1zZGsvY2xpZW50LXN0cyc7XG5pbXBvcnQgeyBFQzJDbGllbnQsIFJ1bkluc3RhbmNlc0NvbW1hbmQsIFRlcm1pbmF0ZUluc3RhbmNlc0NvbW1hbmQsIFN0YXJ0SW5zdGFuY2VzQ29tbWFuZCwgU3RvcEluc3RhbmNlc0NvbW1hbmQsIERlc2NyaWJlSW5zdGFuY2VzQ29tbWFuZCB9IGZyb20gJ0Bhd3Mtc2RrL2NsaWVudC1lYzInO1xuaW1wb3J0IHsgZ2V0QXV0aENvbnRleHQsIHJlcXVpcmVBZG1pbiB9IGZyb20gJy4vYXV0aC11dGlscyc7XG5cbmNvbnN0IGR5bmFtb0NsaWVudCA9IG5ldyBEeW5hbW9EQkNsaWVudCh7fSk7XG5jb25zdCBkb2NDbGllbnQgPSBEeW5hbW9EQkRvY3VtZW50Q2xpZW50LmZyb20oZHluYW1vQ2xpZW50LCB7XG4gIG1hcnNoYWxsT3B0aW9uczoge1xuICAgIHJlbW92ZVVuZGVmaW5lZFZhbHVlczogdHJ1ZSxcbiAgfSxcbn0pO1xuY29uc3Qgc3RzQ2xpZW50ID0gbmV3IFNUU0NsaWVudCh7fSk7XG5cbmNvbnN0IExBQlNfVEFCTEUgPSBwcm9jZXNzLmVudi5MQUJTX1RBQkxFX05BTUUgfHwgJ1NhbmRib3hMYWJzJztcbmNvbnN0IFNBTkRCT1hfVEFCTEUgPSBwcm9jZXNzLmVudi5TQU5EQk9YX1RBQkxFX05BTUUgfHwgJ1NhbmRib3hTdGF0ZSc7XG5cbmZ1bmN0aW9uIHJlc3BvbnNlKHN0YXR1c0NvZGU6IG51bWJlciwgYm9keTogdW5rbm93bik6IEFQSUdhdGV3YXlQcm94eVJlc3VsdCB7XG4gIHJldHVybiB7XG4gICAgc3RhdHVzQ29kZSxcbiAgICBoZWFkZXJzOiB7XG4gICAgICAnQ29udGVudC1UeXBlJzogJ2FwcGxpY2F0aW9uL2pzb24nLFxuICAgICAgJ0FjY2Vzcy1Db250cm9sLUFsbG93LU9yaWdpbic6ICcqJyxcbiAgICB9LFxuICAgIGJvZHk6IEpTT04uc3RyaW5naWZ5KGJvZHkpLFxuICB9O1xufVxuXG5pbnRlcmZhY2UgTGFiIHtcbiAgaWQ6IHN0cmluZztcbiAgc2FuZGJveElkOiBzdHJpbmc7XG4gIGNvdXJzZUlkOiBzdHJpbmc7XG4gIGNvdXJzZU5hbWU6IHN0cmluZztcbiAgbW9kdWxlSWQ/OiBzdHJpbmc7XG4gIHVzZXJJZDogc3RyaW5nO1xuICB1c2VyRW1haWw6IHN0cmluZztcbiAgaW5zdGFuY2VJZD86IHN0cmluZztcbiAgaW5zdGFuY2VTdGF0ZTogJ3BlbmRpbmcnIHwgJ3J1bm5pbmcnIHwgJ3N0b3BwaW5nJyB8ICdzdG9wcGVkJyB8ICd0ZXJtaW5hdGVkJyB8ICdwcm92aXNpb25pbmcnIHwgJ2ZhaWxlZCc7XG4gIHB1YmxpY0lwPzogc3RyaW5nO1xuICBwcml2YXRlSXA/OiBzdHJpbmc7XG4gIHNzbVNlc3Npb25Vcmw/OiBzdHJpbmc7XG4gIGNyZWF0ZWRBdDogc3RyaW5nO1xuICBleHBpcmVzQXQ6IHN0cmluZztcbiAgbGFzdEFjY2Vzc2VkQXQ/OiBzdHJpbmc7XG4gIGxhYkNvbmZpZzogTGFiQ29uZmlnO1xuICBlcnJvck1lc3NhZ2U/OiBzdHJpbmc7XG59XG5cbmludGVyZmFjZSBMYWJDb25maWcge1xuICBpbnN0YW5jZVR5cGU6IHN0cmluZztcbiAgYW1pSWQ6IHN0cmluZztcbiAgc2V0dXBTY3JpcHQ/OiBzdHJpbmc7XG4gIHRvb2xzOiBzdHJpbmdbXTtcbn1cblxuaW50ZXJmYWNlIFNhbmRib3gge1xuICBzYW5kYm94SWQ6IHN0cmluZztcbiAgb3duZXJJZDogc3RyaW5nO1xuICBvd25lckVtYWlsOiBzdHJpbmc7XG4gIHJvbGVBcm4/OiBzdHJpbmc7XG4gIHN0YXR1czogc3RyaW5nO1xufVxuXG5mdW5jdGlvbiBnZW5lcmF0ZUlkKCk6IHN0cmluZyB7XG4gIHJldHVybiBgbGFiLSR7RGF0ZS5ub3coKX0tJHtNYXRoLnJhbmRvbSgpLnRvU3RyaW5nKDM2KS5zdWJzdHIoMiwgOSl9YDtcbn1cblxuLy8gR2V0IHNhbmRib3ggZGV0YWlscyB0byB1c2UgaXRzIHJvbGVcbmFzeW5jIGZ1bmN0aW9uIGdldFNhbmRib3goc2FuZGJveElkOiBzdHJpbmcpOiBQcm9taXNlPFNhbmRib3ggfCBudWxsPiB7XG4gIGNvbnN0IHJlc3VsdCA9IGF3YWl0IGRvY0NsaWVudC5zZW5kKG5ldyBHZXRDb21tYW5kKHtcbiAgICBUYWJsZU5hbWU6IFNBTkRCT1hfVEFCTEUsXG4gICAgS2V5OiB7IHNhbmRib3hJZCB9LFxuICB9KSk7XG4gIHJldHVybiByZXN1bHQuSXRlbSBhcyBTYW5kYm94IHwgbnVsbDtcbn1cblxuLy8gQ3JlYXRlIEVDMiBjbGllbnQgdXNpbmcgc2FuZGJveCdzIElBTSByb2xlXG5hc3luYyBmdW5jdGlvbiBnZXRFQzJDbGllbnRGb3JTYW5kYm94KHJvbGVBcm46IHN0cmluZyk6IFByb21pc2U8RUMyQ2xpZW50PiB7XG4gIGNvbnN0IGFzc3VtZVJvbGVSZXN1bHQgPSBhd2FpdCBzdHNDbGllbnQuc2VuZChuZXcgQXNzdW1lUm9sZUNvbW1hbmQoe1xuICAgIFJvbGVBcm46IHJvbGVBcm4sXG4gICAgUm9sZVNlc3Npb25OYW1lOiAnTGFiUHJvdmlzaW9uaW5nJyxcbiAgICBEdXJhdGlvblNlY29uZHM6IDM2MDAsXG4gIH0pKTtcblxuICBjb25zdCBjcmVkZW50aWFscyA9IGFzc3VtZVJvbGVSZXN1bHQuQ3JlZGVudGlhbHM7XG4gIGlmICghY3JlZGVudGlhbHMpIHtcbiAgICB0aHJvdyBuZXcgRXJyb3IoJ0ZhaWxlZCB0byBhc3N1bWUgc2FuZGJveCByb2xlJyk7XG4gIH1cblxuICByZXR1cm4gbmV3IEVDMkNsaWVudCh7XG4gICAgY3JlZGVudGlhbHM6IHtcbiAgICAgIGFjY2Vzc0tleUlkOiBjcmVkZW50aWFscy5BY2Nlc3NLZXlJZCEsXG4gICAgICBzZWNyZXRBY2Nlc3NLZXk6IGNyZWRlbnRpYWxzLlNlY3JldEFjY2Vzc0tleSEsXG4gICAgICBzZXNzaW9uVG9rZW46IGNyZWRlbnRpYWxzLlNlc3Npb25Ub2tlbixcbiAgICB9LFxuICB9KTtcbn1cblxuYXN5bmMgZnVuY3Rpb24gbGlzdFVzZXJMYWJzKHVzZXJJZDogc3RyaW5nKTogUHJvbWlzZTxMYWJbXT4ge1xuICBjb25zdCByZXN1bHQgPSBhd2FpdCBkb2NDbGllbnQuc2VuZChuZXcgU2NhbkNvbW1hbmQoe1xuICAgIFRhYmxlTmFtZTogTEFCU19UQUJMRSxcbiAgICBGaWx0ZXJFeHByZXNzaW9uOiAndXNlcklkID0gOnVzZXJJZCcsXG4gICAgRXhwcmVzc2lvbkF0dHJpYnV0ZVZhbHVlczogeyAnOnVzZXJJZCc6IHVzZXJJZCB9LFxuICB9KSk7XG4gIHJldHVybiAocmVzdWx0Lkl0ZW1zIHx8IFtdKSBhcyBMYWJbXTtcbn1cblxuYXN5bmMgZnVuY3Rpb24gZ2V0TGFic0J5U2FuZGJveChzYW5kYm94SWQ6IHN0cmluZyk6IFByb21pc2U8TGFiW10+IHtcbiAgY29uc3QgcmVzdWx0ID0gYXdhaXQgZG9jQ2xpZW50LnNlbmQobmV3IFNjYW5Db21tYW5kKHtcbiAgICBUYWJsZU5hbWU6IExBQlNfVEFCTEUsXG4gICAgRmlsdGVyRXhwcmVzc2lvbjogJ3NhbmRib3hJZCA9IDpzYW5kYm94SWQnLFxuICAgIEV4cHJlc3Npb25BdHRyaWJ1dGVWYWx1ZXM6IHsgJzpzYW5kYm94SWQnOiBzYW5kYm94SWQgfSxcbiAgfSkpO1xuICByZXR1cm4gKHJlc3VsdC5JdGVtcyB8fCBbXSkgYXMgTGFiW107XG59XG5cbmFzeW5jIGZ1bmN0aW9uIGdldExhYihpZDogc3RyaW5nKTogUHJvbWlzZTxMYWIgfCBudWxsPiB7XG4gIGNvbnN0IHJlc3VsdCA9IGF3YWl0IGRvY0NsaWVudC5zZW5kKG5ldyBHZXRDb21tYW5kKHtcbiAgICBUYWJsZU5hbWU6IExBQlNfVEFCTEUsXG4gICAgS2V5OiB7IGlkIH0sXG4gIH0pKTtcbiAgcmV0dXJuIHJlc3VsdC5JdGVtIGFzIExhYiB8IG51bGw7XG59XG5cbmFzeW5jIGZ1bmN0aW9uIHNhdmVMYWIobGFiOiBMYWIpOiBQcm9taXNlPExhYj4ge1xuICBhd2FpdCBkb2NDbGllbnQuc2VuZChuZXcgUHV0Q29tbWFuZCh7XG4gICAgVGFibGVOYW1lOiBMQUJTX1RBQkxFLFxuICAgIEl0ZW06IGxhYixcbiAgfSkpO1xuICByZXR1cm4gbGFiO1xufVxuXG5hc3luYyBmdW5jdGlvbiBkZWxldGVMYWIoaWQ6IHN0cmluZyk6IFByb21pc2U8dm9pZD4ge1xuICBhd2FpdCBkb2NDbGllbnQuc2VuZChuZXcgRGVsZXRlQ29tbWFuZCh7XG4gICAgVGFibGVOYW1lOiBMQUJTX1RBQkxFLFxuICAgIEtleTogeyBpZCB9LFxuICB9KSk7XG59XG5cblxuLy8gQU1JIElEcyBmb3IgQW1hem9uIExpbnV4IDIwMjMgYnkgcmVnaW9uXG5jb25zdCBSRUdJT05fQU1JUzogUmVjb3JkPHN0cmluZywgc3RyaW5nPiA9IHtcbiAgJ2FwLXNvdXRoLTEnOiAnYW1pLTBlMzVkZGFiMDU5NTVjZjU3JywgLy8gQW1hem9uIExpbnV4IDIwMjMgaW4gTXVtYmFpXG4gICd1cy1lYXN0LTEnOiAnYW1pLTBjNTViMTU5Y2JmYWZlMWYwJyxcbiAgJ3VzLXdlc3QtMic6ICdhbWktMGM1NWIxNTljYmZhZmUxZjAnLFxufTtcblxuLy8gUHJvdmlzaW9uIEVDMiBpbnN0YW5jZSBpbiB0aGUgdXNlcidzIHNhbmRib3hcbmFzeW5jIGZ1bmN0aW9uIHByb3Zpc2lvbkxhYkluc3RhbmNlKGxhYjogTGFiLCBlYzJDbGllbnQ6IEVDMkNsaWVudCk6IFByb21pc2U8c3RyaW5nPiB7XG4gIGNvbnN0IHJlZ2lvbiA9IHByb2Nlc3MuZW52LkFXU19SRUdJT04gfHwgJ2FwLXNvdXRoLTEnO1xuICAvLyBVc2UgcmVnaW9uLXNwZWNpZmljIEFNSSwgaWdub3JlIG9sZCBkZWZhdWx0IEFNSVxuICBjb25zdCBvbGREZWZhdWx0QW1pID0gJ2FtaS0wYzU1YjE1OWNiZmFmZTFmMCc7XG4gIGNvbnN0IGNvbmZpZ0FtaSA9IGxhYi5sYWJDb25maWcuYW1pSWQ7XG4gIGNvbnN0IGFtaUlkID0gKGNvbmZpZ0FtaSAmJiBjb25maWdBbWkgIT09IG9sZERlZmF1bHRBbWkpID8gY29uZmlnQW1pIDogKFJFR0lPTl9BTUlTW3JlZ2lvbl0gfHwgUkVHSU9OX0FNSVNbJ2FwLXNvdXRoLTEnXSk7XG4gIFxuICBjb25zdCB1c2VyRGF0YVNjcmlwdCA9IGAjIS9iaW4vYmFzaFxuc2V0IC1lXG55dW0gdXBkYXRlIC15XG4jIEluc3RhbGwgY29tbW9uIGRldmVsb3BtZW50IHRvb2xzXG55dW0gaW5zdGFsbCAteSBweXRob24zIHB5dGhvbjMtcGlwIGdpdCBkb2NrZXJcbnN5c3RlbWN0bCBzdGFydCBkb2NrZXJcbnN5c3RlbWN0bCBlbmFibGUgZG9ja2VyXG4jIEluc3RhbGwgU1NNIGFnZW50IGZvciBicm93c2VyLWJhc2VkIHRlcm1pbmFsIGFjY2VzcyAoYWxyZWFkeSBpbnN0YWxsZWQgb24gQUwyMDIzKVxuc3lzdGVtY3RsIGVuYWJsZSBhbWF6b24tc3NtLWFnZW50XG5zeXN0ZW1jdGwgc3RhcnQgYW1hem9uLXNzbS1hZ2VudFxuIyBJbnN0YWxsIGxhbmd1YWdlLXNwZWNpZmljIHRvb2xzIGJhc2VkIG9uIGNvdXJzZVxuJHtsYWIubGFiQ29uZmlnLnRvb2xzLmluY2x1ZGVzKCdweXRob24nKSA/ICdwaXAzIGluc3RhbGwganVweXRlciBwYW5kYXMgbnVtcHkgbWF0cGxvdGxpYicgOiAnJ31cbiR7bGFiLmxhYkNvbmZpZy50b29scy5pbmNsdWRlcygnamF2YScpID8gJ3l1bSBpbnN0YWxsIC15IGphdmEtMTEtYW1hem9uLWNvcnJldHRvIGphdmEtMTEtYW1hem9uLWNvcnJldHRvLWRldmVsJyA6ICcnfVxuJHtsYWIubGFiQ29uZmlnLnRvb2xzLmluY2x1ZGVzKCdub2RlanMnKSA/ICd5dW0gaW5zdGFsbCAteSBub2RlanMgbnBtICYmIG5wbSBpbnN0YWxsIC1nIHR5cGVzY3JpcHQgdHMtbm9kZScgOiAnJ31cbiMgQ3VzdG9tIHNldHVwIHNjcmlwdCBmcm9tIGNvdXJzZVxuJHtsYWIubGFiQ29uZmlnLnNldHVwU2NyaXB0IHx8ICcnfVxuZWNobyBcIkxhYiAke2xhYi5pZH0gcmVhZHlcIiA+IC90bXAvbGFiLXJlYWR5XG5gO1xuXG4gIGNvbnN0IHJ1blBhcmFtczogYW55ID0ge1xuICAgIEltYWdlSWQ6IGFtaUlkLFxuICAgIEluc3RhbmNlVHlwZTogbGFiLmxhYkNvbmZpZy5pbnN0YW5jZVR5cGUgfHwgJ3QzLm1pY3JvJyxcbiAgICBNaW5Db3VudDogMSxcbiAgICBNYXhDb3VudDogMSxcbiAgICBVc2VyRGF0YTogQnVmZmVyLmZyb20odXNlckRhdGFTY3JpcHQpLnRvU3RyaW5nKCdiYXNlNjQnKSxcbiAgICBUYWdTcGVjaWZpY2F0aW9uczogW3tcbiAgICAgIFJlc291cmNlVHlwZTogJ2luc3RhbmNlJyxcbiAgICAgIFRhZ3M6IFtcbiAgICAgICAgeyBLZXk6ICdOYW1lJywgVmFsdWU6IGBMYWItJHtsYWIuY291cnNlTmFtZX0tJHtsYWIuaWQuc2xpY2UoLTYpfWAgfSxcbiAgICAgICAgeyBLZXk6ICdMYWJJZCcsIFZhbHVlOiBsYWIuaWQgfSxcbiAgICAgICAgeyBLZXk6ICdTYW5kYm94SWQnLCBWYWx1ZTogbGFiLnNhbmRib3hJZCB9LFxuICAgICAgICB7IEtleTogJ0NvdXJzZUlkJywgVmFsdWU6IGxhYi5jb3Vyc2VJZCB9LFxuICAgICAgICB7IEtleTogJ1VzZXJJZCcsIFZhbHVlOiBsYWIudXNlcklkIH0sXG4gICAgICBdLFxuICAgIH1dLFxuICB9O1xuXG4gIGNvbnN0IHJlc3VsdCA9IGF3YWl0IGVjMkNsaWVudC5zZW5kKG5ldyBSdW5JbnN0YW5jZXNDb21tYW5kKHJ1blBhcmFtcykpO1xuICByZXR1cm4gcmVzdWx0Lkluc3RhbmNlcz8uWzBdPy5JbnN0YW5jZUlkIHx8ICcnO1xufVxuXG5hc3luYyBmdW5jdGlvbiBnZXRJbnN0YW5jZVN0YXR1cyhlYzJDbGllbnQ6IEVDMkNsaWVudCwgaW5zdGFuY2VJZDogc3RyaW5nKTogUHJvbWlzZTx7XG4gIHN0YXRlOiBzdHJpbmc7XG4gIHB1YmxpY0lwPzogc3RyaW5nO1xuICBwcml2YXRlSXA/OiBzdHJpbmc7XG59PiB7XG4gIHRyeSB7XG4gICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgZWMyQ2xpZW50LnNlbmQobmV3IERlc2NyaWJlSW5zdGFuY2VzQ29tbWFuZCh7XG4gICAgICBJbnN0YW5jZUlkczogW2luc3RhbmNlSWRdLFxuICAgIH0pKTtcbiAgICBjb25zdCBpbnN0YW5jZSA9IHJlc3VsdC5SZXNlcnZhdGlvbnM/LlswXT8uSW5zdGFuY2VzPy5bMF07XG4gICAgcmV0dXJuIHtcbiAgICAgIHN0YXRlOiBpbnN0YW5jZT8uU3RhdGU/Lk5hbWUgfHwgJ3Vua25vd24nLFxuICAgICAgcHVibGljSXA6IGluc3RhbmNlPy5QdWJsaWNJcEFkZHJlc3MsXG4gICAgICBwcml2YXRlSXA6IGluc3RhbmNlPy5Qcml2YXRlSXBBZGRyZXNzLFxuICAgIH07XG4gIH0gY2F0Y2gge1xuICAgIHJldHVybiB7IHN0YXRlOiAndW5rbm93bicgfTtcbiAgfVxufVxuXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gaGFuZGxlcihldmVudDogQVBJR2F0ZXdheVByb3h5RXZlbnQpOiBQcm9taXNlPEFQSUdhdGV3YXlQcm94eVJlc3VsdD4ge1xuICBjb25zdCBwYXRoID0gZXZlbnQucGF0aDtcbiAgY29uc3QgbWV0aG9kID0gZXZlbnQuaHR0cE1ldGhvZDtcbiAgY29uc3QgcGF0aFBhcmFtcyA9IGV2ZW50LnBhdGhQYXJhbWV0ZXJzO1xuICBjb25zdCBxdWVyeVBhcmFtcyA9IGV2ZW50LnF1ZXJ5U3RyaW5nUGFyYW1ldGVycyB8fCB7fTtcbiAgY29uc3QgYXV0aENvbnRleHQgPSBnZXRBdXRoQ29udGV4dChldmVudCk7XG5cbiAgdHJ5IHtcbiAgICAvLyBHRVQgL2xhYnMgLSBMaXN0IHVzZXIncyBsYWJzIG9yIGFsbCBsYWJzIChhZG1pbilcbiAgICBpZiAobWV0aG9kID09PSAnR0VUJyAmJiBwYXRoID09PSAnL2xhYnMnKSB7XG4gICAgICBjb25zdCBzYW5kYm94SWQgPSBxdWVyeVBhcmFtcy5zYW5kYm94SWQ7XG4gICAgICBjb25zdCBhbGwgPSBxdWVyeVBhcmFtcy5hbGw7XG4gICAgICBcbiAgICAgIC8vIEFkbWluOiBsaXN0IGFsbCBsYWJzIChyZXF1aXJlcyBhZG1pbilcbiAgICAgIGlmIChhbGwgPT09ICd0cnVlJykge1xuICAgICAgICBjb25zdCBhZG1pbkNoZWNrID0gcmVxdWlyZUFkbWluKGV2ZW50KTtcbiAgICAgICAgaWYgKCFhZG1pbkNoZWNrLmF1dGhvcml6ZWQpIHtcbiAgICAgICAgICByZXR1cm4gcmVzcG9uc2UoNDAzLCB7IGVycm9yOiBhZG1pbkNoZWNrLmVycm9yIH0pO1xuICAgICAgICB9XG4gICAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IGRvY0NsaWVudC5zZW5kKG5ldyBTY2FuQ29tbWFuZCh7XG4gICAgICAgICAgVGFibGVOYW1lOiBMQUJTX1RBQkxFLFxuICAgICAgICB9KSk7XG4gICAgICAgIHJldHVybiByZXNwb25zZSgyMDAsIHsgbGFiczogcmVzdWx0Lkl0ZW1zIHx8IFtdIH0pO1xuICAgICAgfVxuICAgICAgXG4gICAgICBpZiAoc2FuZGJveElkKSB7XG4gICAgICAgIGNvbnN0IGxhYnMgPSBhd2FpdCBnZXRMYWJzQnlTYW5kYm94KHNhbmRib3hJZCk7XG4gICAgICAgIHJldHVybiByZXNwb25zZSgyMDAsIHsgbGFicyB9KTtcbiAgICAgIH1cbiAgICAgIFxuICAgICAgLy8gVXNlIGF1dGhlbnRpY2F0ZWQgdXNlcidzIElEXG4gICAgICBpZiAoYXV0aENvbnRleHQuZW1haWwpIHtcbiAgICAgICAgY29uc3QgbGFicyA9IGF3YWl0IGxpc3RVc2VyTGFicyhhdXRoQ29udGV4dC5lbWFpbCk7XG4gICAgICAgIHJldHVybiByZXNwb25zZSgyMDAsIHsgbGFicyB9KTtcbiAgICAgIH1cbiAgICAgIHJldHVybiByZXNwb25zZSg0MDAsIHsgZXJyb3I6ICdDb3VsZCBub3QgZGV0ZXJtaW5lIHVzZXIgaWRlbnRpdHknIH0pO1xuICAgIH1cblxuICAgIC8vIFBPU1QgL2xhYnMgLSBDcmVhdGUgYSBuZXcgbGFiIGluIHVzZXIncyBzYW5kYm94XG4gICAgaWYgKG1ldGhvZCA9PT0gJ1BPU1QnICYmIHBhdGggPT09ICcvbGFicycpIHtcbiAgICAgIGNvbnN0IGJvZHkgPSBKU09OLnBhcnNlKGV2ZW50LmJvZHkgfHwgJ3t9Jyk7XG4gICAgICBcbiAgICAgIGlmICghYm9keS5zYW5kYm94SWQgfHwgIWJvZHkuY291cnNlSWQgfHwgIWJvZHkudXNlcklkKSB7XG4gICAgICAgIHJldHVybiByZXNwb25zZSg0MDAsIHsgZXJyb3I6ICdzYW5kYm94SWQsIGNvdXJzZUlkLCBhbmQgdXNlcklkIGFyZSByZXF1aXJlZCcgfSk7XG4gICAgICB9XG5cbiAgICAgIC8vIEdldCBzYW5kYm94IHRvIHZlcmlmeSBvd25lcnNoaXAgYW5kIGdldCByb2xlXG4gICAgICBjb25zdCBzYW5kYm94ID0gYXdhaXQgZ2V0U2FuZGJveChib2R5LnNhbmRib3hJZCk7XG4gICAgICBpZiAoIXNhbmRib3gpIHtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDQwNCwgeyBlcnJvcjogJ1NhbmRib3ggbm90IGZvdW5kJyB9KTtcbiAgICAgIH1cbiAgICAgIGlmIChzYW5kYm94Lm93bmVySWQgIT09IGJvZHkudXNlcklkICYmIHNhbmRib3gub3duZXJFbWFpbCAhPT0gYm9keS51c2VyRW1haWwpIHtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDQwMywgeyBlcnJvcjogJ05vdCBhdXRob3JpemVkIHRvIGNyZWF0ZSBsYWIgaW4gdGhpcyBzYW5kYm94JyB9KTtcbiAgICAgIH1cbiAgICAgIGlmIChzYW5kYm94LnN0YXR1cyAhPT0gJ0FDVElWRScpIHtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDQwMCwgeyBlcnJvcjogJ1NhbmRib3ggaXMgbm90IGFjdGl2ZScgfSk7XG4gICAgICB9XG4gICAgICAvLyBOb3RlOiByb2xlQXJuIGlzIG9wdGlvbmFsIGZvciBkZW1vIC0gbGFicyB3aWxsIGJlIGNyZWF0ZWQgYnV0IEVDMiB3b24ndCBiZSBwcm92aXNpb25lZFxuICAgICAgY29uc3QgaGFzUm9sZSA9ICEhc2FuZGJveC5yb2xlQXJuO1xuXG4gICAgICBjb25zdCBub3cgPSBuZXcgRGF0ZSgpO1xuICAgICAgY29uc3QgZXhwaXJlc0F0ID0gbmV3IERhdGUobm93LmdldFRpbWUoKSArIDQgKiA2MCAqIDYwICogMTAwMCk7IC8vIDQgaG91cnNcblxuICAgICAgY29uc3QgbGFiOiBMYWIgPSB7XG4gICAgICAgIGlkOiBnZW5lcmF0ZUlkKCksXG4gICAgICAgIHNhbmRib3hJZDogYm9keS5zYW5kYm94SWQsXG4gICAgICAgIGNvdXJzZUlkOiBib2R5LmNvdXJzZUlkLFxuICAgICAgICBjb3Vyc2VOYW1lOiBib2R5LmNvdXJzZU5hbWUgfHwgJ0xhYicsXG4gICAgICAgIG1vZHVsZUlkOiBib2R5Lm1vZHVsZUlkLFxuICAgICAgICB1c2VySWQ6IGJvZHkudXNlcklkLFxuICAgICAgICB1c2VyRW1haWw6IGJvZHkudXNlckVtYWlsIHx8ICcnLFxuICAgICAgICBpbnN0YW5jZVN0YXRlOiAncHJvdmlzaW9uaW5nJyxcbiAgICAgICAgY3JlYXRlZEF0OiBub3cudG9JU09TdHJpbmcoKSxcbiAgICAgICAgZXhwaXJlc0F0OiBleHBpcmVzQXQudG9JU09TdHJpbmcoKSxcbiAgICAgICAgbGFiQ29uZmlnOiB7XG4gICAgICAgICAgaW5zdGFuY2VUeXBlOiBib2R5Lmluc3RhbmNlVHlwZSB8fCAndDMubWljcm8nLFxuICAgICAgICAgIGFtaUlkOiBib2R5LmFtaUlkIHx8IFJFR0lPTl9BTUlTW3Byb2Nlc3MuZW52LkFXU19SRUdJT04gfHwgJ2FwLXNvdXRoLTEnXSB8fCAnYW1pLTBlMzVkZGFiMDU5NTVjZjU3JyxcbiAgICAgICAgICBzZXR1cFNjcmlwdDogYm9keS5zZXR1cFNjcmlwdCxcbiAgICAgICAgICB0b29sczogYm9keS50b29scyB8fCBbJ3B5dGhvbiddLFxuICAgICAgICB9LFxuICAgICAgfTtcblxuICAgICAgLy8gU2F2ZSBsYWIgZmlyc3RcbiAgICAgIGF3YWl0IHNhdmVMYWIobGFiKTtcblxuICAgICAgLy8gUHJvdmlzaW9uIEVDMiAtIHVzZSBzYW5kYm94IHJvbGUgaWYgYXZhaWxhYmxlLCBvdGhlcndpc2UgdXNlIExhbWJkYSdzIHJvbGUgKGN1cnJlbnQgYWNjb3VudClcbiAgICAgIHRyeSB7XG4gICAgICAgIGxldCBlYzJDbGllbnQ6IEVDMkNsaWVudDtcbiAgICAgICAgaWYgKGhhc1JvbGUgJiYgc2FuZGJveC5yb2xlQXJuKSB7XG4gICAgICAgICAgZWMyQ2xpZW50ID0gYXdhaXQgZ2V0RUMyQ2xpZW50Rm9yU2FuZGJveChzYW5kYm94LnJvbGVBcm4pO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgIC8vIFVzZSBMYW1iZGEncyBkZWZhdWx0IGNyZWRlbnRpYWxzIChjdXJyZW50IGFjY291bnQpXG4gICAgICAgICAgZWMyQ2xpZW50ID0gbmV3IEVDMkNsaWVudCh7fSk7XG4gICAgICAgIH1cbiAgICAgICAgXG4gICAgICAgIGNvbnN0IGluc3RhbmNlSWQgPSBhd2FpdCBwcm92aXNpb25MYWJJbnN0YW5jZShsYWIsIGVjMkNsaWVudCk7XG4gICAgICAgIGxhYi5pbnN0YW5jZUlkID0gaW5zdGFuY2VJZDtcbiAgICAgICAgbGFiLmluc3RhbmNlU3RhdGUgPSAncGVuZGluZyc7XG4gICAgICAgIGF3YWl0IHNhdmVMYWIobGFiKTtcbiAgICAgIH0gY2F0Y2ggKGVycikge1xuICAgICAgICBsYWIuaW5zdGFuY2VTdGF0ZSA9ICdmYWlsZWQnO1xuICAgICAgICBsYWIuZXJyb3JNZXNzYWdlID0gZXJyIGluc3RhbmNlb2YgRXJyb3IgPyBlcnIubWVzc2FnZSA6ICdGYWlsZWQgdG8gcHJvdmlzaW9uJztcbiAgICAgICAgYXdhaXQgc2F2ZUxhYihsYWIpO1xuICAgICAgfVxuXG4gICAgICByZXR1cm4gcmVzcG9uc2UoMjAxLCB7IG1lc3NhZ2U6ICdMYWIgY3JlYXRlZCcsIGxhYiB9KTtcbiAgICB9XG5cbiAgICAvLyBHRVQgL2xhYnMve2lkfSAtIEdldCBsYWIgZGV0YWlsc1xuICAgIGlmIChtZXRob2QgPT09ICdHRVQnICYmIHBhdGhQYXJhbXM/LmlkKSB7XG4gICAgICBjb25zdCBsYWIgPSBhd2FpdCBnZXRMYWIocGF0aFBhcmFtcy5pZCk7XG4gICAgICBpZiAoIWxhYikge1xuICAgICAgICByZXR1cm4gcmVzcG9uc2UoNDA0LCB7IGVycm9yOiAnTGFiIG5vdCBmb3VuZCcgfSk7XG4gICAgICB9XG5cbiAgICAgIC8vIFVwZGF0ZSBpbnN0YW5jZSBzdGF0dXMgaWYgd2UgaGF2ZSBhbiBpbnN0YW5jZVxuICAgICAgaWYgKGxhYi5pbnN0YW5jZUlkKSB7XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgY29uc3Qgc2FuZGJveCA9IGxhYi5zYW5kYm94SWQgPyBhd2FpdCBnZXRTYW5kYm94KGxhYi5zYW5kYm94SWQpIDogbnVsbDtcbiAgICAgICAgICAvLyBVc2Ugc2FuZGJveCByb2xlIGlmIGF2YWlsYWJsZSwgb3RoZXJ3aXNlIHVzZSBMYW1iZGEncyBkZWZhdWx0IGNyZWRlbnRpYWxzXG4gICAgICAgICAgY29uc3QgZWMyQ2xpZW50ID0gc2FuZGJveD8ucm9sZUFybiBcbiAgICAgICAgICAgID8gYXdhaXQgZ2V0RUMyQ2xpZW50Rm9yU2FuZGJveChzYW5kYm94LnJvbGVBcm4pXG4gICAgICAgICAgICA6IG5ldyBFQzJDbGllbnQoe30pO1xuICAgICAgICAgIFxuICAgICAgICAgIGNvbnN0IHN0YXR1cyA9IGF3YWl0IGdldEluc3RhbmNlU3RhdHVzKGVjMkNsaWVudCwgbGFiLmluc3RhbmNlSWQpO1xuICAgICAgICAgIGxhYi5pbnN0YW5jZVN0YXRlID0gc3RhdHVzLnN0YXRlIGFzIExhYlsnaW5zdGFuY2VTdGF0ZSddO1xuICAgICAgICAgIGxhYi5wdWJsaWNJcCA9IHN0YXR1cy5wdWJsaWNJcDtcbiAgICAgICAgICBsYWIucHJpdmF0ZUlwID0gc3RhdHVzLnByaXZhdGVJcDtcbiAgICAgICAgICBcbiAgICAgICAgICAvLyBHZW5lcmF0ZSBTU00gc2Vzc2lvbiBVUkwgZm9yIGJyb3dzZXIgdGVybWluYWxcbiAgICAgICAgICBpZiAoc3RhdHVzLnN0YXRlID09PSAncnVubmluZycpIHtcbiAgICAgICAgICAgIGNvbnN0IHJlZ2lvbiA9IHByb2Nlc3MuZW52LkFXU19SRUdJT04gfHwgJ3VzLWVhc3QtMSc7XG4gICAgICAgICAgICBsYWIuc3NtU2Vzc2lvblVybCA9IGBodHRwczovLyR7cmVnaW9ufS5jb25zb2xlLmF3cy5hbWF6b24uY29tL3N5c3RlbXMtbWFuYWdlci9zZXNzaW9uLW1hbmFnZXIvJHtsYWIuaW5zdGFuY2VJZH0/cmVnaW9uPSR7cmVnaW9ufWA7XG4gICAgICAgICAgfVxuICAgICAgICAgIFxuICAgICAgICAgIGF3YWl0IHNhdmVMYWIobGFiKTtcbiAgICAgICAgfSBjYXRjaCAoZXJyKSB7XG4gICAgICAgICAgY29uc29sZS5sb2coJ1N0YXR1cyB1cGRhdGUgZXJyb3I6JywgZXJyKTtcbiAgICAgICAgICAvLyBJZ25vcmUgc3RhdHVzIHVwZGF0ZSBlcnJvcnNcbiAgICAgICAgfVxuICAgICAgfVxuXG4gICAgICByZXR1cm4gcmVzcG9uc2UoMjAwLCB7IGxhYiB9KTtcbiAgICB9XG5cbiAgICAvLyBQT1NUIC9sYWJzL3tpZH0vc3RhcnQgLSBTdGFydCBsYWIgaW5zdGFuY2VcbiAgICBpZiAobWV0aG9kID09PSAnUE9TVCcgJiYgcGF0aFBhcmFtcz8uaWQgJiYgcGF0aC5lbmRzV2l0aCgnL3N0YXJ0JykpIHtcbiAgICAgIGNvbnN0IGxhYiA9IGF3YWl0IGdldExhYihwYXRoUGFyYW1zLmlkKTtcbiAgICAgIGlmICghbGFiKSByZXR1cm4gcmVzcG9uc2UoNDA0LCB7IGVycm9yOiAnTGFiIG5vdCBmb3VuZCcgfSk7XG4gICAgICBpZiAoIWxhYi5pbnN0YW5jZUlkKSByZXR1cm4gcmVzcG9uc2UoNDAwLCB7IGVycm9yOiAnTGFiIGhhcyBubyBpbnN0YW5jZScgfSk7XG5cbiAgICAgIGNvbnN0IHNhbmRib3ggPSBhd2FpdCBnZXRTYW5kYm94KGxhYi5zYW5kYm94SWQpO1xuICAgICAgLy8gVXNlIHNhbmRib3ggcm9sZSBpZiBhdmFpbGFibGUsIG90aGVyd2lzZSB1c2UgTGFtYmRhJ3MgZGVmYXVsdCBjcmVkZW50aWFsc1xuICAgICAgY29uc3QgZWMyQ2xpZW50ID0gc2FuZGJveD8ucm9sZUFybiBcbiAgICAgICAgPyBhd2FpdCBnZXRFQzJDbGllbnRGb3JTYW5kYm94KHNhbmRib3gucm9sZUFybilcbiAgICAgICAgOiBuZXcgRUMyQ2xpZW50KHt9KTtcblxuICAgICAgYXdhaXQgZWMyQ2xpZW50LnNlbmQobmV3IFN0YXJ0SW5zdGFuY2VzQ29tbWFuZCh7IEluc3RhbmNlSWRzOiBbbGFiLmluc3RhbmNlSWRdIH0pKTtcbiAgICAgIFxuICAgICAgbGFiLmluc3RhbmNlU3RhdGUgPSAncGVuZGluZyc7XG4gICAgICBhd2FpdCBzYXZlTGFiKGxhYik7XG5cbiAgICAgIHJldHVybiByZXNwb25zZSgyMDAsIHsgbWVzc2FnZTogJ0xhYiBzdGFydGluZycsIGxhYiB9KTtcbiAgICB9XG5cbiAgICAvLyBQT1NUIC9sYWJzL3tpZH0vc3RvcCAtIFN0b3AgbGFiIGluc3RhbmNlXG4gICAgaWYgKG1ldGhvZCA9PT0gJ1BPU1QnICYmIHBhdGhQYXJhbXM/LmlkICYmIHBhdGguZW5kc1dpdGgoJy9zdG9wJykpIHtcbiAgICAgIGNvbnN0IGxhYiA9IGF3YWl0IGdldExhYihwYXRoUGFyYW1zLmlkKTtcbiAgICAgIGlmICghbGFiKSByZXR1cm4gcmVzcG9uc2UoNDA0LCB7IGVycm9yOiAnTGFiIG5vdCBmb3VuZCcgfSk7XG4gICAgICBpZiAoIWxhYi5pbnN0YW5jZUlkKSByZXR1cm4gcmVzcG9uc2UoNDAwLCB7IGVycm9yOiAnTGFiIGhhcyBubyBpbnN0YW5jZScgfSk7XG5cbiAgICAgIGNvbnN0IHNhbmRib3ggPSBhd2FpdCBnZXRTYW5kYm94KGxhYi5zYW5kYm94SWQpO1xuICAgICAgLy8gVXNlIHNhbmRib3ggcm9sZSBpZiBhdmFpbGFibGUsIG90aGVyd2lzZSB1c2UgTGFtYmRhJ3MgZGVmYXVsdCBjcmVkZW50aWFsc1xuICAgICAgY29uc3QgZWMyQ2xpZW50ID0gc2FuZGJveD8ucm9sZUFybiBcbiAgICAgICAgPyBhd2FpdCBnZXRFQzJDbGllbnRGb3JTYW5kYm94KHNhbmRib3gucm9sZUFybilcbiAgICAgICAgOiBuZXcgRUMyQ2xpZW50KHt9KTtcblxuICAgICAgYXdhaXQgZWMyQ2xpZW50LnNlbmQobmV3IFN0b3BJbnN0YW5jZXNDb21tYW5kKHsgSW5zdGFuY2VJZHM6IFtsYWIuaW5zdGFuY2VJZF0gfSkpO1xuICAgICAgXG4gICAgICBsYWIuaW5zdGFuY2VTdGF0ZSA9ICdzdG9wcGluZyc7XG4gICAgICBhd2FpdCBzYXZlTGFiKGxhYik7XG5cbiAgICAgIHJldHVybiByZXNwb25zZSgyMDAsIHsgbWVzc2FnZTogJ0xhYiBzdG9wcGluZycsIGxhYiB9KTtcbiAgICB9XG5cbiAgICAvLyBQT1NUIC9sYWJzL3tpZH0vd2hpdGVsaXN0IC0gV2hpdGVsaXN0IElQIGZvciBTU0ggYWNjZXNzXG4gICAgaWYgKG1ldGhvZCA9PT0gJ1BPU1QnICYmIHBhdGhQYXJhbXM/LmlkICYmIHBhdGguZW5kc1dpdGgoJy93aGl0ZWxpc3QnKSkge1xuICAgICAgY29uc3QgbGFiID0gYXdhaXQgZ2V0TGFiKHBhdGhQYXJhbXMuaWQpO1xuICAgICAgaWYgKCFsYWIpIHJldHVybiByZXNwb25zZSg0MDQsIHsgZXJyb3I6ICdMYWIgbm90IGZvdW5kJyB9KTtcblxuICAgICAgY29uc3QgYm9keSA9IEpTT04ucGFyc2UoZXZlbnQuYm9keSB8fCAne30nKTtcbiAgICAgIGNvbnN0IGlwQWRkcmVzcyA9IGJvZHkuaXBBZGRyZXNzO1xuICAgICAgXG4gICAgICBpZiAoIWlwQWRkcmVzcyB8fCAhaXBBZGRyZXNzLm1hdGNoKC9eXFxkezEsM31cXC5cXGR7MSwzfVxcLlxcZHsxLDN9XFwuXFxkezEsM30kLykpIHtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDQwMCwgeyBlcnJvcjogJ1ZhbGlkIElQIGFkZHJlc3MgcmVxdWlyZWQnIH0pO1xuICAgICAgfVxuXG4gICAgICAvLyBJbiBkZW1vIG1vZGUsIGp1c3QgYWNrbm93bGVkZ2UgdGhlIHJlcXVlc3RcbiAgICAgIGlmICghbGFiLmluc3RhbmNlSWQpIHtcbiAgICAgICAgcmV0dXJuIHJlc3BvbnNlKDIwMCwgeyBcbiAgICAgICAgICBtZXNzYWdlOiBgSVAgJHtpcEFkZHJlc3N9IHdoaXRlbGlzdGVkIGZvciBTU0ggYWNjZXNzIChkZW1vIG1vZGUpYCxcbiAgICAgICAgICBpcEFkZHJlc3MsXG4gICAgICAgIH0pO1xuICAgICAgfVxuXG4gICAgICAvLyBGb3IgcmVhbCBpbnN0YW5jZXMsIGFkZCBzZWN1cml0eSBncm91cCBydWxlXG4gICAgICBjb25zdCBzYW5kYm94ID0gYXdhaXQgZ2V0U2FuZGJveChsYWIuc2FuZGJveElkKTtcbiAgICAgIGlmIChzYW5kYm94Py5yb2xlQXJuKSB7XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgY29uc3QgZWMyQ2xpZW50ID0gYXdhaXQgZ2V0RUMyQ2xpZW50Rm9yU2FuZGJveChzYW5kYm94LnJvbGVBcm4pO1xuICAgICAgICAgIC8vIEdldCBpbnN0YW5jZSBzZWN1cml0eSBncm91cHMgYW5kIGFkZCBTU0ggcnVsZVxuICAgICAgICAgIGNvbnN0IGRlc2NyaWJlUmVzdWx0ID0gYXdhaXQgZWMyQ2xpZW50LnNlbmQobmV3IERlc2NyaWJlSW5zdGFuY2VzQ29tbWFuZCh7XG4gICAgICAgICAgICBJbnN0YW5jZUlkczogW2xhYi5pbnN0YW5jZUlkXSxcbiAgICAgICAgICB9KSk7XG4gICAgICAgICAgY29uc3Qgc2VjdXJpdHlHcm91cHMgPSBkZXNjcmliZVJlc3VsdC5SZXNlcnZhdGlvbnM/LlswXT8uSW5zdGFuY2VzPy5bMF0/LlNlY3VyaXR5R3JvdXBzO1xuICAgICAgICAgIFxuICAgICAgICAgIGlmIChzZWN1cml0eUdyb3VwcyAmJiBzZWN1cml0eUdyb3Vwcy5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgICBjb25zdCB7IEF1dGhvcml6ZVNlY3VyaXR5R3JvdXBJbmdyZXNzQ29tbWFuZCB9ID0gYXdhaXQgaW1wb3J0KCdAYXdzLXNkay9jbGllbnQtZWMyJyk7XG4gICAgICAgICAgICBhd2FpdCBlYzJDbGllbnQuc2VuZChuZXcgQXV0aG9yaXplU2VjdXJpdHlHcm91cEluZ3Jlc3NDb21tYW5kKHtcbiAgICAgICAgICAgICAgR3JvdXBJZDogc2VjdXJpdHlHcm91cHNbMF0uR3JvdXBJZCxcbiAgICAgICAgICAgICAgSXBQZXJtaXNzaW9uczogW3tcbiAgICAgICAgICAgICAgICBJcFByb3RvY29sOiAndGNwJyxcbiAgICAgICAgICAgICAgICBGcm9tUG9ydDogMjIsXG4gICAgICAgICAgICAgICAgVG9Qb3J0OiAyMixcbiAgICAgICAgICAgICAgICBJcFJhbmdlczogW3sgQ2lkcklwOiBgJHtpcEFkZHJlc3N9LzMyYCwgRGVzY3JpcHRpb246IGBTU0ggYWNjZXNzIGZvciAke2xhYi51c2VySWR9YCB9XSxcbiAgICAgICAgICAgICAgfV0sXG4gICAgICAgICAgICB9KSk7XG4gICAgICAgICAgfVxuICAgICAgICB9IGNhdGNoIChlcnIpIHtcbiAgICAgICAgICAvLyBNYXkgZmFpbCBpZiBydWxlIGFscmVhZHkgZXhpc3RzIC0gdGhhdCdzIG9rXG4gICAgICAgICAgY29uc29sZS5sb2coJ1NlY3VyaXR5IGdyb3VwIHVwZGF0ZTonLCBlcnIpO1xuICAgICAgICB9XG4gICAgICB9XG5cbiAgICAgIHJldHVybiByZXNwb25zZSgyMDAsIHsgXG4gICAgICAgIG1lc3NhZ2U6IGBJUCAke2lwQWRkcmVzc30gd2hpdGVsaXN0ZWQgZm9yIFNTSCBhY2Nlc3NgLFxuICAgICAgICBpcEFkZHJlc3MsXG4gICAgICB9KTtcbiAgICB9XG5cbiAgICAvLyBERUxFVEUgL2xhYnMve2lkfSAtIFRlcm1pbmF0ZSBsYWJcbiAgICBpZiAobWV0aG9kID09PSAnREVMRVRFJyAmJiBwYXRoUGFyYW1zPy5pZCkge1xuICAgICAgY29uc3QgbGFiID0gYXdhaXQgZ2V0TGFiKHBhdGhQYXJhbXMuaWQpO1xuICAgICAgaWYgKCFsYWIpIHJldHVybiByZXNwb25zZSg0MDQsIHsgZXJyb3I6ICdMYWIgbm90IGZvdW5kJyB9KTtcblxuICAgICAgLy8gVGVybWluYXRlIEVDMiBpZiBleGlzdHNcbiAgICAgIGlmIChsYWIuaW5zdGFuY2VJZCkge1xuICAgICAgICB0cnkge1xuICAgICAgICAgIGNvbnN0IHNhbmRib3ggPSBsYWIuc2FuZGJveElkID8gYXdhaXQgZ2V0U2FuZGJveChsYWIuc2FuZGJveElkKSA6IG51bGw7XG4gICAgICAgICAgLy8gVXNlIHNhbmRib3ggcm9sZSBpZiBhdmFpbGFibGUsIG90aGVyd2lzZSB1c2UgTGFtYmRhJ3MgZGVmYXVsdCBjcmVkZW50aWFsc1xuICAgICAgICAgIGNvbnN0IGVjMkNsaWVudCA9IHNhbmRib3g/LnJvbGVBcm4gXG4gICAgICAgICAgICA/IGF3YWl0IGdldEVDMkNsaWVudEZvclNhbmRib3goc2FuZGJveC5yb2xlQXJuKVxuICAgICAgICAgICAgOiBuZXcgRUMyQ2xpZW50KHt9KTtcbiAgICAgICAgICBhd2FpdCBlYzJDbGllbnQuc2VuZChuZXcgVGVybWluYXRlSW5zdGFuY2VzQ29tbWFuZCh7IEluc3RhbmNlSWRzOiBbbGFiLmluc3RhbmNlSWRdIH0pKTtcbiAgICAgICAgfSBjYXRjaCB7XG4gICAgICAgICAgLy8gQ29udGludWUgZXZlbiBpZiB0ZXJtaW5hdGlvbiBmYWlsc1xuICAgICAgICB9XG4gICAgICB9XG5cbiAgICAgIGF3YWl0IGRlbGV0ZUxhYihsYWIuaWQpO1xuICAgICAgcmV0dXJuIHJlc3BvbnNlKDIwMCwgeyBtZXNzYWdlOiAnTGFiIHRlcm1pbmF0ZWQnIH0pO1xuICAgIH1cblxuICAgIHJldHVybiByZXNwb25zZSg0MDQsIHsgZXJyb3I6ICdOb3QgZm91bmQnIH0pO1xuXG4gIH0gY2F0Y2ggKGVycm9yKSB7XG4gICAgY29uc29sZS5lcnJvcignTGFiIGhhbmRsZXIgZXJyb3I6JywgZXJyb3IpO1xuICAgIHJldHVybiByZXNwb25zZSg1MDAsIHsgZXJyb3I6IGVycm9yIGluc3RhbmNlb2YgRXJyb3IgPyBlcnJvci5tZXNzYWdlIDogJ0ludGVybmFsIHNlcnZlciBlcnJvcicgfSk7XG4gIH1cbn1cbiJdfQ==