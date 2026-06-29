import { useState, useEffect } from 'react';
import { api } from '../api';

export function DomainManagement() {
  const [domains, setDomains] = useState<string[]>([]);
  const [newDomain, setNewDomain] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    loadDomains();
  }, []);

  const loadDomains = async () => {
    try {
      const data = await api.getAdminDomains();
      setDomains(data.domains || []);
    } catch (err) {
      setError('Failed to load domains');
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDomain.trim()) return;
    
    try {
      setError('');
      await api.addDomain(newDomain.trim());
      setNewDomain('');
      loadDomains();
    } catch (err) {
      setError('Failed to add domain');
    }
  };

  const handleRemove = async (domain: string) => {
    if (!confirm(`Remove ${domain} from allowed domains?`)) return;
    
    try {
      setError('');
      await api.removeDomain(domain);
      loadDomains();
    } catch (err) {
      setError('Failed to remove domain. At least one domain must remain.');
    }
  };

  if (loading) return <div className="text-center py-4">Loading...</div>;

  return (
    <div className="bg-white rounded-lg shadow p-6">
      <h3 className="text-lg font-semibold mb-4">Allowed Email Domains</h3>
      <p className="text-sm text-gray-600 mb-4">
        Users can only sign up with email addresses from these domains.
      </p>

      {error && (
        <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{error}</div>
      )}

      <form onSubmit={handleAdd} className="flex gap-2 mb-4">
        <input
          type="text"
          value={newDomain}
          onChange={(e) => setNewDomain(e.target.value)}
          placeholder="example.com"
          className="flex-1 px-3 py-2 border rounded focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
        />
        <button
          type="submit"
          className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
        >
          Add Domain
        </button>
      </form>

      <ul className="divide-y">
        {domains.map(domain => (
          <li key={domain} className="py-3 flex justify-between items-center">
            <span className="font-mono text-sm">{domain}</span>
            <button
              onClick={() => handleRemove(domain)}
              className="text-red-600 hover:text-red-800 text-sm"
              disabled={domains.length === 1}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
