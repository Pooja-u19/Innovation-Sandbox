/**
 * CDK Stack for API Gateway and Lambda integration
 *
 * Requirements: 1.1, 5.1, 6.1
 */
import * as cdk from 'aws-cdk-lib';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as sns from 'aws-cdk-lib/aws-sns';
import { Construct } from 'constructs';
export interface ApiStackProps extends cdk.StackProps {
    sandboxTable: dynamodb.ITable;
    requestsTable: dynamodb.ITable;
    settingsTable: dynamodb.ITable;
    userNotificationTopic?: sns.ITopic;
    adminNotificationTopic?: sns.ITopic;
    roleCreatorLambda?: lambda.IFunction;
    userPoolId?: string;
    userPoolArn?: string;
}
/**
 * CDK Stack that creates API Gateway REST API and Lambda functions
 * for the Innovation Sandbox system.
 */
export declare class SandboxApiStack extends cdk.Stack {
    readonly api: apigateway.RestApi;
    readonly provisionLambda: lambda.Function;
    readonly inventoryLambda: lambda.Function;
    readonly extensionLambda: lambda.Function;
    readonly budgetAlertLambda: lambda.Function;
    readonly cleanupLambda: lambda.Function;
    readonly requestLambda: lambda.Function;
    readonly settingsLambda: lambda.Function;
    readonly userLambda: lambda.Function;
    readonly scpLambda: lambda.Function;
    readonly scpAiLambda: lambda.Function;
    readonly courseLambda: lambda.Function;
    readonly coursesTable: dynamodb.Table;
    readonly labLambda: lambda.Function;
    readonly labsTable: dynamodb.Table;
    readonly labProgressTable: dynamodb.Table;
    readonly labInstanceProfile: iam.CfnInstanceProfile;
    readonly labStatusSyncLambda: lambda.Function;
    readonly assignmentLambda: lambda.Function;
    readonly assignmentsTable: dynamodb.Table;
    readonly usageReportLambda: lambda.Function;
    readonly loginTrackingLambda: lambda.Function;
    readonly loginsTable: dynamodb.Table;
    constructor(scope: Construct, id: string, props: ApiStackProps);
}
