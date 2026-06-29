import { useState, useEffect } from 'react';
import { api } from '../api';

export interface SCPTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  policy: object;
  isBuiltIn?: boolean;
}

// Fallback templates if API fails
const FALLBACK_TEMPLATES: SCPTemplate[] = [
  // Region Restrictions
  { id: 'region-us-only', name: 'US Regions Only', description: 'Restrict to US regions only', category: 'Region', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyNonUSRegions', Effect: 'Deny', Action: '*', Resource: '*', Condition: { StringNotEquals: { 'aws:RequestedRegion': ['us-east-1', 'us-east-2', 'us-west-1', 'us-west-2'] } } }] } },
  { id: 'region-eu-only', name: 'EU Regions Only', description: 'Restrict to EU regions only', category: 'Region', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyNonEURegions', Effect: 'Deny', Action: '*', Resource: '*', Condition: { StringNotEquals: { 'aws:RequestedRegion': ['eu-west-1', 'eu-west-2', 'eu-central-1'] } } }] } },
  { id: 'region-apac-only', name: 'APAC Regions Only', description: 'Restrict to APAC regions', category: 'Region', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyNonAPACRegions', Effect: 'Deny', Action: '*', Resource: '*', Condition: { StringNotEquals: { 'aws:RequestedRegion': ['ap-south-1', 'ap-southeast-1', 'ap-northeast-1'] } } }] } },
  { id: 'region-single', name: 'Single Region (ap-south-1)', description: 'Restrict to ap-south-1 only', category: 'Region', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenySingleRegion', Effect: 'Deny', Action: '*', Resource: '*', Condition: { StringNotEquals: { 'aws:RequestedRegion': ['ap-south-1'] } } }] } },
  
  // Cost Control
  { id: 'deny-expensive-ec2', name: 'Deny Expensive EC2', description: 'Block large EC2 instance types', category: 'Cost', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyLargeEC2', Effect: 'Deny', Action: 'ec2:RunInstances', Resource: '*', Condition: { StringLike: { 'ec2:InstanceType': ['*.metal', '*.24xlarge', '*.16xlarge', '*.12xlarge', 'p*', 'g*', 'inf*'] } } }] } },
  { id: 'deny-reserved', name: 'Deny Reserved Purchases', description: 'Block reserved instance purchases', category: 'Cost', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyReserved', Effect: 'Deny', Action: ['ec2:PurchaseReservedInstancesOffering', 'rds:PurchaseReservedDBInstancesOffering', 'elasticache:PurchaseReservedCacheNodesOffering'], Resource: '*' }] } },
  { id: 'deny-savings-plans', name: 'Deny Savings Plans', description: 'Block savings plan purchases', category: 'Cost', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenySavingsPlans', Effect: 'Deny', Action: 'savingsplans:*', Resource: '*' }] } },
  { id: 'deny-marketplace', name: 'Deny Marketplace', description: 'Block AWS Marketplace purchases', category: 'Cost', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyMarketplace', Effect: 'Deny', Action: 'aws-marketplace:*', Resource: '*' }] } },
  { id: 'deny-support-plans', name: 'Deny Support Changes', description: 'Block support plan changes', category: 'Cost', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenySupport', Effect: 'Deny', Action: 'support:*', Resource: '*' }] } },
  
  // Security - IAM
  { id: 'deny-iam-user-create', name: 'Deny IAM User Creation', description: 'Block creating IAM users', category: 'Security', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyIAMUsers', Effect: 'Deny', Action: ['iam:CreateUser', 'iam:CreateAccessKey', 'iam:CreateLoginProfile'], Resource: '*' }] } },
  { id: 'deny-root-access-keys', name: 'Deny Root Access Keys', description: 'Block root access key creation', category: 'Security', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyRootKeys', Effect: 'Deny', Action: 'iam:CreateAccessKey', Resource: 'arn:aws:iam::*:root' }] } },
  { id: 'deny-password-policy', name: 'Protect Password Policy', description: 'Block password policy changes', category: 'Security', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyPasswordPolicy', Effect: 'Deny', Action: ['iam:UpdateAccountPasswordPolicy', 'iam:DeleteAccountPasswordPolicy'], Resource: '*' }] } },
  { id: 'require-mfa', name: 'Require MFA', description: 'Require MFA for sensitive actions', category: 'Security', policy: { Version: '2012-10-17', Statement: [{ Sid: 'RequireMFA', Effect: 'Deny', Action: ['iam:*', 'ec2:*', 's3:*'], Resource: '*', Condition: { BoolIfExists: { 'aws:MultiFactorAuthPresent': 'false' } } }] } },
  
  // Security - Network
  { id: 'deny-public-s3', name: 'Deny Public S3', description: 'Block public S3 bucket access', category: 'Security', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyPublicS3', Effect: 'Deny', Action: ['s3:PutBucketPublicAccessBlock', 's3:PutAccountPublicAccessBlock'], Resource: '*', Condition: { StringEquals: { 's3:x-amz-acl': ['public-read', 'public-read-write'] } } }] } },
  { id: 'deny-unencrypted-s3', name: 'Require S3 Encryption', description: 'Require S3 encryption', category: 'Security', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyUnencryptedS3', Effect: 'Deny', Action: 's3:PutObject', Resource: '*', Condition: { Null: { 's3:x-amz-server-side-encryption': 'true' } } }] } },
  { id: 'deny-unencrypted-ebs', name: 'Require EBS Encryption', description: 'Require EBS encryption', category: 'Security', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyUnencryptedEBS', Effect: 'Deny', Action: 'ec2:CreateVolume', Resource: '*', Condition: { Bool: { 'ec2:Encrypted': 'false' } } }] } },
  { id: 'deny-unencrypted-rds', name: 'Require RDS Encryption', description: 'Require RDS encryption', category: 'Security', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyUnencryptedRDS', Effect: 'Deny', Action: 'rds:CreateDBInstance', Resource: '*', Condition: { Bool: { 'rds:StorageEncrypted': 'false' } } }] } },
  { id: 'deny-public-rds', name: 'Deny Public RDS', description: 'Block public RDS instances', category: 'Security', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyPublicRDS', Effect: 'Deny', Action: ['rds:CreateDBInstance', 'rds:ModifyDBInstance'], Resource: '*', Condition: { Bool: { 'rds:PubliclyAccessible': 'true' } } }] } },
  
  // Service Restrictions
  { id: 'deny-organizations', name: 'Deny Organizations', description: 'Block Organizations access', category: 'Service', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyOrgs', Effect: 'Deny', Action: 'organizations:*', Resource: '*' }] } },
  { id: 'deny-account-mgmt', name: 'Deny Account Management', description: 'Block account management', category: 'Service', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyAccount', Effect: 'Deny', Action: 'account:*', Resource: '*' }] } },
  { id: 'deny-billing', name: 'Deny Billing Access', description: 'Block billing access', category: 'Service', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyBilling', Effect: 'Deny', Action: ['aws-portal:*', 'budgets:ModifyBudget', 'ce:*'], Resource: '*' }] } },
  { id: 'deny-cloudtrail-stop', name: 'Protect CloudTrail', description: 'Prevent CloudTrail tampering', category: 'Service', policy: { Version: '2012-10-17', Statement: [{ Sid: 'ProtectCloudTrail', Effect: 'Deny', Action: ['cloudtrail:StopLogging', 'cloudtrail:DeleteTrail', 'cloudtrail:UpdateTrail'], Resource: '*' }] } },
  { id: 'deny-config-stop', name: 'Protect AWS Config', description: 'Prevent Config tampering', category: 'Service', policy: { Version: '2012-10-17', Statement: [{ Sid: 'ProtectConfig', Effect: 'Deny', Action: ['config:StopConfigurationRecorder', 'config:DeleteConfigurationRecorder'], Resource: '*' }] } },
  { id: 'deny-guardduty-stop', name: 'Protect GuardDuty', description: 'Prevent GuardDuty tampering', category: 'Service', policy: { Version: '2012-10-17', Statement: [{ Sid: 'ProtectGuardDuty', Effect: 'Deny', Action: ['guardduty:DeleteDetector', 'guardduty:DisassociateFromMasterAccount'], Resource: '*' }] } },
  
  // Compute Restrictions
  { id: 'deny-lambda-public', name: 'Deny Public Lambda', description: 'Block public Lambda URLs', category: 'Compute', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyPublicLambda', Effect: 'Deny', Action: 'lambda:AddPermission', Resource: '*', Condition: { StringEquals: { 'lambda:Principal': '*' } } }] } },
  { id: 'deny-ecs-fargate-only', name: 'ECS Fargate Only', description: 'Allow only Fargate for ECS', category: 'Compute', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyEC2Launch', Effect: 'Deny', Action: 'ecs:CreateService', Resource: '*', Condition: { StringNotEquals: { 'ecs:LaunchType': 'FARGATE' } } }] } },
  { id: 'deny-spot-instances', name: 'Deny Spot Instances', description: 'Block spot instance requests', category: 'Compute', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenySpot', Effect: 'Deny', Action: ['ec2:RequestSpotInstances', 'ec2:RequestSpotFleet'], Resource: '*' }] } },
  
  // Data Protection
  { id: 'deny-kms-delete', name: 'Protect KMS Keys', description: 'Prevent KMS key deletion', category: 'Data', policy: { Version: '2012-10-17', Statement: [{ Sid: 'ProtectKMS', Effect: 'Deny', Action: ['kms:ScheduleKeyDeletion', 'kms:DisableKey'], Resource: '*' }] } },
  { id: 'deny-secrets-delete', name: 'Protect Secrets', description: 'Prevent secrets deletion', category: 'Data', policy: { Version: '2012-10-17', Statement: [{ Sid: 'ProtectSecrets', Effect: 'Deny', Action: 'secretsmanager:DeleteSecret', Resource: '*' }] } },
  { id: 'deny-backup-delete', name: 'Protect Backups', description: 'Prevent backup deletion', category: 'Data', policy: { Version: '2012-10-17', Statement: [{ Sid: 'ProtectBackups', Effect: 'Deny', Action: ['backup:DeleteBackupVault', 'backup:DeleteRecoveryPoint'], Resource: '*' }] } },
  
  // Network
  { id: 'deny-vpc-delete', name: 'Protect Default VPC', description: 'Prevent default VPC deletion', category: 'Network', policy: { Version: '2012-10-17', Statement: [{ Sid: 'ProtectVPC', Effect: 'Deny', Action: 'ec2:DeleteVpc', Resource: '*' }] } },
  { id: 'deny-igw-create', name: 'Deny Internet Gateway', description: 'Block internet gateway creation', category: 'Network', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyIGW', Effect: 'Deny', Action: ['ec2:CreateInternetGateway', 'ec2:AttachInternetGateway'], Resource: '*' }] } },
  { id: 'deny-nat-gateway', name: 'Deny NAT Gateway', description: 'Block NAT gateway creation', category: 'Network', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyNAT', Effect: 'Deny', Action: 'ec2:CreateNatGateway', Resource: '*' }] } },
  { id: 'deny-vpc-peering', name: 'Deny VPC Peering', description: 'Block VPC peering', category: 'Network', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyPeering', Effect: 'Deny', Action: ['ec2:CreateVpcPeeringConnection', 'ec2:AcceptVpcPeeringConnection'], Resource: '*' }] } },
  { id: 'deny-direct-connect', name: 'Deny Direct Connect', description: 'Block Direct Connect', category: 'Network', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyDX', Effect: 'Deny', Action: 'directconnect:*', Resource: '*' }] } },
  
  // Compliance
  { id: 'require-tags', name: 'Require Tags', description: 'Require resource tagging', category: 'Compliance', policy: { Version: '2012-10-17', Statement: [{ Sid: 'RequireTags', Effect: 'Deny', Action: ['ec2:RunInstances', 's3:CreateBucket', 'rds:CreateDBInstance'], Resource: '*', Condition: { Null: { 'aws:RequestTag/Environment': 'true' } } }] } },
  { id: 'deny-leave-org', name: 'Deny Leave Organization', description: 'Prevent leaving organization', category: 'Compliance', policy: { Version: '2012-10-17', Statement: [{ Sid: 'DenyLeaveOrg', Effect: 'Deny', Action: 'organizations:LeaveOrganization', Resource: '*' }] } },
  
  // Sandbox Presets
  { id: 'sandbox-basic', name: 'Sandbox Basic', description: 'Basic sandbox restrictions', category: 'Preset', policy: { Version: '2012-10-17', Statement: [{ Sid: 'SandboxBasic', Effect: 'Deny', Action: ['organizations:*', 'account:*', 'iam:CreateUser', 'iam:CreateAccessKey'], Resource: '*' }] } },
  { id: 'sandbox-strict', name: 'Sandbox Strict', description: 'Strict sandbox with cost controls', category: 'Preset', policy: { Version: '2012-10-17', Statement: [{ Sid: 'SandboxStrict', Effect: 'Deny', Action: ['organizations:*', 'account:*', 'iam:CreateUser', 'savingsplans:*', 'ec2:PurchaseReservedInstancesOffering'], Resource: '*' }] } },
  { id: 'sandbox-dev', name: 'Sandbox Developer', description: 'Developer-friendly sandbox', category: 'Preset', policy: { Version: '2012-10-17', Statement: [{ Sid: 'SandboxDev', Effect: 'Deny', Action: ['organizations:*', 'account:*', 'aws-portal:*'], Resource: '*' }] } },
  { id: 'sandbox-secure', name: 'Sandbox Secure', description: 'Security-focused sandbox', category: 'Preset', policy: { Version: '2012-10-17', Statement: [{ Sid: 'SandboxSecure', Effect: 'Deny', Action: ['organizations:*', 'account:*', 'iam:*User*', 'iam:*AccessKey*', 'cloudtrail:Stop*', 'cloudtrail:Delete*', 'guardduty:Delete*'], Resource: '*' }] } },
];

const CATEGORIES = ['Preset', 'Region', 'Cost', 'Security', 'Service', 'Network', 'Custom'];

interface SCPSelectorProps {
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}

export function SCPSelector({ selectedIds, onChange }: SCPSelectorProps) {
  const [templates, setTemplates] = useState<SCPTemplate[]>(FALLBACK_TEMPLATES);
  const [activeCategory, setActiveCategory] = useState('Preset');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [, setLoading] = useState(true);

  useEffect(() => {
    loadTemplates();
  }, []);

  const loadTemplates = async () => {
    try {
      const data = await api.listSCPTemplates();
      if (data.templates && data.templates.length > 0) {
        setTemplates(data.templates);
      }
    } catch (err) {
      console.log('Using fallback templates');
    } finally {
      setLoading(false);
    }
  };

  const toggleSCP = (id: string) => {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter(i => i !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const filteredTemplates = templates.filter(t => t.category === activeCategory);

  return (
    <div className="border rounded-lg overflow-hidden">
      <div className="flex overflow-x-auto bg-gray-100 border-b">
        {CATEGORIES.map(cat => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`px-3 py-2 text-xs font-medium whitespace-nowrap ${
              activeCategory === cat 
                ? 'bg-white text-blue-600 border-b-2 border-blue-600' 
                : 'text-gray-600 hover:bg-gray-200'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>
      
      <div className="max-h-48 overflow-y-auto p-2 space-y-1">
        {filteredTemplates.map(template => (
          <div key={template.id} className="border rounded">
            <div 
              className={`flex items-center gap-2 p-2 cursor-pointer hover:bg-gray-50 ${
                selectedIds.includes(template.id) ? 'bg-blue-50' : ''
              }`}
              onClick={() => toggleSCP(template.id)}
            >
              <input
                type="checkbox"
                checked={selectedIds.includes(template.id)}
                onChange={() => toggleSCP(template.id)}
                className="rounded"
              />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{template.name}</div>
                <div className="text-xs text-gray-500 truncate">{template.description}</div>
              </div>
              <button
                onClick={(e) => { e.stopPropagation(); setExpandedId(expandedId === template.id ? null : template.id); }}
                className="text-xs text-blue-600 hover:underline"
              >
                {expandedId === template.id ? 'Hide' : 'View'}
              </button>
            </div>
            {expandedId === template.id && (
              <pre className="p-2 bg-gray-900 text-green-400 text-xs overflow-x-auto max-h-32">
                {JSON.stringify(template.policy, null, 2)}
              </pre>
            )}
          </div>
        ))}
      </div>
      
      {selectedIds.length > 0 && (
        <div className="p-2 bg-blue-50 border-t text-xs text-blue-700">
          {selectedIds.length} SCP template(s) selected
        </div>
      )}
    </div>
  );
}
