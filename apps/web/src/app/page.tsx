import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAuthedWebUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const user = await getAuthedWebUser();
  if (user) {
    redirect('/chat');
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-6 py-12">
      <div className="max-w-2xl w-full bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-8 sm:p-12 shadow-sm">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--brand-soft)] text-[var(--brand)] text-xs font-semibold tracking-wide uppercase mb-6">
          Twiggy MCP + Genie
        </div>
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-[var(--ink)] leading-tight">
          Order what you crave.
          <br />
          <span className="text-[var(--brand)]">Never break a rule.</span>
        </h1>
        <p className="mt-4 text-base sm:text-lg text-[var(--ink-muted)] leading-relaxed">
          Chat with Genie to discover dishes, customize spice and budget, and track deliveries live.
          Every diet rule, allergen check, and order confirmation is enforced on the server via Twiggy&apos;s
          8 MCP tools.
        </p>

        <div className="mt-8 grid sm:grid-cols-3 gap-3 text-sm">
          <div className="rounded-2xl bg-[var(--bg)] border border-[var(--border)] p-4">
            <div className="font-semibold">Safety guardrails</div>
            <div className="text-[var(--ink-muted)] mt-1">Allergens, veg/Jain rules &amp; city bounds checked in code.</div>
          </div>
          <div className="rounded-2xl bg-[var(--bg)] border border-[var(--border)] p-4">
            <div className="font-semibold">Always confirmed</div>
            <div className="text-[var(--ink-muted)] mt-1">Server-side preview gate before any order is placed.</div>
          </div>
          <div className="rounded-2xl bg-[var(--bg)] border border-[var(--border)] p-4">
            <div className="font-semibold">Live tracking</div>
            <div className="text-[var(--ink-muted)] mt-1">Real-time SSE status updates right inside your chat.</div>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/signup"
            className="inline-flex items-center justify-center rounded-xl bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white font-semibold px-6 py-3 transition"
          >
            Create account
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-[var(--ink)] font-semibold px-6 py-3 transition"
          >
            Log in
          </Link>
        </div>
      </div>
    </main>
  );
}
