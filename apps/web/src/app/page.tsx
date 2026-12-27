import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  Bell,
  CheckCircle2,
  Clock,
  MapPin,
  Mic,
  ShieldCheck,
  Sparkles,
  User,
  Utensils,
} from 'lucide-react';
import { getAuthedWebUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const CUISINES = [
  { name: 'South Indian', count: 'Dosas & Idlis' },
  { name: 'Biryani', count: 'Hyderabadi & More' },
  { name: 'North Indian', count: 'Curries & Naans' },
  { name: 'Street Food', count: 'Chaat & Snacks' },
  { name: 'Chinese', count: 'Noodles & Woks' },
  { name: 'Healthy', count: 'Salads & Bowls' },
];

const STATS = [
  { value: '120', label: 'Restaurants' },
  { value: '3,000', label: 'Safe-Filtered Dishes' },
  { value: '6', label: 'Indian Cities' },
  { value: '0', label: 'Eval Safety Violations' },
];

export default async function HomePage() {
  const user = await getAuthedWebUser();
  if (user) {
    redirect('/chat');
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--ink)]">
      {/* Top Info Strip (Figma Order.uk pattern) */}
      <div className="bg-[var(--surface-card)] border-b border-[var(--border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-10 flex items-center justify-between text-xs gap-4">
          <div className="flex items-center gap-2 font-medium truncate">
            <Sparkles className="h-3.5 w-3.5 text-[var(--brand)] shrink-0" />
            <span className="truncate">
              Server-enforced <span className="font-bold text-[var(--brand)]">allergen, diet &amp; budget</span> guardrails on every MCP order.
            </span>
          </div>
          <div className="hidden sm:flex items-center gap-3 shrink-0">
            <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
              <MapPin className="h-3.5 w-3.5 text-[var(--navy)]" />
              Bengaluru · Mumbai · Delhi · +3
            </span>
            <span className="inline-flex items-center gap-1 rounded-b-lg bg-[var(--safe)] text-white px-3 py-1 font-semibold">
              <ShieldCheck className="h-3.5 w-3.5" />
              8 MCP Tools
            </span>
          </div>
        </div>
      </div>

      {/* Main Header */}
      <header className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-1 font-extrabold text-2xl tracking-tight text-[var(--navy)]">
          <span>Twiggy</span>
          <span className="inline-block rounded bg-[var(--brand)] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white -rotate-6 -translate-y-1">
            .ai
          </span>
        </Link>

        <nav className="hidden md:flex items-center gap-1 text-sm font-medium">
          <span className="rounded-full bg-[var(--brand)] text-white px-5 py-2">Home</span>
          <Link href="#cuisines" className="rounded-full px-4 py-2 text-[var(--navy)] hover:bg-[var(--surface-muted)] transition">
            Cuisines
          </Link>
          <Link href="#how" className="rounded-full px-4 py-2 text-[var(--navy)] hover:bg-[var(--surface-muted)] transition">
            How it works
          </Link>
          <Link href="/login" className="rounded-full px-4 py-2 text-[var(--navy)] hover:bg-[var(--surface-muted)] transition">
            Track Order
          </Link>
        </nav>

        <Link
          href="/login"
          className="inline-flex items-center gap-2.5 rounded-full bg-[var(--navy)] hover:bg-[var(--navy-hover)] text-white pl-2 pr-5 py-2 text-sm font-medium transition shadow-sm"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--brand)] text-[var(--navy)]">
            <User className="h-4 w-4" />
          </span>
          <span>Login/Signup</span>
        </Link>
      </header>

      {/* Hero Section (Figma dark navy + signature orange curved panel) */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 pb-10">
        <div className="relative overflow-hidden rounded-2xl bg-[var(--navy)] border border-[var(--navy)] text-white grid lg:grid-cols-[1.1fr_0.9fr] items-center min-h-[430px]">
          {/* Right Orange Accent Block */}
          <div className="hidden lg:block absolute right-0 top-0 bottom-0 w-[34%] bg-[var(--brand)] rounded-l-[140px]" />

          <div className="relative z-10 p-8 sm:p-12 lg:p-14 max-w-xl">
            <p className="text-xs sm:text-sm font-medium text-white/75 mb-3">
              Order restaurant food with AI — zero surprises.
            </p>
            <h1 className="text-4xl sm:text-5xl font-bold leading-[1.12] tracking-tight">
              Feast Your Senses,
              <br />
              <span className="text-[var(--brand)]">Fast and Safe</span>
            </h1>
            <p className="mt-4 text-sm sm:text-base text-white/80 leading-relaxed">
              Chat in English or Hinglish — even by voice. Genie searches menus, respects your diet
              and allergens in server code, and always confirms before placing an order.
            </p>

            {/* Figma pill input + orange CTA */}
            <div className="mt-7 flex flex-col sm:flex-row gap-2 sm:gap-0 sm:bg-white sm:rounded-full sm:p-1 sm:pl-5 max-w-md shadow-lg">
              <div className="flex-1 flex items-center text-sm text-[var(--ink-muted)] py-2 sm:py-0 px-4 sm:px-0 bg-white rounded-full sm:bg-transparent">
                <span>Try &ldquo;spicy veg under ₹350&rdquo;</span>
              </div>
              <Link
                href="/signup"
                className="inline-flex items-center justify-center rounded-full bg-[var(--brand)] hover:bg-[var(--brand-hover)] text-white font-bold text-sm px-7 py-3 transition shrink-0"
              >
                Order Now
              </Link>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-4 text-xs text-white/75">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--brand)]" /> Veg · Jain · Egg · Non-veg
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Mic className="h-3.5 w-3.5 text-[var(--brand)]" /> Voice &amp; Hinglish
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[var(--brand)]" /> Live SSE Tracking
              </span>
            </div>
          </div>

          {/* Right Stacked Live Notification Cards (matches Figma 1:27 / 1:18 / 1:19) */}
          <div className="relative z-10 px-6 pb-8 lg:py-10 lg:pr-10 flex flex-col gap-3.5">
            {[
              {
                num: '1',
                title: "We've received your order!",
                sub: 'Confirmation ID verified · Chaat Hub 1 · ₹343',
                time: 'now',
              },
              {
                num: '2',
                title: 'Allergen & diet check passed',
                sub: 'No peanut · Vegetarian verified on server',
                time: '2s ago',
              },
              {
                num: '3',
                title: 'Your rider is on the way!',
                sub: 'OUT_FOR_DELIVERY · Live ETA ~18 min',
                time: 'live',
              },
            ].map((card, i) => (
              <div
                key={card.num}
                className={`rounded-xl bg-[#f8f8f8] text-[var(--navy)] p-4 shadow-xl border border-white/60 ${
                  i === 1 ? 'lg:-translate-x-8' : i === 2 ? 'lg:-translate-x-3' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-extrabold text-xs">Twiggy</span>
                    <span className="rounded bg-[var(--brand)] px-1 py-0.5 text-[8px] font-bold text-white uppercase">
                      .ai
                    </span>
                    <span className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--safe-soft)] text-[var(--safe)]">
                      <Bell className="h-3 w-3" />
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-[var(--ink-muted)]">{card.time}</span>
                </div>
                <div className="text-sm font-bold">{card.title}</div>
                <div className="text-xs text-[var(--ink-muted)] mt-0.5">{card.sub}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Popular Cuisines */}
      <section id="cuisines" className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        <div className="flex items-center justify-between gap-4 mb-5">
          <h2 className="text-2xl font-bold tracking-tight">Popular Cuisines</h2>
          <Link
            href="/signup"
            className="rounded-full border border-[var(--brand)] text-[var(--brand)] hover:bg-[var(--brand)] hover:text-white px-4 py-1.5 text-xs font-semibold transition"
          >
            Browse all in chat
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {CUISINES.map((c) => (
            <Link
              key={c.name}
              href="/signup"
              className="group rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--brand)] p-4 transition shadow-xs"
            >
              <div className="h-14 w-14 rounded-xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center mb-3 group-hover:bg-[var(--brand)] group-hover:text-white transition">
                <Utensils className="h-6 w-6" />
              </div>
              <div className="text-sm font-bold text-[var(--navy)]">{c.name}</div>
              <div className="text-xs text-[var(--brand)] font-medium mt-0.5">{c.count}</div>
            </Link>
          ))}
        </div>
      </section>

      {/* How it works (3 cards) */}
      <section id="how" className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
        <div className="grid md:grid-cols-3 gap-5">
          {[
            {
              tag: 'Guardrails',
              title: 'Safety in code, not prompts',
              desc: 'Every dish is filtered against your diet, allergens (including Hindi synonyms), city, and opening hours inside @twiggy/core.',
              tone: 'bg-[var(--safe)]',
            },
            {
              tag: 'Confirmation',
              title: 'Always asks before ordering',
              desc: 'The LLM cannot call place_order. A server-side gate requires your preview yes — and a second yes above ₹2,000.',
              tone: 'bg-[var(--brand)]',
            },
            {
              tag: 'Real-Time',
              title: 'Live order tracking over SSE',
              desc: 'Watch orders move from PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED directly inside your chat.',
              tone: 'bg-[var(--navy)]',
            },
          ].map((card) => (
            <div
              key={card.title}
              className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-6 flex flex-col justify-between shadow-xs"
            >
              <div>
                <span className={`inline-block rounded-full ${card.tone} text-white px-3 py-1 text-[11px] font-semibold uppercase tracking-wide`}>
                  {card.tag}
                </span>
                <h3 className="mt-4 text-lg font-bold">{card.title}</h3>
                <p className="mt-2 text-sm text-[var(--ink-muted)] leading-relaxed">{card.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Signature Orange Stats Strip (Figma bottom band) */}
      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 pb-12">
        <div className="rounded-2xl bg-[var(--brand)] text-white grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-white/25 overflow-hidden shadow-sm">
          {STATS.map((s) => (
            <div key={s.label} className="px-6 py-7 text-center">
              <div className="text-3xl sm:text-4xl font-bold tracking-tight">{s.value}</div>
              <div className="text-xs sm:text-sm font-medium text-white/90 mt-1">{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Dark Navy Footer */}
      <footer className="mt-auto bg-[var(--navy)] text-white/75 text-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-3">
          <div className="font-semibold text-white">
            Twiggy<span className="text-[var(--brand)]">.ai</span> — Safe AI Food Ordering with MCP
          </div>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-white transition">Log in</Link>
            <Link href="/signup" className="hover:text-white transition">Sign up</Link>
            <Link href="/chat" className="hover:text-white transition">Genie Chat</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
