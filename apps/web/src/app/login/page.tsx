'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Sparkles } from 'lucide-react';

const DEMO_ACCOUNTS = [
  { email: 'veg@twiggy.demo', label: 'Veg · Peanut · BLR' },
  { email: 'jain@twiggy.demo', label: 'Jain · MUM' },
  { email: 'egg@twiggy.demo', label: 'Egg · Shellfish · DEL' },
  { email: 'nonveg@twiggy.demo', label: 'Non-veg · HYD' },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (data?.message) {
          setError(data.message);
        } else if (res.status >= 500) {
          setError('Cannot reach the API server (make sure port 8787 is running via `pnpm dev`).');
        } else {
          setError(`Login failed (${res.status}).`);
        }
        return;
      }
      router.push('/chat');
      router.refresh();
    } catch {
      setError('Could not reach the server.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-10 bg-[var(--bg)]">
      <div className="w-full max-w-md bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm">
        <div className="bg-[var(--navy)] text-white px-7 py-6">
          <Link href="/" className="inline-flex items-center gap-1 font-extrabold text-xl tracking-tight mb-2">
            <span>Twiggy</span>
            <span className="inline-block rounded bg-[var(--brand)] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white -rotate-6 -translate-y-0.5">
              .ai
            </span>
          </Link>
          <h1 className="text-xl font-bold">Welcome back</h1>
          <p className="text-xs text-white/75 mt-1">
            Your diet rules and allergen guardrails stay active on every order.
          </p>
        </div>
        <div className="p-7">

        {error && (
          <div className="mb-4 rounded-xl bg-[var(--danger-soft)] border border-red-200 px-3.5 py-2.5 text-sm text-[var(--danger)]">
            {error}
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Email</label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/40"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Password</label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/40"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-60 text-white font-bold py-3 text-sm transition cursor-pointer shadow-xs"
          >
            {loading ? 'Logging in…' : 'Log in'}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[var(--border)]">
          <div className="text-xs font-medium text-[var(--ink-muted)] mb-2">
            Demo accounts (password: <code className="px-1 py-0.5 rounded bg-[var(--surface-muted)]">twiggy-demo-2026</code>)
          </div>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword('twiggy-demo-2026');
                }}
                className="text-left rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--surface-muted)] px-2.5 py-2 text-xs transition cursor-pointer"
              >
                <div className="font-semibold text-[var(--ink)]">{acc.label}</div>
                <div className="text-[var(--ink-muted)] truncate">{acc.email}</div>
              </button>
            ))}
          </div>
        </div>

        <p className="mt-6 text-center text-sm text-[var(--ink-muted)]">
          New here?{' '}
          <Link href="/signup" className="font-semibold text-[var(--brand)] hover:underline">
            Create an account
          </Link>
        </p>
        </div>
      </div>
    </main>
  );
}
