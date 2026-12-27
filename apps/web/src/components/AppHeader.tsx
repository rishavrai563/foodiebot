'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, MapPin, MessageSquare, ShieldCheck, User } from 'lucide-react';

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
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)] shadow-xs">
      <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/chat" className="flex items-center gap-1 font-extrabold text-xl tracking-tight text-[var(--navy)] shrink-0">
            <span>Twiggy</span>
            <span className="inline-block rounded bg-[var(--brand)] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white -rotate-6 -translate-y-0.5">
              .ai
            </span>
          </Link>

          {userSummary && (
            <div className="hidden md:flex items-center gap-1.5 text-xs truncate ml-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--surface-muted)] font-semibold text-[var(--navy)]">
                <MapPin className="h-3 w-3 text-[var(--brand)]" />
                {userSummary.city}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--safe)] text-white font-semibold capitalize">
                <ShieldCheck className="h-3 w-3" />
                {userSummary.diet}
              </span>
              {userSummary.allergens.length > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-[var(--danger-soft)] text-[var(--danger)] font-semibold truncate">
                  No {userSummary.allergens.join(', ')}
                </span>
              )}
            </div>
          )}
        </div>

        <nav className="flex items-center gap-1.5 shrink-0">
          <Link
            href="/chat"
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium transition ${
              pathname === '/chat'
                ? 'bg-[var(--brand)] text-white shadow-xs'
                : 'text-[var(--navy)] hover:bg-[var(--surface-muted)]'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            <span>Chat</span>
          </Link>
          <Link
            href="/profile"
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium transition ${
              pathname === '/profile'
                ? 'bg-[var(--brand)] text-white shadow-xs'
                : 'text-[var(--navy)] hover:bg-[var(--surface-muted)]'
            }`}
          >
            <User className="h-4 w-4" />
            <span>Profile</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-medium bg-[var(--navy)] hover:bg-[var(--navy-hover)] text-white transition cursor-pointer ml-1"
            title="Log out"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Log out</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
