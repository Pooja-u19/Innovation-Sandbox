"use strict";
/**
 * Lambda handler for syncing Lab EC2 instance status
 * Runs on a schedule to keep DynamoDB in sync with actual EC2 state
 *
 * This ensures the frontend always shows accurate instance status
 * without relying on user-triggered refreshes.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.handler = handler;
const client_dynamodb_1 = require("@aws-sdk/client-dynamodb");
const lib_dynamodb_1 = require("@aws-sdk/lib-dynamodb");
const client_sts_1 = require("@aws-sdk/client-sts");
const client_ec2_1 = require("@aws-sdk/client-ec2");
const dynamoClient = new client_dynamodb_1.DynamoDBClient({});
const docClient = lib_dynamodb_1.DynamoDBDocumentClient.from(dynamoClient, {
    marshallOptions: {
        removeUndefinedValues: true,
    },
});
const stsClient = new client_sts_1.STSClient({});
const LABS_TABLE = process.env.LABS_TABLE_NAME || 'SandboxLabs';
const SANDBOX_TABLE = process.env.SANDBOX_TABLE_NAME || 'SandboxState';
async function getSandbox(sandboxId) {
    const result = await docClient.send(new lib_dynamodb_1.GetCommand({
        TableName: SANDBOX_TABLE,
        Key: { sandboxId },
    }));
    return result.Item;
}
async function getEC2ClientForSandbox(roleArn) {
    const assumeRoleResult = await stsClient.send(new client_sts_1.AssumeRoleCommand({
        RoleArn: roleArn,
        RoleSessionName: 'LabStatusSync',
        DurationSeconds: 900,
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
    catch (err) {
        console.error(`Failed to get status for instance ${instanceId}:`, err);
        return { state: 'unknown' };
    }
}
async function handler() {
    console.log('Starting lab status sync...');
    // Get all labs that have an instance and are in a transitional state
    const transitionalStates = ['pending', 'provisioning', 'stopping', 'starting', 'shutting-down'];
    const result = await docClient.send(new lib_dynamodb_1.ScanCommand({
        TableName: LABS_TABLE,
    }));
    const labs = (result.Items || []);
    const labsToSync = labs.filter(lab => lab.instanceId && transitionalStates.includes(lab.instanceState));
    console.log(`Found ${labsToSync.length} labs in transitional state to sync`);
    let updated = 0;
    let errors = 0;
    // Group labs by sandbox for efficient role assumption
    const labsBySandbox = new Map();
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
                : new client_ec2_1.EC2Client({});
            for (const lab of sandboxLabs) {
                try {
                    if (!lab.instanceId)
                        continue;
                    const status = await getInstanceStatus(ec2Client, lab.instanceId);
                    // Only update if state changed
                    if (status.state !== lab.instanceState ||
                        status.publicIp !== lab.publicIp ||
                        status.privateIp !== lab.privateIp) {
                        const region = process.env.AWS_REGION || 'ap-south-1';
                        const updatedLab = {
                            ...lab,
                            instanceState: status.state,
                            publicIp: status.publicIp,
                            privateIp: status.privateIp,
                        };
                        // Generate SSM session URL for running instances
                        if (status.state === 'running' && lab.instanceId) {
                            updatedLab.ssmSessionUrl = `https://${region}.console.aws.amazon.com/systems-manager/session-manager/${lab.instanceId}?region=${region}`;
                        }
                        await docClient.send(new lib_dynamodb_1.PutCommand({
                            TableName: LABS_TABLE,
                            Item: updatedLab,
                        }));
                        console.log(`Updated lab ${lab.id}: ${lab.instanceState} -> ${status.state}`);
                        updated++;
                    }
                }
                catch (err) {
                    console.error(`Failed to sync lab ${lab.id}:`, err);
                    errors++;
                }
            }
        }
        catch (err) {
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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibGFiLXN0YXR1cy1zeW5jLWhhbmRsZXIuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi9zcmMvaGFuZGxlcnMvbGFiLXN0YXR1cy1zeW5jLWhhbmRsZXIudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOzs7Ozs7R0FNRzs7QUFxRkgsMEJBdUZDO0FBMUtELDhEQUEwRDtBQUMxRCx3REFBb0c7QUFDcEcsb0RBQW1FO0FBQ25FLG9EQUEwRTtBQUUxRSxNQUFNLFlBQVksR0FBRyxJQUFJLGdDQUFjLENBQUMsRUFBRSxDQUFDLENBQUM7QUFDNUMsTUFBTSxTQUFTLEdBQUcscUNBQXNCLENBQUMsSUFBSSxDQUFDLFlBQVksRUFBRTtJQUMxRCxlQUFlLEVBQUU7UUFDZixxQkFBcUIsRUFBRSxJQUFJO0tBQzVCO0NBQ0YsQ0FBQyxDQUFDO0FBQ0gsTUFBTSxTQUFTLEdBQUcsSUFBSSxzQkFBUyxDQUFDLEVBQUUsQ0FBQyxDQUFDO0FBRXBDLE1BQU0sVUFBVSxHQUFHLE9BQU8sQ0FBQyxHQUFHLENBQUMsZUFBZSxJQUFJLGFBQWEsQ0FBQztBQUNoRSxNQUFNLGFBQWEsR0FBRyxPQUFPLENBQUMsR0FBRyxDQUFDLGtCQUFrQixJQUFJLGNBQWMsQ0FBQztBQW1CdkUsS0FBSyxVQUFVLFVBQVUsQ0FBQyxTQUFpQjtJQUN6QyxNQUFNLE1BQU0sR0FBRyxNQUFNLFNBQVMsQ0FBQyxJQUFJLENBQUMsSUFBSSx5QkFBVSxDQUFDO1FBQ2pELFNBQVMsRUFBRSxhQUFhO1FBQ3hCLEdBQUcsRUFBRSxFQUFFLFNBQVMsRUFBRTtLQUNuQixDQUFDLENBQUMsQ0FBQztJQUNKLE9BQU8sTUFBTSxDQUFDLElBQXNCLENBQUM7QUFDdkMsQ0FBQztBQUVELEtBQUssVUFBVSxzQkFBc0IsQ0FBQyxPQUFlO0lBQ25ELE1BQU0sZ0JBQWdCLEdBQUcsTUFBTSxTQUFTLENBQUMsSUFBSSxDQUFDLElBQUksOEJBQWlCLENBQUM7UUFDbEUsT0FBTyxFQUFFLE9BQU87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RyxXQUFXLE1BQU0sMkRBQTJELEdBQUcsQ0FBQyxVQUFVLFdBQVcsTUFBTSxFQUFFLENBQUM7d0JBQzNJLENBQUM7d0JBRUQsTUFBTSxTQUFTLENBQUMsSUFBSSxDQUFDLElBQUkseUJBQVUsQ0FBQzs0QkFDbEMsU0FBUyxFQUFFLFVBQVU7NEJBQ3JCLElBQUksRUFBRSxVQUFVO3lCQUNqQixDQUFDLENBQUMsQ0FBQzt3QkFFSixPQUFPLENBQUMsR0FBRyxDQUFDLGVBQWUsR0FBRyxDQUFDLEVBQUUsS0FBSyxHQUFHLENBQUMsYUFBYSxPQUFPLE1BQU0sQ0FBQyxLQUFLLEVBQUUsQ0FBQyxDQUFDO3dCQUM5RSxPQUFPLEVBQUUsQ0FBQztvQkFDWixDQUFDO2dCQUNILENBQUM7Z0JBQUMsT0FBTyxHQUFHLEVBQUUsQ0FBQztvQkFDYixPQUFPLENBQUMsS0FBSyxDQUFDLHNCQUFzQixHQUFHLENBQUMsRUFBRSxHQUFHLEVBQUUsR0FBRyxDQUFDLENBQUM7b0JBQ3BELE1BQU0sRUFBRSxDQUFDO2dCQUNYLENBQUM7WUFDSCxDQUFDO1FBQ0gsQ0FBQztRQUFDLE9BQU8sR0FBRyxFQUFFLENBQUM7WUFDYixPQUFPLENBQUMsS0FBSyxDQUFDLDZCQUE2QixTQUFTLEdBQUcsRUFBRSxHQUFHLENBQUMsQ0FBQztZQUM5RCxNQUFNLEVBQUUsQ0FBQztRQUNYLENBQUM7SUFDSCxDQUFDO0lBRUQsTUFBTSxPQUFPLEdBQUcsc0NBQXNDLE9BQU8sYUFBYSxNQUFNLEVBQUUsQ0FBQztJQUNuRixPQUFPLENBQUMsR0FBRyxDQUFDLE9BQU8sQ0FBQyxDQUFDO0lBRXJCLE9BQU87UUFDTCxVQUFVLEVBQUUsR0FBRztRQUNmLElBQUksRUFBRSxJQUFJLENBQUMsU0FBUyxDQUFDLEVBQUUsT0FBTyxFQUFFLE9BQU8sRUFBRSxNQUFNLEVBQUUsQ0FBQztLQUNuRCxDQUFDO0FBQ0osQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbIi8qKlxuICogTGFtYmRhIGhhbmRsZXIgZm9yIHN5bmNpbmcgTGFiIEVDMiBpbnN0YW5jZSBzdGF0dXNcbiAqIFJ1bnMgb24gYSBzY2hlZHVsZSB0byBrZWVwIER5bmFtb0RCIGluIHN5bmMgd2l0aCBhY3R1YWwgRUMyIHN0YXRlXG4gKiBcbiAqIFRoaXMgZW5zdXJlcyB0aGUgZnJvbnRlbmQgYWx3YXlzIHNob3dzIGFjY3VyYXRlIGluc3RhbmNlIHN0YXR1c1xuICogd2l0aG91dCByZWx5aW5nIG9uIHVzZXItdHJpZ2dlcmVkIHJlZnJlc2hlcy5cbiAqL1xuXG5pbXBvcnQgeyBEeW5hbW9EQkNsaWVudCB9IGZyb20gJ0Bhd3Mtc2RrL2NsaWVudC1keW5hbW9kYic7XG5pbXBvcnQgeyBEeW5hbW9EQkRvY3VtZW50Q2xpZW50LCBTY2FuQ29tbWFuZCwgUHV0Q29tbWFuZCwgR2V0Q29tbWFuZCB9IGZyb20gJ0Bhd3Mtc2RrL2xpYi1keW5hbW9kYic7XG5pbXBvcnQgeyBTVFNDbGllbnQsIEFzc3VtZVJvbGVDb21tYW5kIH0gZnJvbSAnQGF3cy1zZGsvY2xpZW50LXN0cyc7XG5pbXBvcnQgeyBFQzJDbGllbnQsIERlc2NyaWJlSW5zdGFuY2VzQ29tbWFuZCB9IGZyb20gJ0Bhd3Mtc2RrL2NsaWVudC1lYzInO1xuXG5jb25zdCBkeW5hbW9DbGllbnQgPSBuZXcgRHluYW1vREJDbGllbnQoe30pO1xuY29uc3QgZG9jQ2xpZW50ID0gRHluYW1vREJEb2N1bWVudENsaWVudC5mcm9tKGR5bmFtb0NsaWVudCwge1xuICBtYXJzaGFsbE9wdGlvbnM6IHtcbiAgICByZW1vdmVVbmRlZmluZWRWYWx1ZXM6IHRydWUsXG4gIH0sXG59KTtcbmNvbnN0IHN0c0NsaWVudCA9IG5ldyBTVFNDbGllbnQoe30pO1xuXG5jb25zdCBMQUJTX1RBQkxFID0gcHJvY2Vzcy5lbnYuTEFCU19UQUJMRV9OQU1FIHx8ICdTYW5kYm94TGFicyc7XG5jb25zdCBTQU5EQk9YX1RBQkxFID0gcHJvY2Vzcy5lbnYuU0FOREJPWF9UQUJMRV9OQU1FIHx8ICdTYW5kYm94U3RhdGUnO1xuXG5pbnRlcmZhY2UgTGFiIHtcbiAgaWQ6IHN0cmluZztcbiAgc2FuZGJveElkOiBzdHJpbmc7XG4gIGluc3RhbmNlSWQ/OiBzdHJpbmc7XG4gIGluc3RhbmNlU3RhdGU6IHN0cmluZztcbiAgcHVibGljSXA/OiBzdHJpbmc7XG4gIHByaXZhdGVJcD86IHN0cmluZztcbiAgc3NtU2Vzc2lvblVybD86IHN0cmluZztcbiAgW2tleTogc3RyaW5nXTogdW5rbm93bjtcbn1cblxuaW50ZXJmYWNlIFNhbmRib3gge1xuICBzYW5kYm94SWQ6IHN0cmluZztcbiAgcm9sZUFybj86IHN0cmluZztcbiAgW2tleTogc3RyaW5nXTogdW5rbm93bjtcbn1cblxuYXN5bmMgZnVuY3Rpb24gZ2V0U2FuZGJveChzYW5kYm94SWQ6IHN0cmluZyk6IFByb21pc2U8U2FuZGJveCB8IG51bGw+IHtcbiAgY29uc3QgcmVzdWx0ID0gYXdhaXQgZG9jQ2xpZW50LnNlbmQobmV3IEdldENvbW1hbmQoe1xuICAgIFRhYmxlTmFtZTogU0FOREJPWF9UQUJMRSxcbiAgICBLZXk6IHsgc2FuZGJveElkIH0sXG4gIH0pKTtcbiAgcmV0dXJuIHJlc3VsdC5JdGVtIGFzIFNhbmRib3ggfCBudWxsO1xufVxuXG5hc3luYyBmdW5jdGlvbiBnZXRFQzJDbGllbnRGb3JTYW5kYm94KHJvbGVBcm46IHN0cmluZyk6IFByb21pc2U8RUMyQ2xpZW50PiB7XG4gIGNvbnN0IGFzc3VtZVJvbGVSZXN1bHQgPSBhd2FpdCBzdHNDbGllbnQuc2VuZChuZXcgQXNzdW1lUm9sZUNvbW1hbmQoe1xuICAgIFJvbGVBcm46IHJvbGVBcm4sXG4gICAgUm9sZVNlc3Npb25OYW1lOiAnTGFiU3RhdHVzU3luYycsXG4gICAgRHVyYXRpb25TZWNvbmRzOiA5MDAsXG4gIH0pKTtcblxuICBjb25zdCBjcmVkZW50aWFscyA9IGFzc3VtZVJvbGVSZXN1bHQuQ3JlZGVudGlhbHM7XG4gIGlmICghY3JlZGVudGlhbHMpIHtcbiAgICB0aHJvdyBuZXcgRXJyb3IoJ0ZhaWxlZCB0byBhc3N1bWUgc2FuZGJveCByb2xlJyk7XG4gIH1cblxuICByZXR1cm4gbmV3IEVDMkNsaWVudCh7XG4gICAgY3JlZGVudGlhbHM6IHtcbiAgICAgIGFjY2Vzc0tleUlkOiBjcmVkZW50aWFscy5BY2Nlc3NLZXlJZCEsXG4gICAgICBzZWNyZXRBY2Nlc3NLZXk6IGNyZWRlbnRpYWxzLlNlY3JldEFjY2Vzc0tleSEsXG4gICAgICBzZXNzaW9uVG9rZW46IGNyZWRlbnRpYWxzLlNlc3Npb25Ub2tlbixcbiAgICB9LFxuICB9KTtcbn1cblxuYXN5bmMgZnVuY3Rpb24gZ2V0SW5zdGFuY2VTdGF0dXMoZWMyQ2xpZW50OiBFQzJDbGllbnQsIGluc3RhbmNlSWQ6IHN0cmluZyk6IFByb21pc2U8e1xuICBzdGF0ZTogc3RyaW5nO1xuICBwdWJsaWNJcD86IHN0cmluZztcbiAgcHJpdmF0ZUlwPzogc3RyaW5nO1xufT4ge1xuICB0cnkge1xuICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IGVjMkNsaWVudC5zZW5kKG5ldyBEZXNjcmliZUluc3RhbmNlc0NvbW1hbmQoe1xuICAgICAgSW5zdGFuY2VJZHM6IFtpbnN0YW5jZUlkXSxcbiAgICB9KSk7XG4gICAgY29uc3QgaW5zdGFuY2UgPSByZXN1bHQuUmVzZXJ2YXRpb25zPy5bMF0/Lkluc3RhbmNlcz8uWzBdO1xuICAgIHJldHVybiB7XG4gICAgICBzdGF0ZTogaW5zdGFuY2U/LlN0YXRlPy5OYW1lIHx8ICd1bmtub3duJyxcbiAgICAgIHB1YmxpY0lwOiBpbnN0YW5jZT8uUHVibGljSXBBZGRyZXNzLFxuICAgICAgcHJpdmF0ZUlwOiBpbnN0YW5jZT8uUHJpdmF0ZUlwQWRkcmVzcyxcbiAgICB9O1xuICB9IGNhdGNoIChlcnIpIHtcbiAgICBjb25zb2xlLmVycm9yKGBGYWlsZWQgdG8gZ2V0IHN0YXR1cyBmb3IgaW5zdGFuY2UgJHtpbnN0YW5jZUlkfTpgLCBlcnIpO1xuICAgIHJldHVybiB7IHN0YXRlOiAndW5rbm93bicgfTtcbiAgfVxufVxuXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gaGFuZGxlcigpOiBQcm9taXNlPHsgc3RhdHVzQ29kZTogbnVtYmVyOyBib2R5OiBzdHJpbmcgfT4ge1xuICBjb25zb2xlLmxvZygnU3RhcnRpbmcgbGFiIHN0YXR1cyBzeW5jLi4uJyk7XG4gIFxuICAvLyBHZXQgYWxsIGxhYnMgdGhhdCBoYXZlIGFuIGluc3RhbmNlIGFuZCBhcmUgaW4gYSB0cmFuc2l0aW9uYWwgc3RhdGVcbiAgY29uc3QgdHJhbnNpdGlvbmFsU3RhdGVzID0gWydwZW5kaW5nJywgJ3Byb3Zpc2lvbmluZycsICdzdG9wcGluZycsICdzdGFydGluZycsICdzaHV0dGluZy1kb3duJ107XG4gIFxuICBjb25zdCByZXN1bHQgPSBhd2FpdCBkb2NDbGllbnQuc2VuZChuZXcgU2NhbkNvbW1hbmQoe1xuICAgIFRhYmxlTmFtZTogTEFCU19UQUJMRSxcbiAgfSkpO1xuICBcbiAgY29uc3QgbGFicyA9IChyZXN1bHQuSXRlbXMgfHwgW10pIGFzIExhYltdO1xuICBjb25zdCBsYWJzVG9TeW5jID0gbGFicy5maWx0ZXIobGFiID0+IFxuICAgIGxhYi5pbnN0YW5jZUlkICYmIHRyYW5zaXRpb25hbFN0YXRlcy5pbmNsdWRlcyhsYWIuaW5zdGFuY2VTdGF0ZSlcbiAgKTtcbiAgXG4gIGNvbnNvbGUubG9nKGBGb3VuZCAke2xhYnNUb1N5bmMubGVuZ3RofSBsYWJzIGluIHRyYW5zaXRpb25hbCBzdGF0ZSB0byBzeW5jYCk7XG4gIFxuICBsZXQgdXBkYXRlZCA9IDA7XG4gIGxldCBlcnJvcnMgPSAwO1xuICBcbiAgLy8gR3JvdXAgbGFicyBieSBzYW5kYm94IGZvciBlZmZpY2llbnQgcm9sZSBhc3N1bXB0aW9uXG4gIGNvbnN0IGxhYnNCeVNhbmRib3ggPSBuZXcgTWFwPHN0cmluZywgTGFiW10+KCk7XG4gIGZvciAoY29uc3QgbGFiIG9mIGxhYnNUb1N5bmMpIHtcbiAgICBjb25zdCBleGlzdGluZyA9IGxhYnNCeVNhbmRib3guZ2V0KGxhYi5zYW5kYm94SWQpIHx8IFtdO1xuICAgIGV4aXN0aW5nLnB1c2gobGFiKTtcbiAgICBsYWJzQnlTYW5kYm94LnNldChsYWIuc2FuZGJveElkLCBleGlzdGluZyk7XG4gIH1cbiAgXG4gIGZvciAoY29uc3QgW3NhbmRib3hJZCwgc2FuZGJveExhYnNdIG9mIGxhYnNCeVNhbmRib3gpIHtcbiAgICB0cnkge1xuICAgICAgY29uc3Qgc2FuZGJveCA9IGF3YWl0IGdldFNhbmRib3goc2FuZGJveElkKTtcbiAgICAgIFxuICAgICAgLy8gVXNlIHNhbmRib3ggcm9sZSBpZiBhdmFpbGFibGUsIG90aGVyd2lzZSB1c2UgTGFtYmRhJ3MgZGVmYXVsdCBjcmVkZW50aWFsc1xuICAgICAgY29uc3QgZWMyQ2xpZW50ID0gc2FuZGJveD8ucm9sZUFybiBcbiAgICAgICAgPyBhd2FpdCBnZXRFQzJDbGllbnRGb3JTYW5kYm94KHNhbmRib3gucm9sZUFybilcbiAgICAgICAgOiBuZXcgRUMyQ2xpZW50KHt9KTtcbiAgICAgIFxuICAgICAgZm9yIChjb25zdCBsYWIgb2Ygc2FuZGJveExhYnMpIHtcbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICBpZiAoIWxhYi5pbnN0YW5jZUlkKSBjb250aW51ZTtcbiAgICAgICAgICBcbiAgICAgICAgICBjb25zdCBzdGF0dXMgPSBhd2FpdCBnZXRJbnN0YW5jZVN0YXR1cyhlYzJDbGllbnQsIGxhYi5pbnN0YW5jZUlkKTtcbiAgICAgICAgICBcbiAgICAgICAgICAvLyBPbmx5IHVwZGF0ZSBpZiBzdGF0ZSBjaGFuZ2VkXG4gICAgICAgICAgaWYgKHN0YXR1cy5zdGF0ZSAhPT0gbGFiLmluc3RhbmNlU3RhdGUgfHwgXG4gICAgICAgICAgICAgIHN0YXR1cy5wdWJsaWNJcCAhPT0gbGFiLnB1YmxpY0lwIHx8IFxuICAgICAgICAgICAgICBzdGF0dXMucHJpdmF0ZUlwICE9PSBsYWIucHJpdmF0ZUlwKSB7XG4gICAgICAgICAgICBcbiAgICAgICAgICAgIGNvbnN0IHJlZ2lvbiA9IHByb2Nlc3MuZW52LkFXU19SRUdJT04gfHwgJ2FwLXNvdXRoLTEnO1xuICAgICAgICAgICAgY29uc3QgdXBkYXRlZExhYjogTGFiID0ge1xuICAgICAgICAgICAgICAuLi5sYWIsXG4gICAgICAgICAgICAgIGluc3RhbmNlU3RhdGU6IHN0YXR1cy5zdGF0ZSxcbiAgICAgICAgICAgICAgcHVibGljSXA6IHN0YXR1cy5wdWJsaWNJcCxcbiAgICAgICAgICAgICAgcHJpdmF0ZUlwOiBzdGF0dXMucHJpdmF0ZUlwLFxuICAgICAgICAgICAgfTtcbiAgICAgICAgICAgIFxuICAgICAgICAgICAgLy8gR2VuZXJhdGUgU1NNIHNlc3Npb24gVVJMIGZvciBydW5uaW5nIGluc3RhbmNlc1xuICAgICAgICAgICAgaWYgKHN0YXR1cy5zdGF0ZSA9PT0gJ3J1bm5pbmcnICYmIGxhYi5pbnN0YW5jZUlkKSB7XG4gICAgICAgICAgICAgIHVwZGF0ZWRMYWIuc3NtU2Vzc2lvblVybCA9IGBodHRwczovLyR7cmVnaW9ufS5jb25zb2xlLmF3cy5hbWF6b24uY29tL3N5c3RlbXMtbWFuYWdlci9zZXNzaW9uLW1hbmFnZXIvJHtsYWIuaW5zdGFuY2VJZH0/cmVnaW9uPSR7cmVnaW9ufWA7XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICBcbiAgICAgICAgICAgIGF3YWl0IGRvY0NsaWVudC5zZW5kKG5ldyBQdXRDb21tYW5kKHtcbiAgICAgICAgICAgICAgVGFibGVOYW1lOiBMQUJTX1RBQkxFLFxuICAgICAgICAgICAgICBJdGVtOiB1cGRhdGVkTGFiLFxuICAgICAgICAgICAgfSkpO1xuICAgICAgICAgICAgXG4gICAgICAgICAgICBjb25zb2xlLmxvZyhgVXBkYXRlZCBsYWIgJHtsYWIuaWR9OiAke2xhYi5pbnN0YW5jZVN0YXRlfSAtPiAke3N0YXR1cy5zdGF0ZX1gKTtcbiAgICAgICAgICAgIHVwZGF0ZWQrKztcbiAgICAgICAgICB9XG4gICAgICAgIH0gY2F0Y2ggKGVycikge1xuICAgICAgICAgIGNvbnNvbGUuZXJyb3IoYEZhaWxlZCB0byBzeW5jIGxhYiAke2xhYi5pZH06YCwgZXJyKTtcbiAgICAgICAgICBlcnJvcnMrKztcbiAgICAgICAgfVxuICAgICAgfVxuICAgIH0gY2F0Y2ggKGVycikge1xuICAgICAgY29uc29sZS5lcnJvcihgRmFpbGVkIHRvIHByb2Nlc3Mgc2FuZGJveCAke3NhbmRib3hJZH06YCwgZXJyKTtcbiAgICAgIGVycm9ycysrO1xuICAgIH1cbiAgfVxuICBcbiAgY29uc3QgbWVzc2FnZSA9IGBMYWIgc3RhdHVzIHN5bmMgY29tcGxldGUuIFVwZGF0ZWQ6ICR7dXBkYXRlZH0sIEVycm9yczogJHtlcnJvcnN9YDtcbiAgY29uc29sZS5sb2cobWVzc2FnZSk7XG4gIFxuICByZXR1cm4ge1xuICAgIHN0YXR1c0NvZGU6IDIwMCxcbiAgICBib2R5OiBKU09OLnN0cmluZ2lmeSh7IG1lc3NhZ2UsIHVwZGF0ZWQsIGVycm9ycyB9KSxcbiAgfTtcbn1cbiJdfQ==