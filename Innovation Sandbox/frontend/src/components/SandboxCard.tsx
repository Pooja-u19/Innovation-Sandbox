import { SandboxRecord, SandboxStatus } from '../types';
import { StatusBadge } from './StatusBadge';
import { BudgetBar } from './BudgetBar';
import { LeaseCountdown } from './LeaseCountdown';

interface SandboxCardProps {
  sandbox: SandboxRecord;
  onExtend: (id: string) => void;
  onTerminate: (id: string) => void;
}

export function SandboxCard({ sandbox, onExtend, onTerminate }: SandboxCardProps) {
  const canExtend = sandbox.status === SandboxStatus.ACTIVE && sandbox.extensionCount < 3;
  const canTerminate = sandbox.status !== SandboxStatus.TERMINATED;
  const canAccess = sandbox.status === SandboxStatus.ACTIVE || sandbox.status === SandboxStatus.PENDING;
  
  // Generate access URL for the sandbox role
  const accessUrl = `https://signin.aws.amazon.com/switchrole?account=${sandbox.accountId}&roleName=SandboxRole-${sandbox.sandboxId.substring(0, 8)}&displayName=Sandbox-${sandbox.sandboxId.substring(0, 8)}`;

  return (
    <div className="bg-white rounded-lg shadow p-6 border border-gray-200">
      <div className="flex justify-between items-start mb-4">
        <div>
          <h3 className="text-lg font-semibold text-gray-900">{sandbox.projectName}</h3>
          <p className="text-sm text-gray-500">ID: {sandbox.sandboxId.slice(0, 8)}...</p>
        </div>
        <StatusBadge status={sandbox.status} />
      </div>

      {canAccess && (
        <div className="mb-4 p-3 bg-green-50 rounded-lg border border-green-200">
          <p className="text-xs text-green-700 uppercase mb-2">Access Your Sandbox</p>
          <a
            href={accessUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center px-4 py-2 bg-green-600 text-white text-sm rounded hover:bg-green-700 mb-2"
          >
            Open AWS Console →
          </a>
          <div className="mt-3 text-xs text-gray-600 space-y-1">
            <p><span className="font-medium">Role Name:</span> <code className="bg-gray-100 px-1 rounded">SandboxRole-{sandbox.sandboxId.substring(0, 8)}</code></p>
            <p><span className="font-medium">Account:</span> <code className="bg-gray-100 px-1 rounded">{sandbox.accountId}</code></p>
            <p><span className="font-medium">External ID:</span> <code className="bg-gray-100 px-1 rounded">{sandbox.sandboxId}</code></p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 mb-4">
        <div>
          <p className="text-xs text-gray-500 uppercase mb-1">Account ID</p>
          <p className="font-mono text-sm">{sandbox.accountId}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500 uppercase mb-1">Lease Expires</p>
          <LeaseCountdown expirationDate={sandbox.leaseExpirationDate} />
        </div>
      </div>

      <div className="mb-4">
        <p className="text-xs text-gray-500 uppercase mb-2">Budget</p>
        <BudgetBar current={sandbox.currentSpend} limit={sandbox.budgetLimit} />
      </div>

      <div className="flex justify-between items-center pt-4 border-t border-gray-100">
        <span className="text-xs text-gray-500">
          Extensions: {sandbox.extensionCount}/3
        </span>
        <div className="space-x-2">
          {canExtend && (
            <button
              onClick={() => onExtend(sandbox.sandboxId)}
              className="px-3 py-1 text-sm bg-blue-600 text-white rounded hover:bg-blue-700"
            >
              Extend
            </button>
          )}
          {canTerminate && (
            <button
              onClick={() => onTerminate(sandbox.sandboxId)}
              className="px-3 py-1 text-sm bg-red-100 text-red-700 rounded hover:bg-red-200"
            >
              Terminate
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
