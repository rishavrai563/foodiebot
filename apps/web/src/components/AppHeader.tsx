'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, MessageSquare, Sparkles, User } from 'lucide-react';

export function AppHeader({
  userSummary,
}: {
  userSummary?: { city: string; diet: string; allergens: string[] } | null;
}) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur">
      <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/chat" className="flex items-center gap-2 font-bold text-lg tracking-tight shrink-0">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--brand)] text-white">
              <Sparkles className="h-4 w-4" />
            </span>
            <span>
              Twiggy <span className="text-[var(--brand)]">Genie</span>
            </span>
          </Link>

          {userSummary && (
            <div className="hidden md:flex items-center gap-1.5 text-xs text-[var(--ink-muted)] truncate">
              <span className="px-2 py-0.5 rounded-full bg-[var(--surface-muted)] font-medium text-[var(--ink)]">
                {userSummary.city}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[var(--safe-soft)] text-[var(--safe)] font-medium capitalize">
                {userSummary.diet}
              </span>
              {userSummary.allergens.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--danger-soft)] text-[var(--danger)] font-medium truncate">
                  No {userSummary.allergens.join(', ')}
                </span>
              )}
            </div>
          )}
        </div>

        <nav className="flex items-center gap-1 shrink-0">
          <Link
            href="/chat"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
              pathname === '/chat'
                ? 'bg-[var(--brand-soft)] text-[var(--brand)]'
                : 'text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            <span>Chat</span>
          </Link>
          <Link
            href="/profile"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
              pathname === '/profile'
                ? 'bg-[var(--brand-soft)] text-[var(--brand)]'
                : 'text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]'
            }`}
          >
            <User className="h-4 w-4" />
            <span>Profile</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--danger)] transition cursor-pointer"
            title="Log out"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Log out</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
