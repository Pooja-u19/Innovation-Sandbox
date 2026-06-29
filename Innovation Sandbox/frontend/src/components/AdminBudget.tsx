import { useState, useEffect } from 'react';
import { api } from '../api';

interface SandboxUsage {
  sandboxId: string;
  ownerEmail: string;
  projectName: string;
  budgetLimit: number;
  currentSpend: number;
  status: string;
}

interface LabInstance {
  id: string;
  sandboxId: string;
  courseId: string;
  courseName: string;
  userId: string;
  userEmail: string;
  instanceId?: string;
  instanceState: string;
  publicIp?: string;
  createdAt: string;
}

export function AdminBudget() {
  const [sandboxes, setSandboxes] = useState<SandboxUsage[]>([]);
  const [labs, setLabs] = useState<LabInstance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stoppingLab, setStoppingLab] = useState<string | null>(null);
  const [terminatingLab, setTerminatingLab] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [sandboxData, labData] = await Promise.all([
        api.listAllSandboxes(),
        api.listAllLabs(),
      ]);
      // Map sandbox data to our interface
      const mappedSandboxes = (sandboxData.sandboxes || []).map(s => ({
        sandboxId: s.sandboxId,
        ownerEmail: s.ownerEmail,
        projectName: s.projectName,
        budgetLimit: s.budgetLimit,
        currentSpend: s.currentSpend,
        status: s.status,
      }));
      setSandboxes(mappedSandboxes);
      setLabs(labData.labs || []);
    } catch (err) {
      setError('Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  const stopLab = async (labId: string) => {
    setStoppingLab(labId);
    try {
      await api.stopLab(labId);
      await loadData();
    } catch (err) {
      setError('Failed to stop lab');
    } finally {
      setStoppingLab(null);
    }
  };

  const terminateLab = async (labId: string) => {
    if (!confirm('Terminate this lab? All data will be lost.')) return;
    setTerminatingLab(labId);
    try {
      await api.deleteLab(labId);
      await loadData();
    } catch (err) {
      setError('Failed to terminate lab');
    } finally {
      setTerminatingLab(null);
    }
  };

  // Calculate totals
  const totalBudget = sandboxes.reduce((sum, s) => sum + s.budgetLimit, 0);
  const totalSpend = sandboxes.reduce((sum, s) => sum + s.currentSpend, 0);
  const runningLabs = labs.filter(l => l.instanceState === 'running').length;
  const totalLabs = labs.length;

  const getStateColor = (state: string) => {
    switch (state) {
      case 'running': return 'bg-green-100 text-green-700';
      case 'pending': case 'provisioning': return 'bg-yellow-100 text-yellow-700';
      case 'stopped': return 'bg-gray-100 text-gray-700';
      case 'failed': case 'terminated': return 'bg-red-100 text-red-700';
      default: return 'bg-gray-100 text-gray-600';
    }
  };

  const getUsageColor = (percent: number) => {
    if (percent >= 100) return 'bg-red-500';
    if (percent >= 80) return 'bg-yellow-500';
    return 'bg-green-500';
  };

  if (loading) return <div className="text-center py-8">Loading...</div>;

  return (
    <div className="space-y-6">
      {error && <div className="p-3 bg-red-50 text-red-700 rounded">{error}</div>}

      {/* Summary Cards */}
      <div className="grid grid-cols-4 gap-4">
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-gray-500 text-sm">Total Budget</p>
          <p className="text-2xl font-bold text-gray-900">${totalBudget.toLocaleString()}</p>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-gray-500 text-sm">Total Spend</p>
          <p className="text-2xl font-bold text-blue-600">${totalSpend.toLocaleString()}</p>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-gray-500 text-sm">Active Sandboxes</p>
          <p className="text-2xl font-bold text-green-600">{sandboxes.filter(s => s.status === 'ACTIVE').length}</p>
        </div>
        <div className="bg-white rounded-lg shadow p-4">
          <p className="text-gray-500 text-sm">Running Labs</p>
          <p className="text-2xl font-bold text-orange-600">{runningLabs} / {totalLabs}</p>
        </div>
      </div>

      {/* Sandbox Budget Usage */}
      <div className="bg-white rounded-lg shadow p-6">
        <h3 className="text-lg font-semibold mb-4">📊 Sandbox Budget Usage</h3>
        <div className="space-y-4">
          {sandboxes.length === 0 ? (
            <p className="text-gray-500">No sandboxes found</p>
          ) : (
            sandboxes.map(sandbox => {
              const usagePercent = sandbox.budgetLimit > 0 
                ? (sandbox.currentSpend / sandbox.budgetLimit) * 100 
                : 0;
              return (
                <div key={sandbox.sandboxId} className="border rounded-lg p-4">
                  <div className="flex justify-between items-start mb-2">
                    <div>
                      <p className="font-medium">{sandbox.projectName}</p>
                      <p className="text-sm text-gray-500">{sandbox.ownerEmail}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-medium">${sandbox.currentSpend} / ${sandbox.budgetLimit}</p>
                      <span className={`text-xs px-2 py-0.5 rounded ${
                        sandbox.status === 'ACTIVE' ? 'bg-green-100 text-green-700' :
                        sandbox.status === 'WARNING' ? 'bg-yellow-100 text-yellow-700' :
                        sandbox.status === 'SUSPENDED' ? 'bg-red-100 text-red-700' :
                        'bg-gray-100 text-gray-700'
                      }`}>
                        {sandbox.status}
                      </span>
                    </div>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div 
                      className={`h-2 rounded-full ${getUsageColor(usagePercent)}`}
                      style={{ width: `${Math.min(usagePercent, 100)}%` }}
                    ></div>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">{usagePercent.toFixed(1)}% used</p>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Running Labs Management */}
      <div className="bg-white rounded-lg shadow p-6">
        <h3 className="text-lg font-semibold mb-4">🖥️ Lab Instances</h3>
        <p className="text-sm text-gray-500 mb-4">Manage running lab instances across all users</p>
        
        {labs.length === 0 ? (
          <p className="text-gray-500">No lab instances found</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">User</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Course</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Instance</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Running Time</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Est. Cost</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {labs.map(lab => {
                  const runningMinutes = Math.round((Date.now() - new Date(lab.createdAt).getTime()) / 60000);
                  const estCost = (runningMinutes / 60) * 0.0104; // t3.micro rate
                  return (
                    <tr key={lab.id}>
                      <td className="px-4 py-3">
                        <p className="text-sm font-medium">{lab.userEmail}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-sm">{lab.courseName}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs font-mono text-gray-500">{lab.instanceId || 'N/A'}</p>
                        {lab.publicIp && <p className="text-xs text-gray-400">{lab.publicIp}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded text-xs ${getStateColor(lab.instanceState)}`}>
                          {lab.instanceState}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm">
                        {runningMinutes < 60 
                          ? `${runningMinutes} min` 
                          : `${Math.floor(runningMinutes / 60)}h ${runningMinutes % 60}m`}
                      </td>
                      <td className="px-4 py-3 text-sm text-green-600">
                        ${estCost.toFixed(3)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex gap-2">
                          {lab.instanceState === 'running' && (
                            <button
                              onClick={() => stopLab(lab.id)}
                              disabled={stoppingLab === lab.id}
                              className="px-2 py-1 bg-yellow-100 text-yellow-700 rounded text-xs hover:bg-yellow-200 disabled:opacity-50"
                            >
                              {stoppingLab === lab.id ? '...' : '⏸ Stop'}
                            </button>
                          )}
                          <button
                            onClick={() => terminateLab(lab.id)}
                            disabled={terminatingLab === lab.id}
                            className="px-2 py-1 bg-red-100 text-red-700 rounded text-xs hover:bg-red-200 disabled:opacity-50"
                          >
                            {terminatingLab === lab.id ? '...' : '🗑 Terminate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Cost Projection */}
      <div className="bg-white rounded-lg shadow p-6">
        <h3 className="text-lg font-semibold mb-4">📈 Cost Projection</h3>
        <div className="grid grid-cols-3 gap-4">
          <div className="p-4 bg-blue-50 rounded-lg">
            <p className="text-blue-600 text-sm">Daily Estimate</p>
            <p className="text-2xl font-bold text-blue-700">
              ${(runningLabs * 0.0104 * 24).toFixed(2)}
            </p>
            <p className="text-xs text-blue-500">Based on {runningLabs} running labs</p>
          </div>
          <div className="p-4 bg-purple-50 rounded-lg">
            <p className="text-purple-600 text-sm">Weekly Estimate</p>
            <p className="text-2xl font-bold text-purple-700">
              ${(runningLabs * 0.0104 * 24 * 7).toFixed(2)}
            </p>
            <p className="text-xs text-purple-500">If labs run continuously</p>
          </div>
          <div className="p-4 bg-orange-50 rounded-lg">
            <p className="text-orange-600 text-sm">Monthly Estimate</p>
            <p className="text-2xl font-bold text-orange-700">
              ${(runningLabs * 0.0104 * 24 * 30).toFixed(2)}
            </p>
            <p className="text-xs text-orange-500">If labs run continuously</p>
          </div>
        </div>
        <p className="text-xs text-gray-500 mt-4">
          💡 Tip: Encourage users to stop labs when not in use. Stopped instances only incur storage costs (~$0.10/GB/month).
        </p>
      </div>
    </div>
  );
}
