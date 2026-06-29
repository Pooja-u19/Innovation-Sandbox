import { useState, useEffect } from 'react';
import { api } from '../api';

interface Lab {
  id: string;
  sandboxId: string;
  courseId: string;
  courseName: string;
  moduleId?: string;
  instanceId?: string;
  instanceState: string;
  publicIp?: string;
  ssmSessionUrl?: string;
  createdAt: string;
  expiresAt: string;
}

interface CourseModule {
  id: string;
  title: string;
  description: string;
  content: string;
  order: number;
  exercises?: Array<{
    id: string;
    title: string;
    type: string;
    content: string;
    solution?: string;
    validation?: {
      type: 'script';
      script: string;
      points?: number;
      timeoutSeconds?: number;
    };
  }>;
}

interface ProgressSummary {
  courseId: string;
  gradableExercises: number;
  passedExercises: number;
  percentComplete: number;
}

interface VerifyState {
  status: 'idle' | 'running' | 'passed' | 'failed';
  output?: string;
  error?: string;
}

interface CourseToOpen {
  courseId: string;
  courseName: string;
  tools: string[];
}

interface LabEnvironmentProps {
  sandboxId: string;
  userId: string;
  userEmail: string;
  courseToOpen?: CourseToOpen | null;
  onCourseOpened?: () => void;
}

export function LabEnvironment({ sandboxId, userId, userEmail, courseToOpen, onCourseOpened }: LabEnvironmentProps) {
  const [labs, setLabs] = useState<Lab[]>([]);
  const [selectedLab, setSelectedLab] = useState<Lab | null>(null);
  const [courseContent, setCourseContent] = useState<CourseModule[] | null>(null);
  const [currentModuleIndex, setCurrentModuleIndex] = useState(0);
  const [progressSummary, setProgressSummary] = useState<ProgressSummary | null>(null);
  // exerciseId -> verify state (per-exercise grading result)
  const [verifyMap, setVerifyMap] = useState<Record<string, VerifyState>>({});
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [showLabView, setShowLabView] = useState(false);
  const [error, setError] = useState('');
  const [userIp, setUserIp] = useState('');
  const [ipWhitelisted, setIpWhitelisted] = useState(false);
  const [whitelistingIp, setWhitelistingIp] = useState(false);
  const [detectedIp, setDetectedIp] = useState('');

  useEffect(() => {
    loadLabs();
    detectUserIp();
  }, [sandboxId]);

  // Auto-poll for status updates when lab is in transitional state
  useEffect(() => {
    if (!selectedLab) return;
    
    const transitionalStates = ['pending', 'provisioning', 'stopping', 'starting'];
    if (!transitionalStates.includes(selectedLab.instanceState)) return;

    const pollInterval = setInterval(async () => {
      try {
        const labData = await api.getLab(selectedLab.id);
        setSelectedLab(labData.lab);
        
        // Also refresh the labs list to keep it in sync
        if (!transitionalStates.includes(labData.lab.instanceState)) {
          await loadLabs();
        }
      } catch (err) {
        console.error('Failed to poll lab status:', err);
      }
    }, 5000); // Poll every 5 seconds

    return () => clearInterval(pollInterval);
  }, [selectedLab?.id, selectedLab?.instanceState]);

  const detectUserIp = async () => {
    try {
      const response = await fetch('https://api.ipify.org?format=json');
      const data = await response.json();
      setDetectedIp(data.ip);
      setUserIp(data.ip);
    } catch {
      // Fallback - user can enter manually
    }
  };

  const whitelistIp = async (labId: string, ip: string) => {
    if (!ip || !ip.match(/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/)) {
      setError('Please enter a valid IP address');
      return;
    }
    
    setWhitelistingIp(true);
    setError('');
    
    try {
      await api.whitelistLabIp(labId, ip);
      setIpWhitelisted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to whitelist IP');
    } finally {
      setWhitelistingIp(false);
    }
  };

  // Auto-create lab when courseToOpen is provided
  useEffect(() => {
    if (courseToOpen && !loading && !creating) {
      handleCourseToOpen(courseToOpen);
    }
  }, [courseToOpen, loading]);

  const handleCourseToOpen = async (course: CourseToOpen) => {
    // Check if lab already exists for this course
    const existingLab = labs.find(lab => lab.courseId === course.courseId);
    
    if (existingLab) {
      // Open existing lab
      openLab(existingLab);
      onCourseOpened?.();
    } else {
      // Create new lab
      setCreating(true);
      setError('');
      try {
        await api.createLab({
          sandboxId,
          courseId: course.courseId,
          courseName: course.courseName,
          userId,
          userEmail,
          tools: course.tools,
          instanceType: 't3.micro',
        });
        await loadLabs();
        // Find and open the newly created lab
        const newLabs = await api.listLabs(sandboxId);
        const newLab = newLabs.labs?.find((l: Lab) => l.courseId === course.courseId);
        if (newLab) {
          openLab(newLab);
        }
        onCourseOpened?.();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create lab');
      } finally {
        setCreating(false);
      }
    }
  };

  const loadLabs = async () => {
    try {
      const data = await api.listLabs(sandboxId);
      setLabs(data.labs || []);
    } catch (err) {
      setError('Failed to load labs');
    } finally {
      setLoading(false);
    }
  };

  const createLab = async (courseId: string, courseName: string, tools: string[]) => {
    setCreating(true);
    setError('');
    try {
      const result = await api.createLab({
        sandboxId,
        courseId,
        courseName,
        userId,
        userEmail,
        tools,
        instanceType: 't3.micro',
      });
      await loadLabs();
      return result.lab;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create lab');
      return null;
    } finally {
      setCreating(false);
    }
  };

  // Export createLab for use by parent components
  (window as any).__createLab = createLab;

  const openLab = async (lab: Lab) => {
    setSelectedLab(lab);
    setShowLabView(true);
    setVerifyMap({});
    setProgressSummary(null);

    // Load course content
    try {
      const courseData = await api.getCourse(lab.courseId);
      setCourseContent(courseData.course.modules);
    } catch {
      setCourseContent(null);
    }

    // Load existing completion progress for this lab
    loadProgress(lab.id);

    // Refresh lab status
    try {
      const labData = await api.getLab(lab.id);
      setSelectedLab(labData.lab);
    } catch {
      // Keep existing lab data
    }
  };

  const loadProgress = async (labId: string) => {
    try {
      const data = await api.getLabProgress(labId);
      setProgressSummary(data.summary);
      // Seed verify map from saved records so badges show on reopen
      const map: Record<string, VerifyState> = {};
      for (const rec of data.progress || []) {
        map[rec.exerciseId] = {
          status: rec.status === 'passed' ? 'passed' : 'failed',
          output: rec.output,
        };
      }
      setVerifyMap(map);
    } catch {
      // No progress yet - that's fine
    }
  };

  const handleVerify = async (exerciseId: string) => {
    if (!selectedLab) return;
    if (selectedLab.instanceState !== 'running') {
      setVerifyMap(prev => ({
        ...prev,
        [exerciseId]: { status: 'failed', error: 'Start the lab (instance must be running) before verifying.' },
      }));
      return;
    }

    setVerifyMap(prev => ({ ...prev, [exerciseId]: { status: 'running' } }));
    try {
      const result = await api.verifyExercise(selectedLab.id, exerciseId);
      setVerifyMap(prev => ({
        ...prev,
        [exerciseId]: {
          status: result.passed ? 'passed' : 'failed',
          output: result.output,
          error: result.error,
        },
      }));
      setProgressSummary(result.summary);
    } catch (err) {
      setVerifyMap(prev => ({
        ...prev,
        [exerciseId]: { status: 'failed', error: err instanceof Error ? err.message : 'Verification failed' },
      }));
    }
  };

  const startLab = async (labId: string) => {
    try {
      await api.startLab(labId);
      await loadLabs();
      if (selectedLab?.id === labId) {
        const labData = await api.getLab(labId);
        setSelectedLab(labData.lab);
      }
    } catch (err) {
      setError('Failed to start lab');
    }
  };

  const stopLab = async (labId: string) => {
    try {
      await api.stopLab(labId);
      await loadLabs();
      if (selectedLab?.id === labId) {
        const labData = await api.getLab(labId);
        setSelectedLab(labData.lab);
      }
    } catch (err) {
      setError('Failed to stop lab');
    }
  };

  const deleteLab = async (labId: string) => {
    if (!confirm('Terminate this lab? All data will be lost.')) return;
    try {
      await api.deleteLab(labId);
      if (selectedLab?.id === labId) {
        setSelectedLab(null);
        setShowLabView(false);
      }
      await loadLabs();
    } catch (err) {
      setError('Failed to delete lab');
    }
  };

  const getStateColor = (state: string) => {
    switch (state) {
      case 'running': return 'bg-green-100 text-green-700';
      case 'pending': case 'provisioning': return 'bg-yellow-100 text-yellow-700';
      case 'stopped': return 'bg-gray-100 text-gray-700';
      case 'failed': case 'terminated': return 'bg-red-100 text-red-700';
      default: return 'bg-gray-100 text-gray-600';
    }
  };

  if (loading) return <div className="text-center py-4">Loading labs...</div>;

  if (creating) {
    return (
      <div className="bg-white rounded-lg shadow p-6 text-center">
        <div className="animate-spin text-4xl mb-4">⏳</div>
        <h3 className="text-lg font-medium">Creating Lab Environment...</h3>
        <p className="text-gray-500 mt-2">Setting up your lab. This may take a moment.</p>
      </div>
    );
  }


  // Split-screen lab view
  if (showLabView && selectedLab) {
    return (
      <div className="fixed inset-0 bg-gray-900 z-50 flex flex-col">
        {/* Header */}
        <div className="bg-gray-800 text-white px-4 py-2 flex justify-between items-center">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setShowLabView(false)}
              className="text-gray-400 hover:text-white"
            >
              ← Back
            </button>
            <h2 className="font-medium">{selectedLab.courseName}</h2>
            <span className={`px-2 py-0.5 rounded text-xs ${getStateColor(selectedLab.instanceState)}`}>
              {selectedLab.instanceState}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {selectedLab.instanceState === 'stopped' && (
              <button
                onClick={() => startLab(selectedLab.id)}
                className="px-3 py-1 bg-green-600 text-white rounded text-sm hover:bg-green-700"
              >
                ▶ Start
              </button>
            )}
            {selectedLab.instanceState === 'running' && (
              <button
                onClick={() => stopLab(selectedLab.id)}
                className="px-3 py-1 bg-yellow-600 text-white rounded text-sm hover:bg-yellow-700"
              >
                ⏸ Stop
              </button>
            )}
            <button
              onClick={() => deleteLab(selectedLab.id)}
              className="px-3 py-1 bg-red-600 text-white rounded text-sm hover:bg-red-700"
            >
              🗑 Terminate
            </button>
          </div>
        </div>

        {/* Split screen content */}
        <div className="flex-1 flex">
          {/* Left side - Course content */}
          <div className="w-1/2 bg-white overflow-auto border-r">
            {courseContent && courseContent.length > 0 ? (
              <div className="p-4">
                {/* Completion progress */}
                {progressSummary && progressSummary.gradableExercises > 0 && (
                  <div className="mb-4 p-3 bg-gray-50 border rounded-lg">
                    <div className="flex justify-between text-sm mb-1">
                      <span className="font-medium text-gray-700">Lab completion</span>
                      <span className="text-gray-600">
                        {progressSummary.passedExercises}/{progressSummary.gradableExercises} exercises
                        ({progressSummary.percentComplete}%)
                      </span>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-2">
                      <div
                        className={`h-2 rounded-full ${progressSummary.percentComplete === 100 ? 'bg-green-500' : 'bg-blue-500'}`}
                        style={{ width: `${progressSummary.percentComplete}%` }}
                      />
                    </div>
                    {progressSummary.percentComplete === 100 && (
                      <p className="text-green-600 text-xs mt-1 font-medium">🎉 All checks passed — lab complete!</p>
                    )}
                  </div>
                )}

                {/* Module navigation */}
                <div className="flex gap-2 mb-4 overflow-x-auto pb-2">
                  {courseContent.map((module, idx) => (
                    <button
                      key={module.id}
                      onClick={() => setCurrentModuleIndex(idx)}
                      className={`px-3 py-1 rounded text-sm whitespace-nowrap ${
                        idx === currentModuleIndex
                          ? 'bg-blue-600 text-white'
                          : 'bg-gray-100 hover:bg-gray-200'
                      }`}
                    >
                      {idx + 1}. {module.title}
                    </button>
                  ))}
                </div>

                {/* Current module content */}
                <div className="prose max-w-none">
                  <h2>{courseContent[currentModuleIndex].title}</h2>
                  <p className="text-gray-600">{courseContent[currentModuleIndex].description}</p>
                  
                  <div className="mt-4 whitespace-pre-wrap font-mono text-sm bg-gray-50 p-4 rounded">
                    {courseContent[currentModuleIndex].content}
                  </div>

                  {/* Exercises */}
                  {courseContent[currentModuleIndex].exercises?.map((ex) => {
                    const verify = verifyMap[ex.id];
                    const hasGrader = !!ex.validation && ex.validation.type === 'script' && !!ex.validation.script;
                    return (
                    <div key={ex.id} className="mt-6 p-4 bg-blue-50 rounded-lg">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-medium text-blue-800">📝 Exercise: {ex.title}</h4>
                        {verify?.status === 'passed' && (
                          <span className="text-xs px-2 py-0.5 rounded bg-green-100 text-green-700 font-medium whitespace-nowrap">✓ Passed</span>
                        )}
                        {verify?.status === 'failed' && (
                          <span className="text-xs px-2 py-0.5 rounded bg-red-100 text-red-700 font-medium whitespace-nowrap">✗ Not passed</span>
                        )}
                      </div>
                      <p className="text-sm text-blue-700 mt-2">{ex.content}</p>
                      {ex.solution && (
                        <details className="mt-2">
                          <summary className="text-sm text-blue-600 cursor-pointer">Show Solution</summary>
                          <pre className="mt-2 p-2 bg-white rounded text-xs overflow-auto">
                            {ex.solution}
                          </pre>
                        </details>
                      )}

                      {/* Completion validation */}
                      {hasGrader && (
                        <div className="mt-3 pt-3 border-t border-blue-200">
                          <button
                            onClick={() => handleVerify(ex.id)}
                            disabled={verify?.status === 'running'}
                            className="px-3 py-1.5 bg-green-600 text-white rounded text-sm hover:bg-green-700 disabled:opacity-50 flex items-center gap-1"
                          >
                            {verify?.status === 'running'
                              ? <><span className="animate-spin">⏳</span> Verifying…</>
                              : <>✓ Verify completion</>}
                          </button>
                          {verify?.error && (
                            <p className="text-red-600 text-xs mt-2">{verify.error}</p>
                          )}
                          {verify?.output && verify.status !== 'running' && (
                            <details className="mt-2" open={verify.status === 'failed'}>
                              <summary className="text-xs text-gray-600 cursor-pointer">Grader output</summary>
                              <pre className="mt-1 p-2 bg-gray-900 text-gray-100 rounded text-xs overflow-auto max-h-40 whitespace-pre-wrap">
                                {verify.output}
                              </pre>
                            </details>
                          )}
                        </div>
                      )}
                    </div>
                  );
                  })}
                </div>

                {/* Navigation buttons */}
                <div className="flex justify-between mt-6 pt-4 border-t">
                  <button
                    onClick={() => setCurrentModuleIndex(Math.max(0, currentModuleIndex - 1))}
                    disabled={currentModuleIndex === 0}
                    className="px-4 py-2 bg-gray-100 rounded disabled:opacity-50"
                  >
                    ← Previous
                  </button>
                  <button
                    onClick={() => setCurrentModuleIndex(Math.min(courseContent.length - 1, currentModuleIndex + 1))}
                    disabled={currentModuleIndex === courseContent.length - 1}
                    className="px-4 py-2 bg-blue-600 text-white rounded disabled:opacity-50"
                  >
                    Next →
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-4 text-gray-500">Loading course content...</div>
            )}
          </div>

          {/* Right side - Tabbed interface */}
          <div className="w-1/2 bg-gray-900 flex flex-col">
            {selectedLab.instanceState === 'running' ? (
              <LabRightPanel 
                lab={selectedLab}
                userIp={userIp}
                setUserIp={setUserIp}
                detectedIp={detectedIp}
                ipWhitelisted={ipWhitelisted}
                whitelistingIp={whitelistingIp}
                whitelistIp={whitelistIp}
              />
            ) : (
              <div className="flex-1 flex items-center justify-center text-white">
                <div className="text-center">
                  {selectedLab.instanceState === 'pending' || selectedLab.instanceState === 'provisioning' || selectedLab.instanceState === 'starting' ? (
                    <>
                      <div className="animate-spin text-4xl mb-4">⏳</div>
                      <p>Starting lab environment...</p>
                      <p className="text-gray-400 text-sm mt-2">This may take 1-2 minutes</p>
                      <p className="text-gray-500 text-xs mt-4 animate-pulse">Auto-refreshing status...</p>
                    </>
                  ) : selectedLab.instanceState === 'stopping' ? (
                    <>
                      <div className="animate-pulse text-4xl mb-4">⏸️</div>
                      <p>Lab is stopping...</p>
                      <p className="text-gray-400 text-sm mt-2">Please wait</p>
                      <p className="text-gray-500 text-xs mt-4 animate-pulse">Auto-refreshing status...</p>
                    </>
                  ) : selectedLab.instanceState === 'stopped' ? (
                    <>
                      <div className="text-4xl mb-4">⏹️</div>
                      <p className="mb-4">Lab is stopped</p>
                      <button
                        onClick={() => startLab(selectedLab.id)}
                        className="px-4 py-2 bg-green-600 rounded hover:bg-green-700"
                      >
                        ▶ Start Lab
                      </button>
                      <p className="text-gray-400 text-sm mt-4">Click to restart your lab instance</p>
                    </>
                  ) : (
                    <>
                      <p className="text-red-400 mb-4">Lab unavailable: {selectedLab.instanceState}</p>
                      <button
                        onClick={async () => {
                          const labData = await api.getLab(selectedLab.id);
                          setSelectedLab(labData.lab);
                        }}
                        className="px-4 py-2 bg-gray-600 rounded hover:bg-gray-700 text-sm"
                      >
                        🔄 Refresh Status
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Lab list view
  return (
    <div className="bg-white rounded-lg shadow p-6">
      <h3 className="text-lg font-semibold mb-4">🧪 Lab Environments</h3>
      
      {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{error}</div>}

      {labs.length === 0 ? (
        <p className="text-gray-500 text-sm">No labs created yet. Start a course to create a lab environment.</p>
      ) : (
        <div className="space-y-3">
          {labs.map((lab) => (
            <div key={lab.id} className="border rounded-lg p-4 hover:shadow-md transition-shadow">
              <div className="flex justify-between items-start">
                <div>
                  <h4 className="font-medium">{lab.courseName}</h4>
                  <div className="flex gap-2 mt-1">
                    <span className={`px-2 py-0.5 rounded text-xs ${getStateColor(lab.instanceState)}`}>
                      {lab.instanceState}
                    </span>
                    {lab.publicIp && (
                      <span className="text-xs text-gray-500">IP: {lab.publicIp}</span>
                    )}
                  </div>
                  <p className="text-xs text-gray-400 mt-1">
                    Created: {new Date(lab.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => openLab(lab)}
                    className="px-3 py-1 bg-blue-600 text-white rounded text-sm hover:bg-blue-700"
                  >
                    Open Lab
                  </button>
                  <button
                    onClick={() => deleteLab(lab.id)}
                    className="px-3 py-1 bg-red-100 text-red-700 rounded text-sm hover:bg-red-200"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Tabbed right panel component for lab view
interface LabRightPanelProps {
  lab: Lab;
  userIp: string;
  setUserIp: (ip: string) => void;
  detectedIp: string;
  ipWhitelisted: boolean;
  whitelistingIp: boolean;
  whitelistIp: (labId: string, ip: string) => void;
}

function LabRightPanel({ lab, userIp, setUserIp, detectedIp, ipWhitelisted, whitelistingIp, whitelistIp }: LabRightPanelProps) {
  const [activeTab, setActiveTab] = useState<'terminal' | 'connect' | 'budget'>('terminal');
  const region = 'ap-south-1';
  
  // EC2 Instance Connect URL
  const ec2ConnectUrl = lab.instanceId 
    ? `https://${region}.console.aws.amazon.com/ec2-instance-connect/ssh?connType=standard&instanceId=${lab.instanceId}&osUser=ec2-user&region=${region}`
    : null;

  return (
    <div className="flex-1 flex flex-col">
      {/* Tab Header */}
      <div className="bg-gray-800 px-4 py-2 flex items-center gap-4 border-b border-gray-700">
        <button
          onClick={() => setActiveTab('terminal')}
          className={`px-3 py-1 rounded text-sm ${activeTab === 'terminal' ? 'bg-gray-600 text-white' : 'text-gray-400 hover:text-white'}`}
        >
          🖥️ Terminal
        </button>
        <button
          onClick={() => setActiveTab('connect')}
          className={`px-3 py-1 rounded text-sm ${activeTab === 'connect' ? 'bg-gray-600 text-white' : 'text-gray-400 hover:text-white'}`}
        >
          🔗 EC2 Connect
        </button>
        <button
          onClick={() => setActiveTab('budget')}
          className={`px-3 py-1 rounded text-sm ${activeTab === 'budget' ? 'bg-gray-600 text-white' : 'text-gray-400 hover:text-white'}`}
        >
          💰 Budget
        </button>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-auto">
        {activeTab === 'terminal' && (
          <div className="p-4 text-white">
            <div className="mb-6">
              <h3 className="text-lg font-bold mb-2">🖥️ Terminal Access</h3>
              <p className="text-gray-400 text-sm">Connect to your lab instance</p>
            </div>

            {/* SSH Access */}
            <div className="mb-6 p-4 bg-gray-800 rounded-lg">
              <h4 className="text-white font-medium mb-3">🔐 SSH Access</h4>
              {!ipWhitelisted ? (
                <>
                  <p className="text-gray-400 text-sm mb-3">Whitelist your IP for SSH:</p>
                  <div className="flex gap-2 mb-2">
                    <input
                      type="text"
                      value={userIp}
                      onChange={(e) => setUserIp(e.target.value)}
                      placeholder="Your IP address"
                      className="flex-1 px-3 py-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                    />
                    <button
                      onClick={() => whitelistIp(lab.id, userIp)}
                      disabled={whitelistingIp || !userIp}
                      className="px-4 py-2 bg-green-600 text-white rounded text-sm hover:bg-green-700 disabled:opacity-50"
                    >
                      {whitelistingIp ? '...' : 'Allow'}
                    </button>
                  </div>
                  {detectedIp && userIp !== detectedIp && (
                    <button onClick={() => setUserIp(detectedIp)} className="text-blue-400 text-xs hover:underline">
                      Use detected IP: {detectedIp}
                    </button>
                  )}
                </>
              ) : (
                <div className="text-green-400">✓ SSH enabled for {userIp}</div>
              )}
              
              {lab.publicIp && (
                <div className="mt-4 p-3 bg-black rounded">
                  <code className="text-green-400 text-sm">ssh ec2-user@{lab.publicIp}</code>
                </div>
              )}
            </div>

            {/* SSM Session Manager */}
            {lab.ssmSessionUrl && (
              <div className="p-4 bg-gray-800 rounded-lg">
                <h4 className="text-white font-medium mb-3">🚀 Session Manager</h4>
                <p className="text-gray-400 text-sm mb-3">No SSH key or IP whitelist needed</p>
                <a
                  href={lab.ssmSessionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block px-4 py-2 bg-orange-600 text-white rounded hover:bg-orange-700"
                >
                  Open Session Manager →
                </a>
              </div>
            )}
          </div>
        )}

        {activeTab === 'connect' && (
          <div className="p-4 text-white">
            <div className="mb-6">
              <h3 className="text-lg font-bold mb-2">🔗 EC2 Instance Connect</h3>
              <p className="text-gray-400 text-sm">Browser-based SSH using AWS EC2 Instance Connect</p>
            </div>

            <div className="p-4 bg-gray-800 rounded-lg mb-4">
              <h4 className="text-white font-medium mb-3">Instance Details</h4>
              <div className="space-y-2 text-sm">
                <p><span className="text-gray-400">Instance ID:</span> <span className="text-cyan-400">{lab.instanceId}</span></p>
                <p><span className="text-gray-400">Public IP:</span> <span className="text-cyan-400">{lab.publicIp}</span></p>
                <p><span className="text-gray-400">Region:</span> <span className="text-cyan-400">{region}</span></p>
              </div>
            </div>

            {ec2ConnectUrl && (
              <div className="p-4 bg-blue-900/30 border border-blue-700 rounded-lg">
                <h4 className="text-blue-400 font-medium mb-3">🌐 Browser-Based SSH</h4>
                <p className="text-gray-300 text-sm mb-4">
                  EC2 Instance Connect provides secure, browser-based SSH access without managing SSH keys.
                </p>
                <a
                  href={ec2ConnectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium"
                >
                  🚀 Open EC2 Instance Connect
                </a>
                <p className="text-gray-500 text-xs mt-3">
                  Opens in a new tab. Requires AWS Console login.
                </p>
              </div>
            )}

            <div className="mt-6 p-4 bg-gray-800 rounded-lg">
              <h4 className="text-white font-medium mb-2">💡 Tips</h4>
              <ul className="text-gray-400 text-sm space-y-1">
                <li>• No SSH keys required</li>
                <li>• No security group changes needed</li>
                <li>• Session automatically authenticated via IAM</li>
                <li>• Works through firewalls and NAT</li>
              </ul>
            </div>
          </div>
        )}

        {activeTab === 'budget' && (
          <div className="p-4 text-white">
            <div className="mb-6">
              <h3 className="text-lg font-bold mb-2">💰 Lab Budget & Usage</h3>
              <p className="text-gray-400 text-sm">Monitor your lab resource consumption</p>
            </div>

            {/* Budget Overview */}
            <div className="p-4 bg-gray-800 rounded-lg mb-4">
              <h4 className="text-white font-medium mb-3">Budget Overview</h4>
              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-gray-400">Lab Budget Used</span>
                    <span className="text-green-400">$0.12 / $10.00</span>
                  </div>
                  <div className="w-full bg-gray-700 rounded-full h-2">
                    <div className="bg-green-500 h-2 rounded-full" style={{ width: '1.2%' }}></div>
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-gray-400">Sandbox Budget Used</span>
                    <span className="text-yellow-400">$45.00 / $100.00</span>
                  </div>
                  <div className="w-full bg-gray-700 rounded-full h-2">
                    <div className="bg-yellow-500 h-2 rounded-full" style={{ width: '45%' }}></div>
                  </div>
                </div>
              </div>
            </div>

            {/* Current Session */}
            <div className="p-4 bg-gray-800 rounded-lg mb-4">
              <h4 className="text-white font-medium mb-3">Current Session</h4>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-gray-400">Instance Type</p>
                  <p className="text-white font-medium">t3.micro</p>
                </div>
                <div>
                  <p className="text-gray-400">Hourly Cost</p>
                  <p className="text-white font-medium">$0.0104/hr</p>
                </div>
                <div>
                  <p className="text-gray-400">Running Time</p>
                  <p className="text-white font-medium">{Math.round((Date.now() - new Date(lab.createdAt).getTime()) / 60000)} min</p>
                </div>
                <div>
                  <p className="text-gray-400">Session Cost</p>
                  <p className="text-green-400 font-medium">~$0.02</p>
                </div>
              </div>
            </div>

            {/* Cost Breakdown */}
            <div className="p-4 bg-gray-800 rounded-lg">
              <h4 className="text-white font-medium mb-3">Cost Breakdown</h4>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-400">EC2 Instance (t3.micro)</span>
                  <span className="text-white">$0.0104/hr</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">EBS Storage (8GB)</span>
                  <span className="text-white">$0.10/GB/mo</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Data Transfer</span>
                  <span className="text-white">$0.00 (free tier)</span>
                </div>
                <div className="border-t border-gray-700 pt-2 mt-2 flex justify-between font-medium">
                  <span className="text-gray-300">Estimated Daily Cost</span>
                  <span className="text-green-400">~$0.25</span>
                </div>
              </div>
            </div>

            <div className="mt-4 p-3 bg-blue-900/30 border border-blue-700 rounded-lg">
              <p className="text-blue-300 text-sm">
                💡 <strong>Tip:</strong> Stop your lab when not in use to save costs. 
                Stopped instances only incur storage charges.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
