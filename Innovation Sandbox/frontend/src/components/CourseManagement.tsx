import { useState, useEffect } from 'react';
import { api } from '../api';

interface CourseModule {
  id: string;
  title: string;
  description: string;
  content: string;
  order: number;
  exercises?: Exercise[];
}

interface ExerciseValidation {
  type: 'script';
  script: string;
  points?: number;
  timeoutSeconds?: number;
}

interface Exercise {
  id: string;
  title: string;
  description: string;
  type: 'code' | 'quiz' | 'project';
  content: string;
  solution?: string;
  validation?: ExerciseValidation;
}

interface Course {
  id: string;
  title: string;
  description: string;
  category: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  duration: string;
  modules: CourseModule[];
  tags: string[];
  createdAt: string;
  updatedAt: string;
  isPublished: boolean;
}

const CATEGORIES = ['Programming', 'Cloud', 'DevOps', 'Security', 'Data', 'AI/ML', 'Web', 'Mobile', 'Other'];
const DIFFICULTIES = ['beginner', 'intermediate', 'advanced'] as const;

const EXAMPLE_PROMPTS = [
  { category: 'Programming', prompt: 'Python fundamentals for beginners with hands-on exercises' },
  { category: 'Programming', prompt: 'Java object-oriented programming with design patterns' },
  { category: 'Cloud', prompt: 'AWS fundamentals covering EC2, S3, and Lambda' },
  { category: 'DevOps', prompt: 'Docker and Kubernetes for containerization' },
  { category: 'Security', prompt: 'Web application security and OWASP top 10' },
  { category: 'Data', prompt: 'SQL and database design fundamentals' },
];

interface Assignment {
  id: string;
  courseId: string;
  courseName: string;
  status: 'assigned' | 'in_progress' | 'completed';
  progress: {
    completedModules: string[];
    percentComplete: number;
  };
  dueDate?: string;
}

interface CourseManagementProps {
  isAdmin?: boolean;
  sandboxId?: string;
  userId?: string;
  onOpenLab?: (courseId: string, courseName: string, tools: string[]) => void;
}

export function CourseManagement({ isAdmin = true, sandboxId, userId, onOpenLab }: CourseManagementProps) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiCategory, setAiCategory] = useState('Programming');
  const [aiDifficulty, setAiDifficulty] = useState<'beginner' | 'intermediate' | 'advanced'>('beginner');
  const [aiModuleCount, setAiModuleCount] = useState(5);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiResult, setAiResult] = useState<{ course: Partial<Course>; explanation: string } | null>(null);
  const [openingLabFor, setOpeningLabFor] = useState<string | null>(null);
  // Grader editing state, keyed by exerciseId
  const [graderEdits, setGraderEdits] = useState<Record<string, { script: string; points: string }>>({});
  const [savingGrader, setSavingGrader] = useState<string | null>(null);

  const [formData, setFormData] = useState<{
    title: string;
    description: string;
    category: string;
    difficulty: 'beginner' | 'intermediate' | 'advanced';
    duration: string;
    tags: string;
    isPublished: boolean;
  }>({
    title: '',
    description: '',
    category: 'Programming',
    difficulty: 'beginner',
    duration: '',
    tags: '',
    isPublished: false,
  });
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);

  useEffect(() => {
    loadCourses();
  }, [userId]);

  const loadCourses = async () => {
    try {
      const data = await api.listCourses();
      setCourses(data.courses || []);
      
      // Load user assignments if not admin
      if (!isAdmin && userId) {
        const assignmentData = await api.getUserAssignments(userId);
        setAssignments(assignmentData.assignments || []);
      }
    } catch (err) {
      setError('Failed to load courses');
    } finally {
      setLoading(false);
    }
  };

  // Filter courses for non-admin users to show only assigned courses
  const getDisplayCourses = () => {
    if (isAdmin) return courses;
    if (assignments.length === 0) return courses.filter(c => c.isPublished); // Show all published if no assignments
    
    // Show assigned courses first, then other published courses
    const assignedCourseIds = new Set(assignments.map(a => a.courseId));
    const assignedCourses = courses.filter(c => assignedCourseIds.has(c.id));
    const otherCourses = courses.filter(c => c.isPublished && !assignedCourseIds.has(c.id));
    return [...assignedCourses, ...otherCourses];
  };

  const getAssignmentForCourse = (courseId: string): Assignment | undefined => {
    return assignments.find(a => a.courseId === courseId);
  };

  const handleCreate = async () => {
    try {
      setError('');
      await api.createCourse({
        title: formData.title,
        description: formData.description,
        category: formData.category,
        difficulty: formData.difficulty,
        duration: formData.duration,
        tags: formData.tags.split(',').map(t => t.trim()).filter(Boolean),
        isPublished: formData.isPublished,
      });
      setShowCreate(false);
      resetForm();
      loadCourses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create course');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this course?')) return;
    try {
      await api.deleteCourse(id);
      loadCourses();
    } catch (err) {
      setError('Failed to delete course');
    }
  };

  const handleEdit = (course: Course) => {
    setEditingCourse(course);
    setFormData({
      title: course.title,
      description: course.description,
      category: course.category,
      difficulty: course.difficulty,
      duration: course.duration,
      tags: course.tags?.join(', ') || '',
      isPublished: course.isPublished,
    });
    setShowCreate(false);
    setShowAI(false);
    setSelectedCourse(null);
  };

  const handleUpdate = async () => {
    if (!editingCourse) return;
    try {
      setError('');
      await api.updateCourse(editingCourse.id, {
        title: formData.title,
        description: formData.description,
        category: formData.category,
        difficulty: formData.difficulty,
        duration: formData.duration,
        tags: formData.tags.split(',').map(t => t.trim()).filter(Boolean),
        isPublished: formData.isPublished,
      });
      setEditingCourse(null);
      resetForm();
      loadCourses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update course');
    }
  };

  const handleTogglePublish = async (course: Course) => {
    try {
      await api.updateCourse(course.id, { isPublished: !course.isPublished });
      loadCourses();
    } catch (err) {
      setError('Failed to update course');
    }
  };

  const handleAIGenerate = async () => {
    if (!aiPrompt.trim()) return;
    setAiGenerating(true);
    setAiResult(null);
    setError('');
    try {
      const result = await api.generateCourse(aiPrompt, {
        category: aiCategory,
        difficulty: aiDifficulty,
        moduleCount: aiModuleCount,
      });
      setAiResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate course');
    } finally {
      setAiGenerating(false);
    }
  };

  const useAIResult = async () => {
    if (!aiResult?.course) return;
    try {
      await api.createCourse({
        title: aiResult.course.title || 'Untitled Course',
        description: aiResult.course.description,
        category: aiResult.course.category,
        difficulty: aiResult.course.difficulty,
        duration: aiResult.course.duration,
        modules: aiResult.course.modules,
        tags: aiResult.course.tags,
        isPublished: false,
      });
      setShowAI(false);
      setAiResult(null);
      setAiPrompt('');
      loadCourses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save course');
    }
  };

  // Open the course details panel and seed grader editors from existing validation
  const openCourseDetails = (course: Course) => {
    const edits: Record<string, { script: string; points: string }> = {};
    for (const module of course.modules || []) {
      for (const ex of module.exercises || []) {
        edits[ex.id] = {
          script: ex.validation?.script || '',
          points: String(ex.validation?.points ?? 1),
        };
      }
    }
    setGraderEdits(edits);
    setSelectedCourse(course);
  };

  // Save a single exercise's grader script back to the course
  const handleSaveGrader = async (course: Course, exerciseId: string) => {
    const edit = graderEdits[exerciseId];
    if (!edit) return;
    setSavingGrader(exerciseId);
    setError('');
    try {
      const script = edit.script.trim();
      const points = parseInt(edit.points) || 1;
      // Clone modules and update the matching exercise's validation
      const modules = (course.modules || []).map(module => ({
        ...module,
        exercises: (module.exercises || []).map(ex => {
          if (ex.id !== exerciseId) return ex;
          return {
            ...ex,
            validation: script
              ? { type: 'script' as const, script, points }
              : undefined,
          };
        }),
      }));
      await api.updateCourse(course.id, { modules });
      await loadCourses();
      // Keep the details panel open with refreshed data
      const refreshed = (await api.getCourse(course.id)).course as Course;
      openCourseDetails(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save grader');
    } finally {
      setSavingGrader(null);
    }
  };

  const resetForm = () => {
    setFormData({
      title: '',
      description: '',
      category: 'Programming',
      difficulty: 'beginner',
      duration: '',
      tags: '',
      isPublished: false,
    });
  };

  const getDifficultyColor = (diff: string) => {
    if (diff === 'beginner') return 'bg-green-100 text-green-700';
    if (diff === 'intermediate') return 'bg-yellow-100 text-yellow-700';
    return 'bg-red-100 text-red-700';
  };

  const getToolsForCourse = (course: Course): string[] => {
    const tools: string[] = [];
    const category = course.category.toLowerCase();
    const tags = course.tags?.map(t => t.toLowerCase()) || [];
    const title = course.title.toLowerCase();
    
    if (category.includes('programming') || tags.includes('python') || title.includes('python')) {
      tools.push('python');
    }
    if (tags.includes('java') || title.includes('java')) {
      tools.push('java');
    }
    if (tags.includes('javascript') || tags.includes('nodejs') || title.includes('node')) {
      tools.push('nodejs');
    }
    if (tags.includes('docker') || title.includes('docker')) {
      tools.push('docker');
    }
    if (category.includes('cloud') || tags.includes('aws')) {
      tools.push('aws-cli');
    }
    
    return tools.length > 0 ? tools : ['python'];
  };

  const handleCourseClick = async (course: Course) => {
    if (!sandboxId || !onOpenLab) {
      setError('You need an approved sandbox to start a lab');
      return;
    }
    
    setOpeningLabFor(course.id);
    setError('');
    
    try {
      const tools = getToolsForCourse(course);
      onOpenLab(course.id, course.title, tools);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open lab');
    } finally {
      setOpeningLabFor(null);
    }
  };

  if (loading) return <div className="text-center py-4">Loading...</div>;


  return (
    <div className="bg-white rounded-lg shadow p-6">
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-lg font-semibold">{isAdmin ? '📚 Course Management' : '📚 Available Courses'}</h3>
        {isAdmin && (
          <div className="flex gap-2">
            <button
              onClick={() => { setShowAI(!showAI); setShowCreate(false); setSelectedCourse(null); }}
              className="px-4 py-2 bg-purple-600 text-white rounded hover:bg-purple-700 text-sm flex items-center gap-1"
            >
              🤖 {showAI ? 'Close AI' : 'AI Generate'}
            </button>
            <button
              onClick={() => { setShowCreate(!showCreate); setShowAI(false); setSelectedCourse(null); }}
              className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 text-sm"
            >
              {showCreate ? 'Cancel' : '+ Create Course'}
            </button>
          </div>
        )}
      </div>

      {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{error}</div>}

      {/* AI Generation Panel - Admin only */}
      {isAdmin && showAI && (
        <div className="mb-6 p-4 bg-purple-50 rounded-lg border border-purple-200">
          <h4 className="font-medium text-purple-800 mb-3">🤖 AI-Powered Course Generator</h4>
          <p className="text-sm text-purple-600 mb-3">
            Describe the course you want to create, and AI will generate a complete course with modules and exercises.
          </p>
          
          {/* Example prompts */}
          <div className="mb-3">
            <label className="text-xs text-purple-600 font-medium">Quick Examples:</label>
            <div className="flex flex-wrap gap-1 mt-1">
              {EXAMPLE_PROMPTS.map((ex, i) => (
                <button
                  key={i}
                  onClick={() => { setAiPrompt(ex.prompt); setAiCategory(ex.category); }}
                  className="text-xs px-2 py-1 bg-white border border-purple-200 rounded hover:bg-purple-100 text-purple-700"
                >
                  {ex.category}: {ex.prompt.substring(0, 25)}...
                </button>
              ))}
            </div>
          </div>

          <textarea
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="e.g., Python fundamentals course covering variables, loops, functions, and OOP with practical exercises"
            className="w-full px-3 py-2 border border-purple-300 rounded text-sm h-24"
          />
          
          <div className="grid grid-cols-3 gap-3 mt-3">
            <div>
              <label className="text-xs text-purple-600">Category</label>
              <select
                value={aiCategory}
                onChange={(e) => setAiCategory(e.target.value)}
                className="w-full px-2 py-1 border rounded text-sm"
              >
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-purple-600">Difficulty</label>
              <select
                value={aiDifficulty}
                onChange={(e) => setAiDifficulty(e.target.value as typeof aiDifficulty)}
                className="w-full px-2 py-1 border rounded text-sm"
              >
                {DIFFICULTIES.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-purple-600">Modules</label>
              <input
                type="number"
                min={2}
                max={10}
                value={aiModuleCount}
                onChange={(e) => setAiModuleCount(parseInt(e.target.value) || 5)}
                className="w-full px-2 py-1 border rounded text-sm"
              />
            </div>
          </div>

          <button
            onClick={handleAIGenerate}
            disabled={aiGenerating || !aiPrompt.trim()}
            className="mt-3 px-4 py-2 bg-purple-600 text-white rounded hover:bg-purple-700 disabled:opacity-50 flex items-center gap-2"
          >
            {aiGenerating ? (
              <><span className="animate-spin">⏳</span> Generating Course...</>
            ) : (
              <>🚀 Generate Course</>
            )}
          </button>

          {/* AI Result */}
          {aiResult && (
            <div className="mt-4 space-y-3">
              <div className="p-3 bg-white rounded border">
                <h5 className="font-medium text-gray-800">{aiResult.course.title}</h5>
                <p className="text-sm text-gray-600 mt-1">{aiResult.course.description}</p>
                <div className="flex gap-2 mt-2">
                  <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded">{aiResult.course.category}</span>
                  <span className={`text-xs px-2 py-0.5 rounded ${getDifficultyColor(aiResult.course.difficulty || 'beginner')}`}>
                    {aiResult.course.difficulty}
                  </span>
                  <span className="text-xs bg-gray-100 text-gray-700 px-2 py-0.5 rounded">⏱ {aiResult.course.duration}</span>
                </div>
              </div>

              <div className="p-3 bg-white rounded border">
                <h5 className="font-medium text-gray-800 mb-2">📖 Modules ({aiResult.course.modules?.length || 0})</h5>
                <div className="space-y-2 max-h-60 overflow-auto">
                  {aiResult.course.modules?.map((module, i) => (
                    <div key={i} className="p-2 bg-gray-50 rounded text-sm">
                      <div className="font-medium">{i + 1}. {module.title}</div>
                      <div className="text-gray-600 text-xs">{module.description}</div>
                      {module.exercises && module.exercises.length > 0 && (
                        <div className="text-xs text-purple-600 mt-1">
                          📝 {module.exercises.length} exercise(s)
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <button
                onClick={useAIResult}
                className="w-full px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700"
              >
                ✓ Save This Course
              </button>
            </div>
          )}
        </div>
      )}


      {/* Manual Create/Edit Form - Admin only */}
      {isAdmin && (showCreate || editingCourse) && (
        <div className="mb-6 p-4 bg-gray-50 rounded-lg space-y-3">
          <div className="flex justify-between items-center">
            <h4 className="font-medium">{editingCourse ? 'Edit Course' : 'Create New Course'}</h4>
            {editingCourse && (
              <button
                onClick={() => { setEditingCourse(null); resetForm(); }}
                className="text-gray-500 hover:text-gray-700"
              >
                ✕ Cancel
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Course Title"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              className="px-3 py-2 border rounded"
            />
            <select
              value={formData.category}
              onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              className="px-3 py-2 border rounded"
            >
              {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <textarea
            placeholder="Course Description"
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            className="w-full px-3 py-2 border rounded h-20"
          />
          <div className="grid grid-cols-3 gap-3">
            <select
              value={formData.difficulty}
              onChange={(e) => setFormData({ ...formData, difficulty: e.target.value as typeof formData.difficulty })}
              className="px-3 py-2 border rounded"
            >
              {DIFFICULTIES.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
            <input
              type="text"
              placeholder="Duration (e.g., 4 hours)"
              value={formData.duration}
              onChange={(e) => setFormData({ ...formData, duration: e.target.value })}
              className="px-3 py-2 border rounded"
            />
            <input
              type="text"
              placeholder="Tags (comma separated)"
              value={formData.tags}
              onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
              className="px-3 py-2 border rounded"
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={formData.isPublished}
              onChange={(e) => setFormData({ ...formData, isPublished: e.target.checked })}
            />
            {editingCourse ? 'Published' : 'Publish immediately'}
          </label>
          <button
            onClick={editingCourse ? handleUpdate : handleCreate}
            disabled={!formData.title}
            className="w-full px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
          >
            {editingCourse ? 'Save Changes' : 'Create Course'}
          </button>
        </div>
      )}

      {/* Course Details View */}
      {selectedCourse && (
        <div className="mb-6 p-4 bg-blue-50 rounded-lg border border-blue-200">
          <div className="flex justify-between items-start mb-3">
            <div>
              <h4 className="font-medium text-blue-800">{selectedCourse.title}</h4>
              <p className="text-sm text-blue-600">{selectedCourse.description}</p>
            </div>
            <button
              onClick={() => setSelectedCourse(null)}
              className="text-blue-600 hover:text-blue-800"
            >
              ✕ Close
            </button>
          </div>
          
          <div className="space-y-2">
            <h5 className="font-medium text-sm text-blue-800">Modules ({selectedCourse.modules?.length || 0})</h5>
            <p className="text-xs text-gray-500">
              Add a <strong>validation script</strong> to an exercise to let students verify completion.
              The script runs on the student's lab instance; <strong>exit code 0 means passed</strong>.
            </p>
            {selectedCourse.modules?.map((module, i) => (
              <div key={module.id} className="p-3 bg-white rounded border">
                <div className="font-medium text-sm">{i + 1}. {module.title}</div>
                <div className="text-xs text-gray-600 mt-1">{module.description}</div>
                <div className="mt-2 text-xs text-gray-500 whitespace-pre-wrap max-h-40 overflow-auto bg-gray-50 p-2 rounded">
                  {module.content?.substring(0, 500)}...
                </div>

                {/* Exercise graders */}
                {(module.exercises || []).length > 0 && (
                  <div className="mt-3 space-y-3">
                    {(module.exercises || []).map(ex => {
                      const edit = graderEdits[ex.id] || { script: '', points: '1' };
                      return (
                        <div key={ex.id} className="p-2 bg-gray-50 rounded border">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-gray-700">📝 {ex.title}</span>
                            {ex.validation?.script ? (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-100 text-green-700">grader set</span>
                            ) : (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-200 text-gray-500">no grader</span>
                            )}
                          </div>
                          <label className="block text-[11px] text-gray-500 mt-2">Validation script (bash, exit 0 = pass)</label>
                          <textarea
                            value={edit.script}
                            onChange={(e) => setGraderEdits(prev => ({ ...prev, [ex.id]: { ...edit, script: e.target.value } }))}
                            placeholder={'# e.g. check the student created the expected file\ntest -f /home/ec2-user/solution.py && python3 /home/ec2-user/solution.py | grep -q "Hello"'}
                            className="w-full px-2 py-1 border rounded text-xs font-mono h-24 mt-1"
                          />
                          <div className="flex items-center gap-2 mt-2">
                            <label className="text-[11px] text-gray-500">Points</label>
                            <input
                              type="number"
                              min={1}
                              value={edit.points}
                              onChange={(e) => setGraderEdits(prev => ({ ...prev, [ex.id]: { ...edit, points: e.target.value } }))}
                              className="w-16 px-2 py-1 border rounded text-xs"
                            />
                            <button
                              onClick={() => handleSaveGrader(selectedCourse, ex.id)}
                              disabled={savingGrader === ex.id}
                              className="px-3 py-1 bg-blue-600 text-white rounded text-xs hover:bg-blue-700 disabled:opacity-50"
                            >
                              {savingGrader === ex.id ? 'Saving…' : 'Save grader'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Course List */}
      <div className="space-y-3">
        <h4 className="text-sm font-medium text-gray-500">
          {isAdmin ? `All Courses (${courses.length})` : assignments.length > 0 ? `Your Assigned Courses (${assignments.length})` : `${getDisplayCourses().length} courses available`}
        </h4>
        {/* Show message if user has no sandbox */}
        {!isAdmin && !sandboxId && (
          <div className="mb-4 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
            <p className="text-yellow-800 text-sm">
              ⚠️ You need an approved sandbox to start lab environments. 
              <span className="font-medium"> Request a sandbox first from the "My Sandboxes" tab.</span>
            </p>
          </div>
        )}
        {getDisplayCourses().length === 0 ? (
          <p className="text-sm text-gray-400 italic">
            {isAdmin ? 'No courses yet. Create one or use AI to generate!' : 'No courses available yet.'}
          </p>
        ) : (
          <div className="grid gap-3">
            {getDisplayCourses().map(course => {
              const assignment = getAssignmentForCourse(course.id);
              return (
              <div 
                key={course.id} 
                className={`border rounded-lg p-4 transition-shadow ${
                  !isAdmin 
                    ? sandboxId 
                      ? 'hover:shadow-lg hover:border-green-300 cursor-pointer' 
                      : 'opacity-75'
                    : 'hover:shadow-md'
                }`}
                onClick={() => !isAdmin && handleCourseClick(course)}
              >
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <h5 className="font-medium">{course.title}</h5>
                      {isAdmin && (course.isPublished ? (
                        <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded">Published</span>
                      ) : (
                        <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded">Draft</span>
                      ))}
                      {!isAdmin && assignment && (
                        <span className={`text-xs px-2 py-0.5 rounded ${
                          assignment.status === 'completed' ? 'bg-green-100 text-green-700' :
                          assignment.status === 'in_progress' ? 'bg-blue-100 text-blue-700' :
                          'bg-yellow-100 text-yellow-700'
                        }`}>
                          {assignment.status === 'completed' ? '✓ Completed' :
                           assignment.status === 'in_progress' ? '📖 In Progress' :
                           '📋 Assigned'}
                        </span>
                      )}
                      {openingLabFor === course.id && (
                        <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded animate-pulse">
                          ⏳ Opening Lab...
                        </span>
                      )}
                    </div>
                    {/* Progress bar for assigned courses */}
                    {!isAdmin && assignment && (
                      <div className="flex items-center gap-2 mt-1">
                        <div className="w-32 bg-gray-200 rounded-full h-1.5">
                          <div 
                            className="bg-blue-600 h-1.5 rounded-full" 
                            style={{ width: `${assignment.progress.percentComplete}%` }}
                          />
                        </div>
                        <span className="text-xs text-gray-500">{assignment.progress.percentComplete}%</span>
                        {assignment.dueDate && (
                          <span className="text-xs text-gray-400">Due: {new Date(assignment.dueDate).toLocaleDateString()}</span>
                        )}
                      </div>
                    )}
                    <p className="text-sm text-gray-600 mt-1">{course.description}</p>
                    <div className="flex flex-wrap gap-2 mt-2">
                      <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded">{course.category}</span>
                      <span className={`text-xs px-2 py-0.5 rounded ${getDifficultyColor(course.difficulty)}`}>
                        {course.difficulty}
                      </span>
                      <span className="text-xs bg-gray-100 text-gray-700 px-2 py-0.5 rounded">
                        📖 {course.modules?.length || 0} modules
                      </span>
                      <span className="text-xs bg-gray-100 text-gray-700 px-2 py-0.5 rounded">
                        ⏱ {course.duration}
                      </span>
                    </div>
                    {course.tags?.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {course.tags.map(tag => (
                          <span key={tag} className="text-xs bg-purple-50 text-purple-600 px-2 py-0.5 rounded">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2 ml-4">
                    {!isAdmin && (
                      <span className={`text-sm flex items-center gap-1 ${sandboxId ? 'text-green-600' : 'text-gray-400'}`}>
                        🧪 {sandboxId ? 'Click to start lab →' : 'Sandbox required'}
                      </span>
                    )}
                    {isAdmin && (
                      <div className="flex flex-col gap-1">
                        <div className="flex gap-2">
                          <button
                            onClick={(e) => { e.stopPropagation(); openCourseDetails(course); }}
                            className="text-blue-600 text-sm hover:underline"
                          >
                            View
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); handleEdit(course); }}
                            className="text-green-600 text-sm hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); handleDelete(course.id); }}
                            className="text-red-600 text-sm hover:underline"
                          >
                            Delete
                          </button>
                        </div>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleTogglePublish(course); }}
                          className={`text-xs px-2 py-1 rounded ${
                            course.isPublished 
                              ? 'bg-yellow-100 text-yellow-700 hover:bg-yellow-200' 
                              : 'bg-green-100 text-green-700 hover:bg-green-200'
                          }`}
                        >
                          {course.isPublished ? '📤 Unpublish' : '📥 Publish'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
