/**
 * CDK Stack for Frontend hosting via S3 + CloudFront
 */
import * as cdk from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import { Construct } from 'constructs';
export interface FrontendStackProps extends cdk.StackProps {
    apiUrl: string;
}
export declare class SandboxFrontendStack extends cdk.Stack {
    readonly distribution: cloudfront.Distribution;
    readonly bucket: s3.Bucket;
    constructor(scope: Construct, id: string, props: FrontendStackProps);
}
