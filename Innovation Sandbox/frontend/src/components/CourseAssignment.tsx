import { useState, useEffect } from 'react';
import { api } from '../api';

interface Assignment {
  id: string;
  courseId: string;
  courseName: string;
  userId: string;
  userEmail: string;
  assignedBy: string;
  assignedAt: string;
  dueDate?: string;
  status: 'assigned' | 'in_progress' | 'completed';
  progress: {
    completedModules: string[];
    percentComplete: number;
  };
  completedAt?: string;
}

interface Course {
  id: string;
  title: string;
  isPublished: boolean;
}

interface User {
  username: string;
  email: string;
  givenName: string;
  familyName: string;
}

interface CourseAssignmentProps {
  adminEmail: string;
}

export function CourseAssignment({ adminEmail }: CourseAssignmentProps) {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState('');
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [dueDate, setDueDate] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [filterCourse, setFilterCourse] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [assignmentsData, coursesData, usersData] = await Promise.all([
        api.listAllAssignments(),
        api.listCourses(),
        api.listUsers(),
      ]);
      setAssignments(assignmentsData.assignments || []);
      setCourses(coursesData.courses || []);
      setUsers(usersData.users || []);
    } catch (err) {
      setError('Failed to load data');
    } finally {
      setLoading(false);
    }
  };


  const handleAssign = async () => {
    if (!selectedCourse || selectedUsers.length === 0) {
      setError('Please select a course and at least one user');
      return;
    }

    setAssigning(true);
    setError('');

    try {
      await api.assignCourse({
        courseId: selectedCourse,
        userIds: selectedUsers,
        assignedBy: adminEmail,
        dueDate: dueDate || undefined,
      });
      setShowAssignModal(false);
      setSelectedCourse('');
      setSelectedUsers([]);
      setDueDate('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign course');
    } finally {
      setAssigning(false);
    }
  };

  const handleRemove = async (assignmentId: string) => {
    if (!confirm('Remove this course assignment?')) return;
    
    try {
      await api.removeAssignment(assignmentId);
      await loadData();
    } catch (err) {
      setError('Failed to remove assignment');
    }
  };

  const toggleUserSelection = (email: string) => {
    setSelectedUsers(prev => 
      prev.includes(email) 
        ? prev.filter(u => u !== email)
        : [...prev, email]
    );
  };

  const filteredAssignments = assignments.filter(a => {
    if (filterCourse && a.courseId !== filterCourse) return false;
    if (filterStatus && a.status !== filterStatus) return false;
    return true;
  });

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return 'bg-green-100 text-green-700';
      case 'in_progress': return 'bg-blue-100 text-blue-700';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  if (loading) return <div className="text-center py-4">Loading...</div>;

  return (
    <div className="bg-white rounded-lg shadow p-6">
      <div className="flex justify-between items-center mb-6">
        <h3 className="text-lg font-semibold">📚 Course Assignments</h3>
        <button
          onClick={() => setShowAssignModal(true)}
          className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
        >
          + Assign Course
        </button>
      </div>

      {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{error}</div>}

      {/* Filters */}
      <div className="flex gap-4 mb-4">
        <select
          value={filterCourse}
          onChange={(e) => setFilterCourse(e.target.value)}
          className="px-3 py-2 border rounded text-sm"
        >
          <option value="">All Courses</option>
          {courses.map(c => (
            <option key={c.id} value={c.id}>{c.title}</option>
          ))}
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="px-3 py-2 border rounded text-sm"
        >
          <option value="">All Status</option>
          <option value="assigned">Assigned</option>
          <option value="in_progress">In Progress</option>
          <option value="completed">Completed</option>
        </select>
      </div>


      {/* Assignments Table */}
      {filteredAssignments.length === 0 ? (
        <p className="text-gray-500 text-sm">No assignments found</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">User</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Course</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Progress</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Due Date</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {filteredAssignments.map(a => (
                <tr key={a.id}>
                  <td className="px-4 py-3">
                    <div className="text-sm font-medium">{a.userEmail}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-sm">{a.courseName}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 text-xs rounded-full ${getStatusColor(a.status)}`}>
                      {a.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-24 bg-gray-200 rounded-full h-2">
                        <div 
                          className="bg-blue-600 h-2 rounded-full" 
                          style={{ width: `${a.progress.percentComplete}%` }}
                        />
                      </div>
                      <span className="text-xs text-gray-500">{a.progress.percentComplete}%</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-500">
                    {a.dueDate ? new Date(a.dueDate).toLocaleDateString() : '-'}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => handleRemove(a.id)}
                      className="text-red-600 hover:text-red-800 text-sm"
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Assign Modal */}
      {showAssignModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-lg w-full max-h-[80vh] overflow-y-auto">
            <h3 className="text-lg font-semibold mb-4">Assign Course to Users</h3>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Course</label>
                <select
                  value={selectedCourse}
                  onChange={(e) => setSelectedCourse(e.target.value)}
                  className="w-full px-3 py-2 border rounded"
                >
                  <option value="">Select a course</option>
                  {courses.filter(c => c.isPublished).map(c => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Due Date (optional)</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 border rounded"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Select Users ({selectedUsers.length} selected)
                </label>
                <div className="border rounded max-h-48 overflow-y-auto">
                  {users.map(u => (
                    <label 
                      key={u.username} 
                      className="flex items-center px-3 py-2 hover:bg-gray-50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedUsers.includes(u.email)}
                        onChange={() => toggleUserSelection(u.email)}
                        className="mr-3"
                      />
                      <div>
                        <div className="text-sm font-medium">{u.givenName} {u.familyName}</div>
                        <div className="text-xs text-gray-500">{u.email}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setShowAssignModal(false)}
                className="px-4 py-2 border rounded hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleAssign}
                disabled={assigning || !selectedCourse || selectedUsers.length === 0}
                className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
              >
                {assigning ? 'Assigning...' : 'Assign'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
