'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Sparkles } from 'lucide-react';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const DIETS = [
  { id: 'veg', label: 'Vegetarian' },
  { id: 'jain', label: 'Jain' },
  { id: 'eggetarian', label: 'Eggetarian' },
  { id: 'nonveg', label: 'Non-veg' },
];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [customAllergen, setCustomAllergen] = useState('');
  const [budget, setBudget] = useState('500');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
  }

  function addCustomAllergen() {
    const cleaned = customAllergen.trim().toLowerCase();
    if (!cleaned) return;
    if (!allergens.includes(cleaned)) {
      setAllergens((prev) => [...prev, cleaned]);
    }
    setCustomAllergen('');
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const parsedBudget = budget.trim() ? Number(budget) : null;
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim() || undefined,
          email,
          password,
          city,
          address,
          diet,
          allergens,
          budget: parsedBudget && Number.isFinite(parsedBudget) ? Math.round(parsedBudget) : null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (data?.message) {
          setError(data.message);
        } else if (res.status >= 500) {
          setError('Cannot reach the API server (make sure port 8787 is running via `pnpm dev`).');
        } else {
          setError(`Signup failed (${res.status}).`);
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
      <div className="w-full max-w-xl bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm">
        <div className="bg-[var(--navy)] text-white px-7 py-6">
          <Link href="/" className="inline-flex items-center gap-1 font-extrabold text-xl tracking-tight mb-2">
            <span>Twiggy</span>
            <span className="inline-block rounded bg-[var(--brand)] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white -rotate-6 -translate-y-0.5">
              .ai
            </span>
          </Link>
          <h1 className="text-xl font-bold">Create your Twiggy account</h1>
          <p className="text-xs text-white/75 mt-1">
            Set your diet, allergens, and budget once — Genie and MCP enforce them on every dish.
          </p>
        </div>
        <div className="p-7">

        {error && (
          <div className="mb-4 rounded-xl bg-[var(--danger-soft)] border border-red-200 px-3.5 py-2.5 text-sm text-[var(--danger)]">
            {error}
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/40"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Default budget (₹)</label>
              <input
                type="number"
                min={50}
                max={100000}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="500"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/40"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/40"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Password (min 8 chars)</label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/40"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/40"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Delivery address</label>
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="100 Feet Road, Indiranagar"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/40"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5">Diet</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {DIETS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDiet(d.id)}
                  className={`rounded-xl border px-3 py-2 text-sm font-medium transition cursor-pointer ${
                    diet === d.id
                      ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand)]'
                      : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)] hover:bg-[var(--surface-muted)]'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5">Allergens to block</label>
            <div className="flex flex-wrap gap-2">
              {Array.from(new Set([...ALLERGENS, ...allergens])).map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                      active
                        ? 'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]'
                        : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)] hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    {active ? '✕ ' : '+ '}
                    {a.replace('_', ' ')}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex gap-2">
              <input
                type="text"
                value={customAllergen}
                onChange={(e) => setCustomAllergen(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomAllergen();
                  }
                }}
                placeholder="Add another (e.g. sesame, groundnut, seafood)"
                className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/40"
              />
              <button
                type="button"
                onClick={addCustomAllergen}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                Add
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-60 text-white font-bold py-3 text-sm transition cursor-pointer shadow-xs"
          >
            {loading ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[var(--ink-muted)]">
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-[var(--brand)] hover:underline">
            Log in
          </Link>
        </p>
        </div>
      </div>
    </main>
  );
}
