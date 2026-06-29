import { SandboxStatus } from '../types';

const statusColors: Record<SandboxStatus, string> = {
  [SandboxStatus.PENDING]: 'bg-blue-100 text-blue-800',
  [SandboxStatus.ACTIVE]: 'bg-green-100 text-green-800',
  [SandboxStatus.WARNING]: 'bg-yellow-100 text-yellow-800',
  [SandboxStatus.SUSPENDED]: 'bg-orange-100 text-orange-800',
  [SandboxStatus.TERMINATED]: 'bg-gray-100 text-gray-800',
};

export function StatusBadge({ status }: { status: SandboxStatus }) {
  return (
    <span className={`px-2 py-1 text-xs font-medium rounded-full ${statusColors[status]}`}>
      {status}
    </span>
  );
}
