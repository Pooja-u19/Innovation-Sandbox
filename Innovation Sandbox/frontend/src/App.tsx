import { useState, useEffect } from 'react';
import { SandboxRecord, SandboxRequestRecord } from './types';
import { api } from './api';
import { auth, AuthUser } from './auth';
import { SandboxCard } from './components/SandboxCard';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminRequests } from './components/AdminRequests';
import { RequestForm } from './components/RequestForm';
import { LoginForm, SignUpForm, ConfirmForm, NewPasswordForm } from './components/AuthForms';
import { DomainManagement } from './components/DomainManagement';
import { UserManagement } from './components/UserManagement';
import { SCPManagement } from './components/SCPManagement';
import { CourseManagement } from './components/CourseManagement';
import { LabEnvironment } from './components/LabEnvironment';
import { AdminBudget } from './components/AdminBudget';
import { CourseAssignment } from './components/CourseAssignment';
import { UsageReport } from './components/UsageReport';
import { LabProgressReport } from './components/LabProgressReport';

type AuthView = 'login' | 'signup' | 'confirm' | 'newpassword';
type MainView = 'sandboxes' | 'requests' | 'courses' | 'labs' | 'admin-sandboxes' | 'admin-requests' | 'admin-settings' | 'admin-courses' | 'admin-budget' | 'admin-assignments' | 'admin-usage' | 'admin-progress';

function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authView, setAuthView] = useState<AuthView>('login');
  const [pendingEmail, setPendingEmail] = useState('');
  const [authLoading, setAuthLoading] = useState(true);
  
  const [sandboxes, setSandboxes] = useState<SandboxRecord[]>([]);
  const [myRequests, setMyRequests] = useState<SandboxRequestRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [view, setView] = useState<MainView>('sandboxes');
  const [selectedCourseForLab, setSelectedCourseForLab] = useState<{ courseId: string; courseName: string; tools: string[] } | null>(null);

  useEffect(() => {
    checkAuth();
  }, []);

  useEffect(() => {
    if (user) {
      if (view === 'sandboxes') loadSandboxes();
      if (view === 'requests') loadMyRequests();
    }
  }, [user, view]);

  const checkAuth = async () => {
    try {
      const currentUser = await auth.getCurrentUser();
      setUser(currentUser);
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  };

  const loadSandboxes = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const data = await api.listSandboxes(user.email);
      setSandboxes(data.sandboxes || []);
    } catch (err) {
      console.error('Failed to load sandboxes:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadMyRequests = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const data = await api.listMyRequests(user.email);
      setMyRequests(data.requests || []);
    } catch (err) {
      console.error('Failed to load requests:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    auth.signOut();
    setUser(null);
    setAuthView('login');
  };

  const handleSubmitRequest = async (data: Parameters<typeof api.submitRequest>[0]) => {
    await api.submitRequest(data);
    setShowRequestForm(false);
    setView('requests');
    loadMyRequests();
  };

  const handleExtend = async (id: string) => {
    if (confirm('Extend lease by 14 days?')) {
      await api.extendLease(id, 14);
      loadSandboxes();
    }
  };

  const handleTerminate = async (id: string) => {
    if (confirm('Are you sure you want to terminate this sandbox?')) {
      await api.terminateSandbox(id);
      loadSandboxes();
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="text-gray-500">Loading...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <div className="bg-white p-8 rounded-lg shadow-lg max-w-md w-full">
          <h1 className="text-2xl font-bold text-center mb-6">Innovation Sandbox</h1>
          
          {authView === 'login' && (
            <LoginForm
              onSuccess={checkAuth}
              onSwitchToSignUp={() => setAuthView('signup')}
              onNewPasswordRequired={() => setAuthView('newpassword')}
            />
          )}
          
          {authView === 'signup' && (
            <SignUpForm
              onSuccess={(email) => {
                setPendingEmail(email);
                setAuthView('confirm');
              }}
              onSwitchToLogin={() => setAuthView('login')}
            />
          )}
          
          {authView === 'confirm' && (
            <ConfirmForm
              email={pendingEmail}
              onSuccess={() => setAuthView('login')}
            />
          )}
          
          {authView === 'newpassword' && (
            <NewPasswordForm onSuccess={checkAuth} />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100">
      <header className="bg-white shadow">
        <div className="max-w-7xl mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="text-xl font-bold text-gray-900">Innovation Sandbox</h1>
          <div className="flex items-center space-x-4">
            <div className="flex bg-gray-100 rounded-lg p-1 text-sm">
              <button
                onClick={() => setView('sandboxes')}
                className={`px-3 py-1 rounded ${view === 'sandboxes' ? 'bg-white shadow' : ''}`}
              >
                My Sandboxes
              </button>
              <button
                onClick={() => setView('requests')}
                className={`px-3 py-1 rounded ${view === 'requests' ? 'bg-white shadow' : ''}`}
              >
                My Requests
              </button>
              <button
                onClick={() => setView('courses')}
                className={`px-3 py-1 rounded ${view === 'courses' ? 'bg-white shadow' : ''}`}
              >
                Courses
              </button>
              <button
                onClick={() => setView('labs')}
                className={`px-3 py-1 rounded ${view === 'labs' ? 'bg-white shadow' : ''}`}
              >
                Labs
              </button>
              {user.isAdmin && (
                <>
                  <button
                    onClick={() => setView('admin-sandboxes')}
                    className={`px-3 py-1 rounded ${view === 'admin-sandboxes' ? 'bg-white shadow' : ''}`}
                  >
                    All Sandboxes
                  </button>
                  <button
                    onClick={() => setView('admin-requests')}
                    className={`px-3 py-1 rounded ${view === 'admin-requests' ? 'bg-white shadow' : ''}`}
                  >
                    Approvals
                  </button>
                  <button
                    onClick={() => setView('admin-settings')}
                    className={`px-3 py-1 rounded ${view === 'admin-settings' ? 'bg-white shadow' : ''}`}
                  >
                    Settings
                  </button>
                  <button
                    onClick={() => setView('admin-courses')}
                    className={`px-3 py-1 rounded ${view === 'admin-courses' ? 'bg-white shadow' : ''}`}
                  >
                    Courses
                  </button>
                  <button
                    onClick={() => setView('admin-budget')}
                    className={`px-3 py-1 rounded ${view === 'admin-budget' ? 'bg-white shadow' : ''}`}
                  >
                    💰 Budget
                  </button>
                  <button
                    onClick={() => setView('admin-assignments')}
                    className={`px-3 py-1 rounded ${view === 'admin-assignments' ? 'bg-white shadow' : ''}`}
                  >
                    📋 Assignments
                  </button>
                  <button
                    onClick={() => setView('admin-usage')}
                    className={`px-3 py-1 rounded ${view === 'admin-usage' ? 'bg-white shadow' : ''}`}
                  >
                    📊 Usage
                  </button>
                  <button
                    onClick={() => setView('admin-progress')}
                    className={`px-3 py-1 rounded ${view === 'admin-progress' ? 'bg-white shadow' : ''}`}
                  >
                    ✅ Completion
                  </button>
                </>
              )}
            </div>
            <div className="text-sm">
              <span className="text-gray-600">{user.givenName} {user.familyName}</span>
              {user.isAdmin && (
                <span className="ml-2 px-2 py-0.5 bg-purple-100 text-purple-700 text-xs rounded-full">
                  Admin
                </span>
              )}
            </div>
            <button
              onClick={handleLogout}
              className="text-sm text-gray-500 hover:text-gray-700"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8">
        {view === 'admin-sandboxes' && user.isAdmin && <AdminDashboard />}
        
        {view === 'admin-requests' && user.isAdmin && <AdminRequests adminEmail={user.email} />}

        {view === 'admin-settings' && user.isAdmin && (
          <div className="space-y-6">
            <h2 className="text-lg font-semibold">Admin Settings</h2>
            <UserManagement />
            <SCPManagement />
            <DomainManagement />
          </div>
        )}

        {view === 'admin-courses' && user.isAdmin && (
          <div className="space-y-6">
            <h2 className="text-lg font-semibold">Course Management</h2>
            <CourseManagement isAdmin={true} />
          </div>
        )}

        {view === 'admin-budget' && user.isAdmin && (
          <div className="space-y-6">
            <h2 className="text-lg font-semibold">💰 Budget & Resource Management</h2>
            <AdminBudget />
          </div>
        )}

        {view === 'admin-assignments' && user.isAdmin && (
          <div className="space-y-6">
            <h2 className="text-lg font-semibold">📋 Course Assignments</h2>
            <CourseAssignment adminEmail={user.email} />
          </div>
        )}

        {view === 'admin-usage' && user.isAdmin && (
          <div className="space-y-6">
            <h2 className="text-lg font-semibold">📊 Usage Report</h2>
            <UsageReport />
          </div>
        )}

        {view === 'admin-progress' && user.isAdmin && (
          <div className="space-y-6">
            <h2 className="text-lg font-semibold">✅ Lab Completion</h2>
            <p className="text-sm text-gray-600">See which students passed each lab exercise, verified by running the grader on their lab instance.</p>
            <LabProgressReport />
          </div>
        )}

        {view === 'courses' && (
          <div className="space-y-6">
            <h2 className="text-lg font-semibold">My Courses</h2>
            <p className="text-sm text-gray-600">View your assigned courses and track progress. Click to start a lab.</p>
            <CourseManagement 
              isAdmin={false}
              sandboxId={sandboxes[0]?.sandboxId}
              userId={user.email}
              onOpenLab={(courseId, courseName, tools) => {
                setSelectedCourseForLab({ courseId, courseName, tools });
                setView('labs');
              }}
            />
          </div>
        )}

        {view === 'labs' && (
          <div className="space-y-6">
            <h2 className="text-lg font-semibold">My Lab Environments</h2>
            {sandboxes.length > 0 ? (
              <LabEnvironment 
                sandboxId={sandboxes[0].sandboxId}
                userId={user.email}
                userEmail={user.email}
                courseToOpen={selectedCourseForLab}
                onCourseOpened={() => setSelectedCourseForLab(null)}
              />
            ) : (
              <div className="bg-white rounded-lg shadow p-6 text-center">
                <p className="text-gray-500">You need an approved sandbox to use labs.</p>
                <button
                  onClick={() => setShowRequestForm(true)}
                  className="mt-4 px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
                >
                  Request a Sandbox
                </button>
              </div>
            )}
          </div>
        )}

        {view === 'requests' && (
          <>
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-lg font-semibold">My Requests</h2>
              <button
                onClick={() => setShowRequestForm(true)}
                className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
              >
                + Request Sandbox
              </button>
            </div>

            {loading ? (
              <div className="text-center py-8">Loading...</div>
            ) : myRequests.length === 0 ? (
              <div className="text-center py-12 bg-white rounded-lg shadow">
                <p className="text-gray-500 mb-4">No requests yet</p>
                <button
                  onClick={() => setShowRequestForm(true)}
                  className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
                >
                  Submit Your First Request
                </button>
              </div>
            ) : (
              <div className="bg-white rounded-lg shadow overflow-hidden">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Project</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Budget</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Duration</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Submitted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {myRequests.map(req => (
                      <tr key={req.requestId}>
                        <td className="px-6 py-4 font-medium">{req.projectName}</td>
                        <td className="px-6 py-4">${req.budgetLimit}</td>
                        <td className="px-6 py-4">{req.leaseDurationDays} days</td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 text-xs rounded-full ${
                            req.status === 'PENDING' ? 'bg-yellow-100 text-yellow-800' :
                            req.status === 'APPROVED' ? 'bg-green-100 text-green-800' :
                            'bg-red-100 text-red-800'
                          }`}>
                            {req.status}
                          </span>
                          {req.rejectionReason && (
                            <p className="text-xs text-red-600 mt-1">{req.rejectionReason}</p>
                          )}
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-500">
                          {new Date(req.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {view === 'sandboxes' && (
          <>
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-lg font-semibold">My Sandboxes</h2>
              <button
                onClick={() => setShowRequestForm(true)}
                className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
              >
                + Request Sandbox
              </button>
            </div>

            {loading ? (
              <div className="text-center py-8">Loading...</div>
            ) : sandboxes.length === 0 ? (
              <div className="text-center py-12 bg-white rounded-lg shadow">
                <p className="text-gray-500 mb-4">No sandboxes yet</p>
                <p className="text-sm text-gray-400 mb-4">Submit a request and wait for admin approval</p>
                <button
                  onClick={() => setShowRequestForm(true)}
                  className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
                >
                  Request a Sandbox
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {sandboxes.map(sandbox => (
                  <SandboxCard
                    key={sandbox.sandboxId}
                    sandbox={sandbox}
                    onExtend={handleExtend}
                    onTerminate={handleTerminate}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </main>

      {showRequestForm && user && (
        <RequestForm
          userEmail={user.email}
          userName={`${user.givenName} ${user.familyName}`}
          onSubmit={handleSubmitRequest}
          onCancel={() => setShowRequestForm(false)}
        />
      )}
    </div>
  );
}

export default App;
