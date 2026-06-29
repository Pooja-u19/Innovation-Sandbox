import { useState, useEffect } from 'react';
import { api } from '../api';

interface SCPTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  policy: object;
  isBuiltIn: boolean;
}

interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  info: string[];
  securityScore: number;
  suggestions: string[];
}

interface AIResult {
  policy: object;
  explanation: string;
  recommendations?: string[];
  validation: ValidationResult;
}

const CATEGORIES = ['Preset', 'Region', 'Cost', 'Security', 'Service', 'Network', 'Custom'];

const EXAMPLE_PROMPTS = [
  { category: 'Region', prompt: 'Restrict all resources to us-east-1 and us-west-2 regions only' },
  { category: 'Security', prompt: 'Prevent disabling CloudTrail or deleting logs' },
  { category: 'Security', prompt: 'Deny all actions by root user' },
  { category: 'Cost', prompt: 'Prevent launching EC2 instances larger than t3.large' },
  { category: 'Network', prompt: 'Prevent creating VPC peering connections or Transit Gateway attachments' },
  { category: 'Service', prompt: 'Block access to AWS Organizations and Account management' },
];

interface SimulationResult {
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
}

interface SimulationSummary {
  total: number;
  allowed: number;
  denied: number;
  implicitDeny: number;
  byService: Record<string, { allowed: number; denied: number }>;
}

export function SCPManagement() {
  const [templates, setTemplates] = useState<SCPTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiStrictMode, setAiStrictMode] = useState(false);
  const [aiResult, setAiResult] = useState<AIResult | null>(null);
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<ValidationResult | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [simulationResults, setSimulationResults] = useState<SimulationResult[] | null>(null);
  const [simulationSummary, setSimulationSummary] = useState<SimulationSummary | null>(null);
  const [showSimulation, setShowSimulation] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    category: 'Custom',
    policy: '{\n  "Version": "2012-10-17",\n  "Statement": []\n}',
  });

  useEffect(() => {
    loadTemplates();
  }, []);

  const loadTemplates = async () => {
    try {
      const data = await api.listSCPTemplates();
      setTemplates(data.templates || []);
    } catch (err) {
      setError('Failed to load templates');
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    try {
      setError('');
      const policy = JSON.parse(formData.policy);
      await api.createSCPTemplate({
        name: formData.name,
        description: formData.description,
        category: formData.category,
        policy,
      });
      setShowCreate(false);
      setFormData({ name: '', description: '', category: 'Custom', policy: '{\n  "Version": "2012-10-17",\n  "Statement": []\n}' });
      loadTemplates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid JSON policy');
    }
  };

  const handleUpdate = async (id: string) => {
    try {
      setError('');
      const policy = JSON.parse(formData.policy);
      await api.updateSCPTemplate(id, {
        name: formData.name,
        description: formData.description,
        category: formData.category,
        policy,
      });
      setEditingId(null);
      loadTemplates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid JSON policy');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this template?')) return;
    try {
      await api.deleteSCPTemplate(id);
      loadTemplates();
    } catch (err) {
      setError('Failed to delete template');
    }
  };

  const startEdit = (template: SCPTemplate) => {
    setEditingId(template.id);
    setFormData({
      name: template.name,
      description: template.description,
      category: template.category,
      policy: JSON.stringify(template.policy, null, 2),
    });
  };

  const handleAIGenerate = async () => {
    if (!aiPrompt.trim()) return;
    setAiGenerating(true);
    setAiResult(null);
    setError('');
    try {
      const result = await api.generateSCP(aiPrompt, { strictMode: aiStrictMode });
      setAiResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate SCP');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleValidate = async () => {
    setValidating(true);
    setValidationResult(null);
    try {
      const policy = JSON.parse(formData.policy);
      const result = await api.validateSCP(policy);
      setValidationResult(result.validation);
    } catch (err) {
      setValidationResult({
        valid: false,
        errors: ['Invalid JSON: ' + (err instanceof Error ? err.message : 'Parse error')],
        warnings: [],
        info: [],
        securityScore: 0,
        suggestions: [],
      });
    } finally {
      setValidating(false);
    }
  };

  const useAIResult = () => {
    if (aiResult) {
      setFormData({
        ...formData,
        description: aiResult.explanation,
        policy: JSON.stringify(aiResult.policy, null, 2),
      });
      setShowAI(false);
      setShowCreate(true);
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 80) return 'text-green-600 bg-green-100';
    if (score >= 60) return 'text-yellow-600 bg-yellow-100';
    return 'text-red-600 bg-red-100';
  };

  const handleSimulate = async (policy: object) => {
    setSimulating(true);
    setSimulationResults(null);
    setSimulationSummary(null);
    setShowSimulation(true);
    try {
      const result = await api.simulateSCP(policy);
      setSimulationResults(result.results);
      setSimulationSummary(result.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setSimulating(false);
    }
  };

  const getDecisionColor = (decision: string) => {
    if (decision === 'ALLOW') return 'text-green-700 bg-green-100';
    if (decision === 'DENY') return 'text-red-700 bg-red-100';
    return 'text-yellow-700 bg-yellow-100';
  };

  const getDecisionIcon = (decision: string) => {
    if (decision === 'ALLOW') return '✓';
    if (decision === 'DENY') return '✗';
    return '?';
  };

  if (loading) return <div className="text-center py-4">Loading...</div>;

  const customTemplates = templates.filter(t => !t.isBuiltIn);
  const builtInTemplates = templates.filter(t => t.isBuiltIn);

  return (
    <div className="bg-white rounded-lg shadow p-6">
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-lg font-semibold">SCP Templates</h3>
        <div className="flex gap-2">
          <button
            onClick={() => { setShowAI(!showAI); setShowCreate(false); }}
            className="px-4 py-2 bg-purple-600 text-white rounded hover:bg-purple-700 text-sm flex items-center gap-1"
          >
            🤖 {showAI ? 'Close AI' : 'AI Generate'}
          </button>
          <button
            onClick={() => { setShowCreate(!showCreate); setShowAI(false); }}
            className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 text-sm"
          >
            {showCreate ? 'Cancel' : '+ Create Template'}
          </button>
        </div>
      </div>

      {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{error}</div>}

      {/* AI Generation Panel */}
      {showAI && (
        <div className="mb-6 p-4 bg-purple-50 rounded-lg border border-purple-200">
          <h4 className="font-medium text-purple-800 mb-3">🤖 AI-Powered SCP Generator</h4>
          <p className="text-sm text-purple-600 mb-3">
            Describe what you want to restrict in plain English, and AI will generate a valid SCP policy.
          </p>
          
          {/* Example prompts */}
          <div className="mb-3">
            <label className="text-xs text-purple-600 font-medium">Quick Examples:</label>
            <div className="flex flex-wrap gap-1 mt-1">
              {EXAMPLE_PROMPTS.map((ex, i) => (
                <button
                  key={i}
                  onClick={() => setAiPrompt(ex.prompt)}
                  className="text-xs px-2 py-1 bg-white border border-purple-200 rounded hover:bg-purple-100 text-purple-700"
                >
                  {ex.category}: {ex.prompt.substring(0, 30)}...
                </button>
              ))}
            </div>
          </div>

          <textarea
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="e.g., Restrict all resources to us-east-1 and eu-west-1 regions, and prevent anyone from disabling CloudTrail"
            className="w-full px-3 py-2 border border-purple-300 rounded text-sm h-24 focus:ring-2 focus:ring-purple-500 focus:border-purple-500"
          />
          
          <div className="flex items-center gap-4 mt-2">
            <label className="flex items-center gap-2 text-sm text-purple-700">
              <input
                type="checkbox"
                checked={aiStrictMode}
                onChange={(e) => setAiStrictMode(e.target.checked)}
                className="rounded border-purple-300"
              />
              Strict Mode (more restrictive policies)
            </label>
          </div>

          <button
            onClick={handleAIGenerate}
            disabled={aiGenerating || !aiPrompt.trim()}
            className="mt-3 px-4 py-2 bg-purple-600 text-white rounded hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {aiGenerating ? (
              <>
                <span className="animate-spin">⏳</span> Generating...
              </>
            ) : (
              <>🚀 Generate SCP</>
            )}
          </button>

          {/* AI Result */}
          {aiResult && (
            <div className="mt-4 space-y-3">
              <div className="p-3 bg-white rounded border">
                <div className="flex justify-between items-start mb-2">
                  <h5 className="font-medium text-gray-800">Generated Policy</h5>
                  <span className={`px-2 py-1 rounded text-xs font-medium ${getScoreColor(aiResult.validation.securityScore)}`}>
                    Security Score: {aiResult.validation.securityScore}/100
                  </span>
                </div>
                <p className="text-sm text-gray-600 mb-2">{aiResult.explanation}</p>
                <pre className="bg-gray-50 p-2 rounded text-xs overflow-auto max-h-48 border">
                  {JSON.stringify(aiResult.policy, null, 2)}
                </pre>
              </div>

              {/* Validation Results */}
              <div className="p-3 bg-white rounded border">
                <h5 className="font-medium text-gray-800 mb-2">Validation Results</h5>
                
                {aiResult.validation.errors.length > 0 && (
                  <div className="mb-2">
                    <span className="text-xs font-medium text-red-600">Errors:</span>
                    <ul className="list-disc list-inside text-xs text-red-600">
                      {aiResult.validation.errors.map((e, i) => <li key={i}>{e}</li>)}
                    </ul>
                  </div>
                )}
                
                {aiResult.validation.warnings.length > 0 && (
                  <div className="mb-2">
                    <span className="text-xs font-medium text-yellow-600">Warnings:</span>
                    <ul className="list-disc list-inside text-xs text-yellow-600">
                      {aiResult.validation.warnings.map((w, i) => <li key={i}>{w}</li>)}
                    </ul>
                  </div>
                )}

                {aiResult.validation.info.length > 0 && (
                  <div className="mb-2">
                    <span className="text-xs font-medium text-blue-600">Info:</span>
                    <ul className="list-disc list-inside text-xs text-blue-600">
                      {aiResult.validation.info.map((info, i) => <li key={i}>{info}</li>)}
                    </ul>
                  </div>
                )}

                {aiResult.validation.suggestions.length > 0 && (
                  <div className="mb-2">
                    <span className="text-xs font-medium text-purple-600">Suggestions:</span>
                    <ul className="list-disc list-inside text-xs text-purple-600">
                      {aiResult.validation.suggestions.map((s, i) => <li key={i}>{s}</li>)}
                    </ul>
                  </div>
                )}

                {aiResult.validation.valid && aiResult.validation.errors.length === 0 && (
                  <p className="text-xs text-green-600">✓ Policy is valid and ready to use</p>
                )}
              </div>

              {/* AI Recommendations */}
              {aiResult.recommendations && aiResult.recommendations.length > 0 && (
                <div className="p-3 bg-blue-50 rounded border border-blue-200">
                  <h5 className="font-medium text-blue-800 mb-1">💡 AI Recommendations</h5>
                  <ul className="list-disc list-inside text-xs text-blue-700">
                    {aiResult.recommendations.map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                </div>
              )}

              <div className="flex gap-2">
                <button
                  onClick={useAIResult}
                  className="flex-1 px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700"
                >
                  ✓ Use This Policy
                </button>
                <button
                  onClick={() => handleSimulate(aiResult.policy)}
                  disabled={simulating}
                  className="px-4 py-2 bg-orange-600 text-white rounded hover:bg-orange-700 disabled:opacity-50"
                >
                  {simulating ? '⏳' : '🧪'} Test Policy
                </button>
              </div>

              {/* Simulation Results */}
              {showSimulation && (
                <div className="mt-3 p-3 bg-orange-50 rounded border border-orange-200">
                  <div className="flex justify-between items-center mb-2">
                    <h5 className="font-medium text-orange-800">🧪 Policy Simulation Results</h5>
                    <button
                      onClick={() => setShowSimulation(false)}
                      className="text-orange-600 hover:text-orange-800 text-sm"
                    >
                      ✕ Close
                    </button>
                  </div>

                  {simulating && (
                    <p className="text-sm text-orange-600">Running simulation against 20 test actions...</p>
                  )}

                  {simulationSummary && (
                    <div className="mb-3 p-2 bg-white rounded border">
                      <div className="grid grid-cols-4 gap-2 text-center text-xs">
                        <div>
                          <div className="font-bold text-gray-700">{simulationSummary.total}</div>
                          <div className="text-gray-500">Total Tests</div>
                        </div>
                        <div>
                          <div className="font-bold text-green-600">{simulationSummary.allowed}</div>
                          <div className="text-gray-500">Allowed</div>
                        </div>
                        <div>
                          <div className="font-bold text-red-600">{simulationSummary.denied - simulationSummary.implicitDeny}</div>
                          <div className="text-gray-500">Explicit Deny</div>
                        </div>
                        <div>
                          <div className="font-bold text-yellow-600">{simulationSummary.implicitDeny}</div>
                          <div className="text-gray-500">Implicit Deny</div>
                        </div>
                      </div>

                      {/* By Service Summary */}
                      <div className="mt-2 pt-2 border-t">
                        <div className="text-xs font-medium text-gray-600 mb-1">By Service:</div>
                        <div className="flex flex-wrap gap-1">
                          {Object.entries(simulationSummary.byService).map(([service, stats]) => (
                            <span
                              key={service}
                              className={`text-xs px-2 py-0.5 rounded ${
                                stats.denied > 0 ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'
                              }`}
                            >
                              {service}: {stats.allowed}✓ {stats.denied}✗
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {simulationResults && (
                    <div className="max-h-60 overflow-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-orange-100 sticky top-0">
                          <tr>
                            <th className="text-left p-1">Action</th>
                            <th className="text-left p-1">Region</th>
                            <th className="text-center p-1">Result</th>
                            <th className="text-left p-1">Reason</th>
                          </tr>
                        </thead>
                        <tbody>
                          {simulationResults.map((r, i) => (
                            <tr key={i} className="border-b border-orange-100">
                              <td className="p-1 font-mono">{r.testCase.action}</td>
                              <td className="p-1">{r.testCase.region || '-'}</td>
                              <td className="p-1 text-center">
                                <span className={`px-2 py-0.5 rounded ${getDecisionColor(r.decision)}`}>
                                  {getDecisionIcon(r.decision)} {r.decision}
                                </span>
                              </td>
                              <td className="p-1 text-gray-600">{r.reason}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {showCreate && (
        <div className="mb-6 p-4 bg-gray-50 rounded-lg space-y-3">
          <h4 className="font-medium">Create New Template</h4>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              placeholder="Template Name"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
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
          <input
            type="text"
            placeholder="Description"
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            className="w-full px-3 py-2 border rounded"
          />
          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="text-sm text-gray-600">Policy JSON</label>
              <button
                onClick={handleValidate}
                disabled={validating}
                className="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded hover:bg-blue-200 disabled:opacity-50"
              >
                {validating ? '⏳ Validating...' : '🔍 Validate Policy'}
              </button>
            </div>
            <textarea
              value={formData.policy}
              onChange={(e) => { setFormData({ ...formData, policy: e.target.value }); setValidationResult(null); }}
              className="w-full px-3 py-2 border rounded font-mono text-sm h-40"
            />
          </div>

          {/* Validation Results */}
          {validationResult && (
            <div className={`p-3 rounded border ${validationResult.valid ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
              <div className="flex justify-between items-center mb-2">
                <span className={`font-medium text-sm ${validationResult.valid ? 'text-green-700' : 'text-red-700'}`}>
                  {validationResult.valid ? '✓ Valid Policy' : '✗ Invalid Policy'}
                </span>
                {validationResult.securityScore > 0 && (
                  <span className={`px-2 py-1 rounded text-xs font-medium ${getScoreColor(validationResult.securityScore)}`}>
                    Security Score: {validationResult.securityScore}/100
                  </span>
                )}
              </div>
              
              {validationResult.errors.length > 0 && (
                <div className="mb-2">
                  <span className="text-xs font-medium text-red-600">Errors:</span>
                  <ul className="list-disc list-inside text-xs text-red-600">
                    {validationResult.errors.map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                </div>
              )}
              
              {validationResult.warnings.length > 0 && (
                <div className="mb-2">
                  <span className="text-xs font-medium text-yellow-600">Warnings:</span>
                  <ul className="list-disc list-inside text-xs text-yellow-600">
                    {validationResult.warnings.map((w, i) => <li key={i}>{w}</li>)}
                  </ul>
                </div>
              )}

              {validationResult.info.length > 0 && (
                <div className="mb-2">
                  <span className="text-xs font-medium text-blue-600">Info:</span>
                  <ul className="list-disc list-inside text-xs text-blue-600">
                    {validationResult.info.map((info, i) => <li key={i}>{info}</li>)}
                  </ul>
                </div>
              )}

              {validationResult.suggestions.length > 0 && (
                <div>
                  <span className="text-xs font-medium text-purple-600">Suggestions:</span>
                  <ul className="list-disc list-inside text-xs text-purple-600">
                    {validationResult.suggestions.map((s, i) => <li key={i}>{s}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}

          <button
            onClick={handleCreate}
            disabled={validationResult !== null && !validationResult.valid}
            className="w-full px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Create Template
          </button>
        </div>
      )}

      <div className="space-y-4">
        <div>
          <h4 className="text-sm font-medium text-gray-500 mb-2">Custom Templates ({customTemplates.length})</h4>
          {customTemplates.length === 0 ? (
            <p className="text-sm text-gray-400 italic">No custom templates yet</p>
          ) : (
            <div className="space-y-2">
              {customTemplates.map(template => (
                <div key={template.id} className="border rounded p-3">
                  {editingId === template.id ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        className="w-full px-2 py-1 border rounded text-sm"
                      />
                      <input
                        type="text"
                        value={formData.description}
                        onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                        className="w-full px-2 py-1 border rounded text-sm"
                      />
                      <textarea
                        value={formData.policy}
                        onChange={(e) => setFormData({ ...formData, policy: e.target.value })}
                        className="w-full px-2 py-1 border rounded font-mono text-xs h-32"
                      />
                      <div className="flex gap-2">
                        <button onClick={() => handleUpdate(template.id)} className="px-3 py-1 bg-green-600 text-white rounded text-sm">Save</button>
                        <button onClick={() => setEditingId(null)} className="px-3 py-1 bg-gray-200 rounded text-sm">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="font-medium">{template.name}</div>
                        <div className="text-sm text-gray-500">{template.description}</div>
                        <span className="text-xs bg-gray-100 px-2 py-0.5 rounded">{template.category}</span>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => startEdit(template)} className="text-blue-600 text-sm hover:underline">Edit</button>
                        <button onClick={() => handleDelete(template.id)} className="text-red-600 text-sm hover:underline">Delete</button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <h4 className="text-sm font-medium text-gray-500 mb-2">Built-in Templates ({builtInTemplates.length})</h4>
          <div className="space-y-2">
            {builtInTemplates.map(template => (
              <div key={template.id} className="border rounded p-3 bg-gray-50">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="font-medium">{template.name} <span className="text-xs text-gray-400">(read-only)</span></div>
                    <div className="text-sm text-gray-500">{template.description}</div>
                    <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded">{template.category}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
