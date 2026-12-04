'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function TeacherLogin() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    fetch('/api/admin-logo')
      .then(r => r.json())
      .then(d => { if (d.url) setLogoUrl(d.url); })
      .catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);

    const res = await fetch('/api/teacher-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username.trim().toLowerCase(), password }),
    });

    const data = await res.json();

    if (!res.ok) {
      setError(data.error || 'Login failed');
      setLoading(false);
      return;
    }

    router.push('/teacher');
  }

  return (
    <div className="min-h-screen bg-quest-light flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div
            className="inline-flex items-center justify-center w-16 h-16 rounded-2xl mb-4 overflow-hidden border-2 border-quest-navy"
            style={{ background: logoUrl ? '#fff' : undefined }}
          >
            {logoUrl ? (
              <img src={logoUrl} alt="School logo" className="w-full h-full object-contain" />
            ) : (
              <div className="w-full h-full bg-quest-navy flex items-center justify-center">
                <span className="text-white text-2xl font-bold">Q</span>
              </div>
            )}
          </div>
          <h1 className="text-2xl font-bold text-quest-navy">
            {process.env.NEXT_PUBLIC_PLATFORM_NAME ?? 'Quest College CBT'}
          </h1>
          <p className="text-gray-500 text-sm mt-1">Teacher Portal</p>
        </div>

        <div className="card">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Username</label>
              <input
                className="input w-full"
                type="text"
                placeholder="Enter your username"
                value={username}
                onChange={e => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
              <input
                className="input w-full"
                type="password"
                placeholder="Enter your password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </div>

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full disabled:opacity-50"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        </div>

        <p className="text-center text-xs text-gray-400 mt-6">
          © {new Date().getFullYear()} {process.env.NEXT_PUBLIC_SCHOOL_NAME ?? 'Quest College'}. Teacher access only.
        </p>
      </div>
    </div>
  );
}
