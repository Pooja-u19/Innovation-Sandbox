import { useState, useEffect } from 'react';
import { api } from '../api';
import { LabProgressRecord } from '../types';

/**
 * Admin completion report — shows which students passed which lab exercises
 * (the cross-validation results), grouped per user with a per-course summary.
 */
export function LabProgressReport() {
  const [records, setRecords] = useState<LabProgressRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [courseFilter, setCourseFilter] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    load();
  }, []);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getAdminProgress(courseFilter || undefined);
      setRecords(data.progress || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load progress');
    } finally {
      setLoading(false);
    }
  };

  // Distinct courses for the filter dropdown
  const courses = Array.from(
    new Map(records.map(r => [r.courseId, r.courseName])).entries()
  ).map(([id, name]) => ({ id, name }));

  // Group by user
  const byUser = new Map<string, LabProgressRecord[]>();
  for (const r of records) {
    const key = r.userEmail || r.userId;
    const list = byUser.get(key) || [];
    list.push(r);
    byUser.set(key, list);
  }

  const totalPassed = records.filter(r => r.status === 'passed').length;

  if (loading) return <div className="text-center py-4">Loading completion data…</div>;

  return (
    <div className="bg-white rounded-lg shadow p-6">
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-lg font-semibold">✅ Lab Completion Report</h3>
        <div className="flex items-center gap-2">
          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="px-2 py-1 border rounded text-sm"
          >
            <option value="">All courses</option>
            {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button onClick={load} className="px-3 py-1 bg-blue-600 text-white rounded text-sm hover:bg-blue-700">
            Refresh
          </button>
        </div>
      </div>

      {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{error}</div>}

      <div className="grid grid-cols-3 gap-4 mb-4 text-center">
        <div className="p-3 bg-gray-50 rounded">
          <div className="text-2xl font-bold">{byUser.size}</div>
          <div className="text-xs text-gray-500">Students with attempts</div>
        </div>
        <div className="p-3 bg-gray-50 rounded">
          <div className="text-2xl font-bold text-green-600">{totalPassed}</div>
          <div className="text-xs text-gray-500">Exercises passed</div>
        </div>
        <div className="p-3 bg-gray-50 rounded">
          <div className="text-2xl font-bold">{records.length}</div>
          <div className="text-xs text-gray-500">Total verification attempts</div>
        </div>
      </div>

      {byUser.size === 0 ? (
        <p className="text-sm text-gray-400 italic">No verification attempts recorded yet.</p>
      ) : (
        <div className="space-y-2">
          {Array.from(byUser.entries()).map(([userKey, userRecords]) => {
            const passed = userRecords.filter(r => r.status === 'passed').length;
            const isOpen = expanded[userKey];
            return (
              <div key={userKey} className="border rounded-lg">
                <button
                  onClick={() => setExpanded(prev => ({ ...prev, [userKey]: !prev[userKey] }))}
                  className="w-full flex justify-between items-center p-3 hover:bg-gray-50"
                >
                  <span className="font-medium text-sm">{userKey}</span>
                  <span className="text-xs text-gray-500">
                    {passed}/{userRecords.length} passed {isOpen ? '▲' : '▼'}
                  </span>
                </button>
                {isOpen && (
                  <div className="border-t divide-y">
                    {userRecords
                      .sort((a, b) => a.courseName.localeCompare(b.courseName))
                      .map(r => (
                        <div key={r.progressKey} className="p-3 flex justify-between items-start gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">{r.exerciseTitle}</div>
                            <div className="text-xs text-gray-500">{r.courseName}</div>
                            <div className="text-[11px] text-gray-400">
                              {r.attempts} attempt(s) · last {new Date(r.verifiedAt).toLocaleString()}
                            </div>
                          </div>
                          <span className={`text-xs px-2 py-0.5 rounded whitespace-nowrap ${
                            r.status === 'passed' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                          }`}>
                            {r.status === 'passed' ? `✓ ${r.score}/${r.maxScore}` : '✗ failed'}
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
