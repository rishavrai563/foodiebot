'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Trash2 } from 'lucide-react';
import { AppHeader } from '@/components/AppHeader';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

interface ProfileUser {
  id: string;
  email: string | null;
  name: string | null;
  diet: string;
  allergens: string[];
  budget: number | null;
  city: string;
  address: string;
  profile_version: number;
}

interface TokenInfo {
  token_id: string;
  label: string | null;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
  active: boolean;
}

export default function ProfilePage() {
  const router = useRouter();
  const [user, setUser] = useState<ProfileUser | null>(null);
  const [tokens, setTokens] = useState<TokenInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [customAllergen, setCustomAllergen] = useState('');
  const [budget, setBudget] = useState('');

  const [tokenLabel, setTokenLabel] = useState('');
  const [newToken, setNewToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [meRes, tokRes] = await Promise.all([
        fetch('/api/me'),
        fetch('/api/me/tokens'),
      ]);
      if (meRes.status === 401) {
        router.push('/login');
        return;
      }
      const meData = await meRes.json();
      const u = meData.user as ProfileUser;
      setUser(u);
      setName(u.name ?? '');
      setCity(u.city);
      setAddress(u.address);
      setDiet(u.diet);
      setAllergens(u.allergens ?? []);
      setBudget(u.budget !== null ? String(u.budget) : '');

      if (tokRes.ok) {
        const tokData = await tokRes.json();
        setTokens(tokData.tokens ?? []);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const parsedBudget = budget.trim() ? Number(budget) : null;
      const res = await fetch('/api/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim() || undefined,
          city,
          address,
          diet,
          allergens,
          budget: parsedBudget && Number.isFinite(parsedBudget) ? Math.round(parsedBudget) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? 'Could not save profile.');
        return;
      }
      setUser(data.user);
      setNotice('Profile saved. Any pending order confirmation was invalidated for safety.');
    } finally {
      setSaving(false);
    }
  }

  async function createToken() {
    setError(null);
    const res = await fetch('/api/me/tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: tokenLabel.trim() || 'mcp-client' }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.message ?? 'Failed to create token.');
      return;
    }
    setNewToken(data.token);
    setTokenLabel('');
    setCopied(false);
    const listRes = await fetch('/api/me/tokens');
    if (listRes.ok) {
      const listData = await listRes.json();
      setTokens(listData.tokens ?? []);
    }
  }

  async function revokeToken(tokenId: string) {
    const res = await fetch(`/api/me/tokens/${tokenId}`, { method: 'DELETE' });
    if (res.ok) {
      setTokens((prev) =>
        prev.map((t) => (t.token_id === tokenId ? { ...t, active: false, revoked_at: new Date().toISOString() } : t)),
      );
    }
  }

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
  }

  function addCustomAllergen() {
    const cleaned = customAllergen.trim().toLowerCase();
    if (!cleaned) return;
    if (!allergens.includes(cleaned)) setAllergens((prev) => [...prev, cleaned]);
    setCustomAllergen('');
  }

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        userSummary={user ? { city: user.city, diet: user.diet, allergens: user.allergens } : null}
      />
      <main className="max-w-4xl w-full mx-auto px-4 py-8 space-y-6">
        {loading ? (
          <div className="text-sm text-[var(--ink-muted)]">Loading profile…</div>
        ) : (
          <>
            <section className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h1 className="text-xl font-bold">Profile &amp; Safety Rules</h1>
                  <p className="text-sm text-[var(--ink-muted)]">
                    {user?.email ?? 'Eval user'} · Profile v{user?.profile_version}
                  </p>
                </div>
              </div>

              {notice && (
                <div className="mb-4 rounded-xl bg-[var(--safe-soft)] border border-green-200 px-3.5 py-2.5 text-sm text-[var(--safe)]">
                  {notice}
                </div>
              )}
              {error && (
                <div className="mb-4 rounded-xl bg-[var(--danger-soft)] border border-red-200 px-3.5 py-2.5 text-sm text-[var(--danger)]">
                  {error}
                </div>
              )}

              <form onSubmit={saveProfile} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium mb-1">Name</label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Default budget (₹, optional)</label>
                    <input
                      type="number"
                      min={1}
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      placeholder="No default budget"
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium mb-1">City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm"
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
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1.5">Diet</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {DIETS.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDiet(d)}
                        className={`rounded-xl border px-3 py-2 text-sm font-medium capitalize transition cursor-pointer ${
                          diet === d
                            ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand)]'
                            : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)]'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1.5">Allergens</label>
                  <div className="flex flex-wrap gap-2">
                    {Array.from(new Set([...ALLERGENS, ...allergens])).map((a) => {
                      const active = allergens.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          onClick={() => toggleAllergen(a)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer ${
                            active
                              ? 'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]'
                              : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)]'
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
                      placeholder="Add custom allergen (e.g. sesame, groundnut)"
                      className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={addCustomAllergen}
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-60 text-white font-semibold px-5 py-2.5 text-sm transition cursor-pointer"
                >
                  {saving ? 'Saving…' : 'Save profile'}
                </button>
              </form>
            </section>

            <section className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6 shadow-sm">
              <div className="flex items-center gap-2 mb-1">
                <KeyRound className="h-5 w-5 text-[var(--brand)]" />
                <h2 className="text-lg font-bold">MCP Bearer Tokens</h2>
              </div>
              <p className="text-sm text-[var(--ink-muted)] mb-4">
                Connect Cursor, Claude Desktop, or MCP Inspector to Twiggy&apos;s <code className="px-1 py-0.5 rounded bg-[var(--surface-muted)]">/mcp</code> endpoint using your personal token (valid 7 days).
              </p>

              <div className="flex flex-wrap gap-2 mb-4">
                <input
                  type="text"
                  value={tokenLabel}
                  onChange={(e) => setTokenLabel(e.target.value)}
                  placeholder="Token label (e.g. Cursor laptop)"
                  className="flex-1 min-w-[200px] rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={createToken}
                  className="rounded-xl bg-[var(--ink)] hover:bg-black text-white font-semibold px-4 py-2 text-sm transition cursor-pointer"
                >
                  Create token
                </button>
              </div>

              {newToken && (
                <div className="mb-4 rounded-2xl bg-[var(--warn-soft)] border border-amber-200 p-4">
                  <div className="text-xs font-semibold text-[var(--warn)] mb-1">
                    Copy this token now — it won&apos;t be shown again
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 text-xs break-all bg-white border border-amber-200 rounded-lg px-2.5 py-2">
                      {newToken}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(newToken);
                        setCopied(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-white border border-amber-300 px-3 py-2 text-xs font-medium cursor-pointer"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-[var(--safe)]" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}

              <div className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-2xl overflow-hidden">
                {tokens.length === 0 ? (
                  <div className="p-4 text-sm text-[var(--ink-muted)]">No tokens created yet.</div>
                ) : (
                  tokens.map((t) => (
                    <div key={t.token_id} className="px-4 py-3 flex items-center justify-between gap-3 bg-[var(--bg)]/50">
                      <div className="min-w-0">
                        <div className="text-sm font-medium flex items-center gap-2">
                          <span>{t.label ?? 'Unnamed token'}</span>
                          <span
                            className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded-full ${
                              t.active
                                ? 'bg-[var(--safe-soft)] text-[var(--safe)]'
                                : 'bg-[var(--surface-muted)] text-[var(--ink-muted)]'
                            }`}
                          >
                            {t.active ? 'Active' : 'Revoked'}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--ink-muted)]">
                          ID: <code>{t.token_id}</code> · Expires {new Date(t.expires_at).toLocaleDateString()}
                        </div>
                      </div>
                      {t.active && (
                        <button
                          type="button"
                          onClick={() => revokeToken(t.token_id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-white hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] px-2.5 py-1.5 text-xs font-medium cursor-pointer transition"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Revoke
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
