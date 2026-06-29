import { useState, useEffect } from 'react';
import { api } from '../api';

interface UserUsage {
  userId: string;
  userEmail: string;
  totalHours: number;
  totalSessions: number;
  labs: Array<{
    labId: string;
    courseName: string;
    hours: number;
    createdAt: string;
    status: string;
  }>;
  lastUpdated: string;
}

interface UserLogin {
  userId: string;
  userEmail: string;
  totalLogins: number;
  lastLoginAt: string;
  firstLoginAt: string;
  logins: Array<{
    id: string;
    loginAt: string;
    ipAddress?: string;
    userAgent?: string;
  }>;
}

interface UsageSummary {
  totalHours: number;
  totalSessions: number;
  totalUsers: number;
  generatedAt: string;
}

interface CombinedUserData {
  userEmail: string;
  totalHours: number;
  totalSessions: number;
  totalLogins: number;
  lastLoginAt?: string;
  labs: UserUsage['labs'];
  logins: UserLogin['logins'];
}

export function UsageReport() {
  const [summary, setSummary] = useState<UsageSummary | null>(null);
  const [combinedUsers, setCombinedUsers] = useState<CombinedUserData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedUser, setExpandedUser] = useState<string | null>(null);
  const [totalLogins, setTotalLogins] = useState(0);

  useEffect(() => {
    loadUsageReport();
  }, []);

  const loadUsageReport = async () => {
    setLoading(true);
    try {
      const [usageData, loginData] = await Promise.all([
        api.getAdminUsageReport(),
        api.getLoginHistory(),
      ]);
      
      setSummary(usageData.summary);
      setTotalLogins(loginData.summary.totalLogins);
      
      // Combine usage and login data by user
      const userMap = new Map<string, CombinedUserData>();
      
      // Add usage data
      for (const user of usageData.users) {
        userMap.set(user.userEmail, {
          userEmail: user.userEmail,
          totalHours: user.totalHours,
          totalSessions: user.totalSessions,
          totalLogins: 0,
          labs: user.labs,
          logins: [],
        });
      }
      
      // Add login data
      for (const user of loginData.users) {
        if (userMap.has(user.userEmail)) {
          const existing = userMap.get(user.userEmail)!;
          existing.totalLogins = user.totalLogins;
          existing.lastLoginAt = user.lastLoginAt;
          existing.logins = user.logins;
        } else {
          userMap.set(user.userEmail, {
            userEmail: user.userEmail,
            totalHours: 0,
            totalSessions: 0,
            totalLogins: user.totalLogins,
            lastLoginAt: user.lastLoginAt,
            labs: [],
            logins: user.logins,
          });
        }
      }
      
      // Sort by last login
      const combined = Array.from(userMap.values()).sort((a, b) => {
        if (!a.lastLoginAt) return 1;
        if (!b.lastLoginAt) return -1;
        return new Date(b.lastLoginAt).getTime() - new Date(a.lastLoginAt).getTime();
      });
      
      setCombinedUsers(combined);
    } catch (err) {
      setError('Failed to load usage report');
    } finally {
      setLoading(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'running': return 'bg-green-100 text-green-700';
      case 'stopped': return 'bg-gray-100 text-gray-700';
      case 'terminated': return 'bg-red-100 text-red-700';
      default: return 'bg-yellow-100 text-yellow-700';
    }
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleString();
  };

  if (loading) return <div className="text-center py-4">Loading usage report...</div>;

  return (
    <div className="bg-white rounded-lg shadow p-6">
      <div className="flex justify-between items-center mb-6">
        <h3 className="text-lg font-semibold">📊 Usage Report</h3>
        <button
          onClick={loadUsageReport}
          className="px-3 py-1 text-sm bg-gray-100 rounded hover:bg-gray-200"
        >
          🔄 Refresh
        </button>
      </div>

      {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{error}</div>}


      {/* Summary Cards */}
      {summary && (
        <div className="grid grid-cols-4 gap-4 mb-6">
          <div className="bg-blue-50 rounded-lg p-4">
            <div className="text-2xl font-bold text-blue-700">{summary.totalHours.toFixed(1)}</div>
            <div className="text-sm text-blue-600">Total Hours</div>
          </div>
          <div className="bg-green-50 rounded-lg p-4">
            <div className="text-2xl font-bold text-green-700">{summary.totalSessions}</div>
            <div className="text-sm text-green-600">Lab Sessions</div>
          </div>
          <div className="bg-orange-50 rounded-lg p-4">
            <div className="text-2xl font-bold text-orange-700">{totalLogins}</div>
            <div className="text-sm text-orange-600">Total Logins</div>
          </div>
          <div className="bg-purple-50 rounded-lg p-4">
            <div className="text-2xl font-bold text-purple-700">{combinedUsers.length}</div>
            <div className="text-sm text-purple-600">Active Users</div>
          </div>
        </div>
      )}

      {/* User Usage Table */}
      {combinedUsers.length === 0 ? (
        <p className="text-gray-500 text-sm">No usage data available</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">User</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Last Login</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Logins</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Total Hours</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Sessions</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {combinedUsers.map(user => (
                <>
                  <tr key={user.userEmail} className="hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <div className="text-sm font-medium">{user.userEmail}</div>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {user.lastLoginAt ? formatDate(user.lastLoginAt) : '-'}
                    </td>
                    <td className="px-4 py-3 text-sm">{user.totalLogins}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-20 bg-gray-200 rounded-full h-2">
                          <div 
                            className="bg-blue-600 h-2 rounded-full" 
                            style={{ width: `${Math.min((user.totalHours / (summary?.totalHours || 1)) * 100, 100)}%` }}
                          />
                        </div>
                        <span className="text-sm font-medium">{user.totalHours.toFixed(1)}h</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm">{user.totalSessions}</td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setExpandedUser(expandedUser === user.userEmail ? null : user.userEmail)}
                        className="text-blue-600 hover:text-blue-800 text-sm"
                      >
                        {expandedUser === user.userEmail ? '▼ Hide' : '▶ Show'}
                      </button>
                    </td>
                  </tr>
                  {expandedUser === user.userEmail && (
                    <tr key={`${user.userEmail}-details`}>
                      <td colSpan={6} className="px-4 py-3 bg-gray-50">
                        <div className="grid grid-cols-2 gap-4">
                          {/* Login History */}
                          <div>
                            <h4 className="text-sm font-medium mb-2">🔐 Login History</h4>
                            <div className="space-y-1 max-h-48 overflow-auto">
                              {user.logins.length === 0 ? (
                                <p className="text-xs text-gray-400">No login records</p>
                              ) : (
                                user.logins.slice(0, 10).map(login => (
                                  <div key={login.id} className="flex justify-between items-center p-2 bg-white rounded border text-xs">
                                    <span>{formatDate(login.loginAt)}</span>
                                    {login.ipAddress && <span className="text-gray-400">{login.ipAddress}</span>}
                                  </div>
                                ))
                              )}
                            </div>
                          </div>
                          {/* Lab Sessions */}
                          <div>
                            <h4 className="text-sm font-medium mb-2">🧪 Lab Sessions</h4>
                            <div className="space-y-1 max-h-48 overflow-auto">
                              {user.labs.length === 0 ? (
                                <p className="text-xs text-gray-400">No lab sessions</p>
                              ) : (
                                user.labs.map(lab => (
                                  <div key={lab.labId} className="flex justify-between items-center p-2 bg-white rounded border text-xs">
                                    <div>
                                      <div className="font-medium">{lab.courseName}</div>
                                      <div className="text-gray-500">{formatDate(lab.createdAt)}</div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <span className={`px-2 py-0.5 rounded ${getStatusColor(lab.status)}`}>
                                        {lab.status}
                                      </span>
                                      <span className="font-medium">{lab.hours.toFixed(1)}h</span>
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {summary && (
        <div className="mt-4 text-xs text-gray-400 text-right">
          Report generated: {formatDate(summary.generatedAt)}
        </div>
      )}
    </div>
  );
}
