import { useState, type FormEvent } from 'react';
import { CheckSquare, ArrowRight } from 'lucide-react';
import { ApiError, loginRequest, registerRequest } from '../lib/api.ts';
import type { User } from '../types/index.ts';

interface AuthViewProps {
  onAuthenticated: (token: string, user: User) => void;
}

export function AuthView({ onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res =
        mode === 'login'
          ? await loginRequest(email.trim(), password)
          : await registerRequest(email.trim(), password, name.trim());
      onAuthenticated(res.token, res.user);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to reach the authentication server.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoLogin() {
    setError(null);
    setMode('login');
    setEmail('demo@taskflow.dev');
    setPassword('demo1234');
    setLoading(true);

    try {
      const res = await loginRequest('demo@taskflow.dev', 'demo1234');
      onAuthenticated(res.token, res.user);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to sign in with the demo account.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#FAFAFA] px-4 py-10 sm:px-6">
      <div className="mx-auto flex w-full max-w-[1100px] items-center justify-between">
        <div className="flex items-center gap-2 text-base font-semibold tracking-tight text-zinc-950">
          <CheckSquare className="h-4 w-4 text-blue-600" aria-hidden="true" />
          <span>Taskflow</span>
        </div>
      </div>

      <main className="mx-auto my-12 w-full max-w-[420px]">
        <div className="rounded-xl border border-zinc-200 bg-white p-6 sm:p-8">
          <div className="mb-6">
            <h1 className="text-xl font-semibold tracking-tight text-zinc-950">
              {mode === 'login' ? 'Sign in to your workspace' : 'Create your account'}
            </h1>
            <p className="mt-1.5 text-sm text-zinc-500">
              {mode === 'login'
                ? 'Enter your email and password to access your tasks.'
                : 'Register an account to organize and filter your tasks.'}
            </p>
          </div>

          <div
            className="mb-6 grid grid-cols-2 rounded-lg border border-zinc-200 bg-zinc-50 p-1"
            role="tablist"
            aria-label="Authentication mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`rounded-md py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                mode === 'login'
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-900'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`rounded-md py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                mode === 'register'
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-900'
              }`}
            >
              Create account
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="mb-1.5 block text-xs font-medium text-zinc-700">
                  Full name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  autoComplete="name"
                  className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="mb-1.5 block text-xs font-medium text-zinc-700">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="mb-1.5 block text-xs font-medium text-zinc-700">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-2 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white whitespace-nowrap transition-colors duration-150 hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>{loading ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}</span>
              {!loading && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </button>
          </form>

          <div className="mt-6 border-t border-zinc-200 pt-5">
            <button
              type="button"
              disabled={loading}
              onClick={handleDemoLogin}
              className="inline-flex h-9 w-full items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-700 whitespace-nowrap transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-950 disabled:opacity-60"
            >
              Sign in with demo workspace (demo@taskflow.dev)
            </button>
          </div>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-[1100px] text-center text-xs text-zinc-400">
        JWT sessions remain in application memory and never persist to browser storage.
      </footer>
    </div>
  );
}
