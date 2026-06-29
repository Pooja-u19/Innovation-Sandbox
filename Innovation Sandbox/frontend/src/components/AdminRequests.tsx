import { useState, useEffect } from 'react';
import { SandboxRequestRecord } from '../types';
import { api } from '../api';
import { SCPSelector } from './SCPTemplates';

interface AdminRequestsProps {
  adminEmail: string;
}

export function AdminRequests({ adminEmail }: AdminRequestsProps) {
  const [requests, setRequests] = useState<SandboxRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [processing, setProcessing] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [approveOverrides, setApproveOverrides] = useState<{ budgetLimit: number; leaseDurationDays: number; scpTemplateIds: string[] }>({ budgetLimit: 0, leaseDurationDays: 0, scpTemplateIds: [] });

  useEffect(() => {
    loadRequests();
  }, []);

  const loadRequests = async () => {
    try {
      const data = await api.listPendingRequests();
      setRequests(data.requests || []);
    } catch (err) {
      console.error('Failed to load requests:', err);
    } finally {
      setLoading(false);
    }
  };

  const startApprove = (req: SandboxRequestRecord) => {
    setApprovingId(req.requestId);
    setApproveOverrides({ budgetLimit: req.budgetLimit, leaseDurationDays: req.leaseDurationDays, scpTemplateIds: ['sandbox-basic'] });
  };

  const handleApprove = async (requestId: string) => {
    setProcessing(requestId);
    try {
      await api.approveRequest(requestId, adminEmail, approveOverrides.budgetLimit, approveOverrides.leaseDurationDays, approveOverrides.scpTemplateIds);
      setApprovingId(null);
      await loadRequests();
    } catch (err) {
      alert('Failed to approve: ' + (err instanceof Error ? err.message : 'Unknown error'));
    } finally {
      setProcessing(null);
    }
  };

  const handleReject = async (requestId: string) => {
    if (!rejectReason.trim()) {
      alert('Please provide a rejection reason');
      return;
    }
    setProcessing(requestId);
    try {
      await api.rejectRequest(requestId, adminEmail, rejectReason);
      setRejectingId(null);
      setRejectReason('');
      await loadRequests();
    } catch (err) {
      alert('Failed to reject: ' + (err instanceof Error ? err.message : 'Unknown error'));
    } finally {
      setProcessing(null);
    }
  };

  const handleBulkApprove = async () => {
    if (selectedIds.size === 0) return;
    setProcessing('bulk');
    try {
      await api.bulkApprove(Array.from(selectedIds), adminEmail);
      setSelectedIds(new Set());
      await loadRequests();
    } catch (err) {
      alert('Bulk approve failed: ' + (err instanceof Error ? err.message : 'Unknown error'));
    } finally {
      setProcessing(null);
    }
  };

  const toggleSelect = (id: string) => {
    const newSet = new Set(selectedIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedIds(newSet);
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === requests.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(requests.map(r => r.requestId)));
    }
  };

  if (loading) {
    return <div className="text-center py-8">Loading requests...</div>;
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-lg font-semibold">Pending Requests ({requests.length})</h2>
        {selectedIds.size > 0 && (
          <button
            onClick={handleBulkApprove}
            disabled={processing === 'bulk'}
            className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
          >
            {processing === 'bulk' ? 'Approving...' : `Approve Selected (${selectedIds.size})`}
          </button>
        )}
      </div>

      {requests.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-lg shadow">
          <p className="text-gray-500">No pending requests</p>
        </div>
      ) : (
        <div className="bg-white rounded-lg shadow overflow-hidden">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left">
                  <input
                    type="checkbox"
                    checked={selectedIds.size === requests.length}
                    onChange={toggleSelectAll}
                    className="rounded"
                  />
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Requester</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Project</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Budget</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Duration</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Submitted</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {requests.map(req => (
                <tr key={req.requestId} className="hover:bg-gray-50">
                  <td className="px-4 py-4">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(req.requestId)}
                      onChange={() => toggleSelect(req.requestId)}
                      className="rounded"
                    />
                  </td>
                  <td className="px-4 py-4">
                    <div className="font-medium text-sm">{req.requesterName}</div>
                    <div className="text-xs text-gray-500">{req.requesterEmail}</div>
                  </td>
                  <td className="px-4 py-4">
                    <div className="font-medium text-sm">{req.projectName}</div>
                    {req.projectDescription && (
                      <div className="text-xs text-gray-500 truncate max-w-xs">{req.projectDescription}</div>
                    )}
                    {req.justification && (
                      <div className="text-xs text-blue-600 mt-1" title={req.justification}>
                        📝 {req.justification.substring(0, 50)}...
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-4 text-sm">${req.budgetLimit}</td>
                  <td className="px-4 py-4 text-sm">{req.leaseDurationDays} days</td>
                  <td className="px-4 py-4 text-sm text-gray-500">
                    {new Date(req.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-4">
                    {approvingId === req.requestId ? (
                      <div className="flex flex-col gap-3 min-w-[320px] p-3 bg-gray-50 rounded-lg">
                        <div className="text-sm font-medium text-gray-700">Approve Sandbox</div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-xs text-gray-500">Budget ($)</label>
                            <input
                              type="number"
                              value={approveOverrides.budgetLimit}
                              onChange={(e) => setApproveOverrides({ ...approveOverrides, budgetLimit: Number(e.target.value) })}
                              className="w-full px-2 py-1 text-sm border rounded"
                              min="1"
                            />
                          </div>
                          <div>
                            <label className="text-xs text-gray-500">Duration (days)</label>
                            <input
                              type="number"
                              value={approveOverrides.leaseDurationDays}
                              onChange={(e) => setApproveOverrides({ ...approveOverrides, leaseDurationDays: Number(e.target.value) })}
                              className="w-full px-2 py-1 text-sm border rounded"
                              min="1"
                              max="90"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="text-xs text-gray-500 mb-1 block">SCP Templates</label>
                          <SCPSelector
                            selectedIds={approveOverrides.scpTemplateIds}
                            onChange={(ids) => setApproveOverrides({ ...approveOverrides, scpTemplateIds: ids })}
                          />
                        </div>
                        <div className="flex gap-2 pt-2">
                          <button
                            onClick={() => handleApprove(req.requestId)}
                            disabled={processing === req.requestId}
                            className="flex-1 px-3 py-2 text-sm bg-green-600 text-white rounded hover:bg-green-700"
                          >
                            {processing === req.requestId ? 'Approving...' : 'Approve Sandbox'}
                          </button>
                          <button
                            onClick={() => setApprovingId(null)}
                            className="px-3 py-2 text-sm bg-gray-200 rounded hover:bg-gray-300"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : rejectingId === req.requestId ? (
                      <div className="flex flex-col gap-2">
                        <input
                          type="text"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Rejection reason"
                          className="px-2 py-1 text-sm border rounded"
                        />
                        <div className="flex gap-1">
                          <button
                            onClick={() => handleReject(req.requestId)}
                            disabled={processing === req.requestId}
                            className="px-2 py-1 text-xs bg-red-600 text-white rounded"
                          >
                            Confirm
                          </button>
                          <button
                            onClick={() => { setRejectingId(null); setRejectReason(''); }}
                            className="px-2 py-1 text-xs bg-gray-200 rounded"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <button
                          onClick={() => startApprove(req)}
                          disabled={processing === req.requestId}
                          className="px-3 py-1 text-sm bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => setRejectingId(req.requestId)}
                          className="px-3 py-1 text-sm bg-red-100 text-red-700 rounded hover:bg-red-200"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
