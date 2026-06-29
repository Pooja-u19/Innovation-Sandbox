/**
 * CDK Stack for Cognito User Pool authentication
 */
import * as cdk from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import { Construct } from 'constructs';
export interface CognitoStackProps extends cdk.StackProps {
    callbackUrls: string[];
    logoutUrls: string[];
}
export declare class SandboxCognitoStack extends cdk.Stack {
    readonly userPool: cognito.UserPool;
    readonly userPoolClient: cognito.UserPoolClient;
    readonly userPoolDomain: cognito.UserPoolDomain;
    constructor(scope: Construct, id: string, props: CognitoStackProps);
}
