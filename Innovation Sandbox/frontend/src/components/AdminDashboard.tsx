import { useState, useEffect } from 'react';
import { SandboxRecord, SandboxStatus } from '../types';
import { api } from '../api';
import { StatusBadge } from './StatusBadge';
import { BudgetBar } from './BudgetBar';

export function AdminDashboard() {
  const [sandboxes, setSandboxes] = useState<SandboxRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<SandboxStatus | 'ALL'>('ALL');

  useEffect(() => {
    loadSandboxes();
  }, []);

  const loadSandboxes = async () => {
    try {
      const data = await api.listAllSandboxes();
      setSandboxes(data.sandboxes || []);
    } catch (err) {
      console.error('Failed to load sandboxes:', err);
    } finally {
      setLoading(false);
    }
  };

  const filtered = filter === 'ALL' 
    ? sandboxes 
    : sandboxes.filter(s => s.status === filter);

  const stats = {
    total: sandboxes.length,
    active: sandboxes.filter(s => s.status === SandboxStatus.ACTIVE).length,
    warning: sandboxes.filter(s => s.status === SandboxStatus.WARNING).length,
    pending: sandboxes.filter(s => s.status === SandboxStatus.PENDING).length,
  };

  if (loading) {
    return <div className="text-center py-8">Loading...</div>;
  }

  return (
    <div>
      <div className="grid grid-cols-4 gap-4 mb-6">
        <div className="bg-white p-4 rounded-lg shadow">
          <p className="text-sm text-gray-500">Total</p>
          <p className="text-2xl font-bold">{stats.total}</p>
        </div>
        <div className="bg-green-50 p-4 rounded-lg shadow">
          <p className="text-sm text-green-600">Active</p>
          <p className="text-2xl font-bold text-green-700">{stats.active}</p>
        </div>
        <div className="bg-yellow-50 p-4 rounded-lg shadow">
          <p className="text-sm text-yellow-600">Warning</p>
          <p className="text-2xl font-bold text-yellow-700">{stats.warning}</p>
        </div>
        <div className="bg-blue-50 p-4 rounded-lg shadow">
          <p className="text-sm text-blue-600">Pending</p>
          <p className="text-2xl font-bold text-blue-700">{stats.pending}</p>
        </div>
      </div>

      <div className="mb-4">
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as SandboxStatus | 'ALL')}
          className="px-3 py-2 border border-gray-300 rounded"
        >
          <option value="ALL">All Status</option>
          {Object.values(SandboxStatus).map(s => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      <div className="bg-white rounded-lg shadow overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Project</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Owner</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Budget</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Expires</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {filtered.map(sandbox => (
              <tr key={sandbox.sandboxId}>
                <td className="px-6 py-4">
                  <div className="font-medium">{sandbox.projectName}</div>
                  <div className="text-xs text-gray-500">{sandbox.accountId}</div>
                </td>
                <td className="px-6 py-4 text-sm">{sandbox.ownerId}</td>
                <td className="px-6 py-4"><StatusBadge status={sandbox.status} /></td>
                <td className="px-6 py-4 w-48">
                  <BudgetBar current={sandbox.currentSpend} limit={sandbox.budgetLimit} />
                </td>
                <td className="px-6 py-4 text-sm">
                  {new Date(sandbox.leaseExpirationDate).toLocaleDateString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
