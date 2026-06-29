import { SandboxRecord, ProvisionRequest, ProvisionResponse } from './types';
import { auth } from './auth';

const API_BASE = import.meta.env.VITE_API_URL || 'https://ib8ajta4t9.execute-api.ap-south-1.amazonaws.com/prod';

async function request<T>(endpoint: string, options?: RequestInit): Promise<T> {
  // Get the ID token for authenticated requests
  const idToken = await auth.getIdToken();
  
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...options?.headers as Record<string, string>,
  };
  
  // Add Authorization header if we have a token
  if (idToken) {
    headers['Authorization'] = idToken;
  }
  
  const res = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ message: 'Request failed' }));
    throw new Error(error.error?.message || error.message || 'Request failed');
  }
  return res.json();
}

export const api = {
  listSandboxes: (ownerId: string) => 
    request<{ sandboxes: SandboxRecord[] }>(`/sandboxes?ownerId=${encodeURIComponent(ownerId)}`),
  
  getSandbox: (id: string) => 
    request<SandboxRecord>(`/sandboxes/${id}`),
  
  createSandbox: (data: ProvisionRequest) => 
    request<ProvisionResponse>('/sandboxes', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  
  extendLease: (id: string, days: number) => 
    request<SandboxRecord>(`/sandboxes/${id}/extend`, {
      method: 'POST',
      body: JSON.stringify({ extensionDays: days }),
    }),
  
  terminateSandbox: (id: string) => 
    request<void>(`/sandboxes/${id}`, { method: 'DELETE' }),
  
  listAllSandboxes: () => 
    request<{ sandboxes: SandboxRecord[] }>('/admin/sandboxes'),

  // Request workflow
  submitRequest: (data: {
    requesterId: string;
    requesterEmail: string;
    requesterName: string;
    projectName: string;
    projectDescription?: string;
    budgetLimit: number;
    leaseDurationDays: number;
    justification?: string;
  }) => request<{ requestId: string; status: string; message: string }>('/requests', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  listMyRequests: (requesterId: string) =>
    request<{ requests: import('./types').SandboxRequestRecord[] }>(`/requests?requesterId=${encodeURIComponent(requesterId)}`),

  listPendingRequests: () =>
    request<{ requests: import('./types').SandboxRequestRecord[]; totalCount: number }>('/admin/requests'),

  approveRequest: (requestId: string, adminEmail: string, budgetLimit?: number, leaseDurationDays?: number, scpTemplateIds?: string[]) =>
    request<{ message: string; sandboxId?: string }>(`/admin/requests/${requestId}/approve?adminEmail=${encodeURIComponent(adminEmail)}`, {
      method: 'POST',
      body: JSON.stringify({ budgetLimit, leaseDurationDays, scpTemplateIds }),
    }),

  rejectRequest: (requestId: string, adminEmail: string, reason: string) =>
    request<{ message: string }>(`/admin/requests/${requestId}/reject?adminEmail=${encodeURIComponent(adminEmail)}`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  bulkApprove: (requestIds: string[], adminEmail: string) =>
    request<{ message: string; results: Array<{ requestId: string; success: boolean; sandboxId?: string }> }>('/admin/requests/bulk-approve', {
      method: 'POST',
      body: JSON.stringify({ requestIds, adminEmail }),
    }),

  // Domain management
  getAdminDomains: () =>
    request<{ domains: string[] }>('/admin/settings/domains'),

  addDomain: (domain: string) =>
    request<{ message: string; domains: string[] }>('/admin/settings/domains', {
      method: 'POST',
      body: JSON.stringify({ domain }),
    }),

  removeDomain: (domain: string) =>
    request<{ message: string; domains: string[] }>(`/admin/settings/domains/${encodeURIComponent(domain)}`, {
      method: 'DELETE',
    }),

  getAllowedDomains: () =>
    request<{ domains: string[] }>('/settings/domains'),

  // User management
  listUsers: () =>
    request<{ users: Array<{
      username: string;
      email: string;
      givenName: string;
      familyName: string;
      status: string;
      enabled: boolean;
      createdAt: string;
      isAdmin: boolean;
    }> }>('/admin/users'),

  createUser: (data: {
    email: string;
    givenName: string;
    familyName: string;
    isAdmin?: boolean;
    temporaryPassword?: string;
  }) => request<{ message: string; user: unknown }>('/admin/users', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  deleteUser: (username: string) =>
    request<{ message: string }>(`/admin/users/${encodeURIComponent(username)}`, {
      method: 'DELETE',
    }),

  resetUserPassword: (username: string, newPassword: string, permanent: boolean = true) =>
    request<{ message: string }>(`/admin/users/${encodeURIComponent(username)}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword, permanent }),
    }),

  // SCP Template management
  listSCPTemplates: () =>
    request<{ templates: Array<{
      id: string;
      name: string;
      description: string;
      category: string;
      policy: object;
      isBuiltIn: boolean;
    }> }>('/admin/scp-templates'),

  createSCPTemplate: (data: {
    name: string;
    description: string;
    category: string;
    policy: object;
  }) => request<{ message: string; template: unknown }>('/admin/scp-templates', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  updateSCPTemplate: (id: string, data: {
    name?: string;
    description?: string;
    category?: string;
    policy?: object;
  }) => request<{ message: string; template: unknown }>(`/admin/scp-templates/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),

  deleteSCPTemplate: (id: string) =>
    request<{ message: string }>(`/admin/scp-templates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // SCP AI generation
  generateSCP: (prompt: string, options?: { strictMode?: boolean; targetRegions?: string[] }) =>
    request<{
      policy: object;
      explanation: string;
      recommendations?: string[];
      validation: {
        valid: boolean;
        errors: string[];
        warnings: string[];
        info: string[];
        securityScore: number;
        suggestions: string[];
      };
    }>('/admin/scp-templates/generate', {
      method: 'POST',
      body: JSON.stringify({ prompt, ...options }),
    }),

  validateSCP: (policy: object) =>
    request<{
      validation: {
        valid: boolean;
        errors: string[];
        warnings: string[];
        info: string[];
        securityScore: number;
        suggestions: string[];
      };
    }>('/admin/scp-templates/validate', {
      method: 'POST',
      body: JSON.stringify({ policy }),
    }),

  // Get example prompts and AWS service info
  getSCPExamples: () =>
    request<{
      examples: Array<{ category: string; prompts: string[] }>;
    }>('/admin/scp-templates/examples'),

  getAWSServices: () =>
    request<{
      services: string[];
      highRisk: string[];
      expensive: string[];
      regions: string[];
    }>('/admin/scp-templates/services'),

  // Simulate SCP against test actions
  simulateSCP: (policy: object, testCases?: Array<{
    action: string;
    resource?: string;
    region?: string;
    conditions?: Record<string, string>;
    description?: string;
  }>) =>
    request<{
      results: Array<{
        testCase: {
          action: string;
          resource?: string;
          region?: string;
          conditions?: Record<string, string>;
          description?: string;
        };
        decision: 'ALLOW' | 'DENY' | 'IMPLICIT_DENY';
        matchedStatement?: string;
        reason: string;
      }>;
      summary: {
        total: number;
        allowed: number;
        denied: number;
        implicitDeny: number;
        byService: Record<string, { allowed: number; denied: number }>;
      };
    }>('/admin/scp-templates/simulate', {
      method: 'POST',
      body: JSON.stringify({ policy, testCases }),
    }),

  // Course management
  listCourses: () =>
    request<{
      courses: Array<{
        id: string;
        title: string;
        description: string;
        category: string;
        difficulty: 'beginner' | 'intermediate' | 'advanced';
        duration: string;
        modules: Array<{
          id: string;
          title: string;
          description: string;
          content: string;
          order: number;
        }>;
        tags: string[];
        createdAt: string;
        updatedAt: string;
        isPublished: boolean;
      }>;
    }>('/admin/courses'),

  getCourse: (id: string) =>
    request<{
      course: {
        id: string;
        title: string;
        description: string;
        category: string;
        difficulty: 'beginner' | 'intermediate' | 'advanced';
        duration: string;
        modules: Array<{
          id: string;
          title: string;
          description: string;
          content: string;
          order: number;
          exercises?: Array<{
            id: string;
            title: string;
            description: string;
            type: 'code' | 'quiz' | 'project';
            content: string;
            solution?: string;
            validation?: {
              type: 'script';
              script: string;
              points?: number;
              timeoutSeconds?: number;
            };
          }>;
        }>;
        tags: string[];
        createdAt: string;
        updatedAt: string;
        isPublished: boolean;
      };
    }>(`/admin/courses/${encodeURIComponent(id)}`),

  createCourse: (data: {
    title: string;
    description?: string;
    category?: string;
    difficulty?: 'beginner' | 'intermediate' | 'advanced';
    duration?: string;
    modules?: Array<unknown>;
    tags?: string[];
    isPublished?: boolean;
  }) =>
    request<{ message: string; course: unknown }>('/admin/courses', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateCourse: (id: string, data: {
    title?: string;
    description?: string;
    category?: string;
    difficulty?: 'beginner' | 'intermediate' | 'advanced';
    duration?: string;
    modules?: Array<unknown>;
    tags?: string[];
    isPublished?: boolean;
  }) =>
    request<{ message: string; course: unknown }>(`/admin/courses/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteCourse: (id: string) =>
    request<{ message: string }>(`/admin/courses/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  generateCourse: (prompt: string, options?: {
    category?: string;
    difficulty?: 'beginner' | 'intermediate' | 'advanced';
    moduleCount?: number;
  }) =>
    request<{
      course: {
        title: string;
        description: string;
        category: string;
        difficulty: 'beginner' | 'intermediate' | 'advanced';
        duration: string;
        modules: Array<{
          id: string;
          title: string;
          description: string;
          content: string;
          order: number;
          exercises?: Array<{
            id: string;
            title: string;
            description: string;
            type: 'code' | 'quiz' | 'project';
            content: string;
            solution?: string;
            validation?: {
              type: 'script';
              script: string;
              points?: number;
              timeoutSeconds?: number;
            };
          }>;
        }>;
        tags: string[];
      };
      explanation: string;
    }>('/admin/courses/generate', {
      method: 'POST',
      body: JSON.stringify({ prompt, ...options }),
    }),

  // Lab management
  listLabs: (sandboxId: string) =>
    request<{
      labs: Array<{
        id: string;
        sandboxId: string;
        courseId: string;
        courseName: string;
        instanceId?: string;
        instanceState: string;
        publicIp?: string;
        ssmSessionUrl?: string;
        createdAt: string;
        expiresAt: string;
      }>;
    }>(`/labs?sandboxId=${encodeURIComponent(sandboxId)}`),

  getLab: (id: string) =>
    request<{
      lab: {
        id: string;
        sandboxId: string;
        courseId: string;
        courseName: string;
        instanceId?: string;
        instanceState: string;
        publicIp?: string;
        privateIp?: string;
        ssmSessionUrl?: string;
        createdAt: string;
        expiresAt: string;
      };
    }>(`/labs/${encodeURIComponent(id)}`),

  // Admin: List all labs
  listAllLabs: () =>
    request<{
      labs: Array<{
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
      }>;
    }>('/labs?all=true'),

  createLab: (data: {
    sandboxId: string;
    courseId: string;
    courseName: string;
    userId: string;
    userEmail: string;
    tools?: string[];
    instanceType?: string;
  }) =>
    request<{ message: string; lab: unknown }>('/labs', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  startLab: (id: string) =>
    request<{ message: string; lab: unknown }>(`/labs/${encodeURIComponent(id)}/start`, {
      method: 'POST',
    }),

  stopLab: (id: string) =>
    request<{ message: string; lab: unknown }>(`/labs/${encodeURIComponent(id)}/stop`, {
      method: 'POST',
    }),

  deleteLab: (id: string) =>
    request<{ message: string }>(`/labs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  whitelistLabIp: (labId: string, ipAddress: string) =>
    request<{ message: string }>(`/labs/${encodeURIComponent(labId)}/whitelist`, {
      method: 'POST',
      body: JSON.stringify({ ipAddress }),
    }),

  // Lab completion validation (cross-validation / grading)
  verifyExercise: (labId: string, exerciseId: string) =>
    request<{
      passed: boolean;
      exitCode: number;
      output: string;
      error?: string;
      record: import('./types').LabProgressRecord;
      summary: {
        courseId: string;
        gradableExercises: number;
        passedExercises: number;
        percentComplete: number;
      };
    }>(`/labs/${encodeURIComponent(labId)}/verify`, {
      method: 'POST',
      body: JSON.stringify({ exerciseId }),
    }),

  getLabProgress: (labId: string) =>
    request<{
      progress: import('./types').LabProgressRecord[];
      summary: {
        courseId: string;
        gradableExercises: number;
        passedExercises: number;
        percentComplete: number;
      };
    }>(`/labs/${encodeURIComponent(labId)}/progress`),

  getAdminProgress: (courseId?: string) => {
    const query = courseId ? `?courseId=${encodeURIComponent(courseId)}` : '';
    return request<{ progress: import('./types').LabProgressRecord[] }>(`/admin/progress${query}`);
  },

  // Course Assignment management
  getUserAssignments: (userId: string) =>
    request<{
      assignments: Array<{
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
          currentModuleId?: string;
          percentComplete: number;
          lastAccessedAt?: string;
        };
        completedAt?: string;
      }>;
    }>(`/assignments?userId=${encodeURIComponent(userId)}`),

  updateAssignmentProgress: (assignmentId: string, progress: {
    completedModules?: string[];
    currentModuleId?: string;
    percentComplete?: number;
  }) =>
    request<{ message: string; assignment: unknown }>(`/assignments/${encodeURIComponent(assignmentId)}/progress`, {
      method: 'PUT',
      body: JSON.stringify(progress),
    }),

  // Admin assignment management
  listAllAssignments: (filters?: { courseId?: string; userId?: string }) => {
    const params = new URLSearchParams();
    if (filters?.courseId) params.append('courseId', filters.courseId);
    if (filters?.userId) params.append('userId', filters.userId);
    const query = params.toString() ? `?${params.toString()}` : '';
    return request<{
      assignments: Array<{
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
      }>;
    }>(`/admin/assignments${query}`);
  },

  assignCourse: (data: {
    courseId: string;
    userId?: string;
    userEmail?: string;
    userIds?: string[];
    assignedBy: string;
    dueDate?: string;
  }) =>
    request<{ message: string; assignment?: unknown; success?: number; failed?: number }>('/admin/assignments', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  removeAssignment: (assignmentId: string) =>
    request<{ message: string }>(`/admin/assignments/${encodeURIComponent(assignmentId)}`, {
      method: 'DELETE',
    }),

  // Usage Reports
  getUserUsage: (userId: string) =>
    request<{
      usage: {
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
      };
    }>(`/usage?userId=${encodeURIComponent(userId)}`),

  getAdminUsageReport: () =>
    request<{
      summary: {
        totalHours: number;
        totalSessions: number;
        totalUsers: number;
        generatedAt: string;
      };
      users: Array<{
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
      }>;
    }>('/admin/usage'),

  // Login Tracking
  recordLogin: (userId: string, userEmail: string) =>
    request<{ message: string; login: unknown }>('/login-event', {
      method: 'POST',
      body: JSON.stringify({ userId, userEmail }),
    }),

  getLoginHistory: () =>
    request<{
      summary: {
        totalLogins: number;
        uniqueUsers: number;
        generatedAt: string;
      };
      users: Array<{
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
      }>;
    }>('/admin/logins'),
};
