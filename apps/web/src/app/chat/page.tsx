'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Mic,
  MicOff,
  PlusCircle,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { CartDTO } from '@twiggy/core';
import { AppHeader } from '@/components/AppHeader';
import { CartPanel } from '@/components/CartPanel';
import { OrderTracker } from '@/components/OrderTracker';
import { ToolTrace } from '@/components/ToolTrace';
import type {
  ChatMessageRecord,
  GenieStreamEvent,
  PendingConfirmation,
  PlacedOrderSummary,
  ToolTraceEntry,
} from '@/lib/agent';

const EMPTY_CART: CartDTO = {
  restaurant: null,
  items: [],
  total: 0,
  eta_minutes: null,
  constraints: { excluded_allergens: [], max_total: null },
  warnings: [],
};

interface MeInfo {
  city: string;
  diet: string;
  allergens: string[];
  budget: number | null;
  address: string;
}

interface UsualOrder {
  restaurant_name: string;
  items: Array<{ name: string; quantity: number }>;
  total: number;
}

interface PastOrder {
  order_id: string;
  restaurant_name: string;
  status: string;
  total: number;
  eta_minutes: number;
  created_at: string;
  items: Array<{ dish_id: string; name: string; quantity: number; line_total: number }>;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function detectHinglish(text: string): boolean {
  return /\b(kya|hai|hain|kar|dein|do|chahiye|aapka|aapki|haan|nahi|nahin|batao|bataiye|mein|ke|ka|ki|liye|theek|thik|accha|achha|teekha|kam|zyada|order kar|place kar|bilkul)\b/i.test(
    text,
  );
}

function renderFormattedMessage(text: string) {
  // Safe React rendering for **bold** markdown without dangerouslySetInnerHTML
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="font-bold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

function speakText(text: string, lang: 'en-IN' | 'hi-IN') {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const clean = text
    .replace(/[*_`#>]/g, '')
    .replace(/[—–]/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return;
  const effectiveLang = lang === 'hi-IN' || detectHinglish(clean) ? 'hi-IN' : 'en-IN';
  const utter = new SpeechSynthesisUtterance(clean);
  utter.lang = effectiveLang;
  const voices = window.speechSynthesis.getVoices();
  const preferred =
    voices.find((v) => v.lang.toLowerCase() === effectiveLang.toLowerCase()) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(effectiveLang.slice(0, 2).toLowerCase()));
  if (preferred) utter.voice = preferred;
  utter.rate = 1.02;
  window.speechSynthesis.speak(utter);
}

export default function ChatPage() {
  const router = useRouter();
  const [me, setMe] = useState<MeInfo | null>(null);
  const [usual, setUsual] = useState<UsualOrder | null>(null);
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [cart, setCart] = useState<CartDTO>(EMPTY_CART);
  const [pending, setPending] = useState<PendingConfirmation | null>(null);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [liveText, setLiveText] = useState('');
  const [liveTools, setLiveTools] = useState<ToolTraceEntry[]>([]);
  const [liveOrder, setLiveOrder] = useState<PlacedOrderSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [sideTab, setSideTab] = useState<'cart' | 'orders'>('cart');
  const [orders, setOrders] = useState<PastOrder[]>([]);

  // Voice ordering (Web Speech API)
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [listening, setListening] = useState(false);
  const [voiceOut, setVoiceOut] = useState(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const voiceOutRef = useRef(false);
  const voiceLangRef = useRef<'en-IN' | 'hi-IN'>('en-IN');

  useEffect(() => {
    voiceOutRef.current = voiceOut;
  }, [voiceOut]);

  useEffect(() => {
    voiceLangRef.current = voiceLang;
  }, [voiceLang]);

  useEffect(() => {
    setVoiceSupported(getSpeechRecognitionCtor() !== null);
    setTtsSupported(typeof window !== 'undefined' && 'speechSynthesis' in window);
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, liveText, pending, streaming]);

  async function refreshOrders() {
    const res = await fetch('/api/orders');
    if (res.ok) {
      const data = await res.json();
      setOrders(data.orders ?? []);
    }
  }

  useEffect(() => {
    async function init() {
      const [meRes, chatRes, ordRes] = await Promise.all([
        fetch('/api/me'),
        fetch('/api/chat'),
        fetch('/api/orders'),
      ]);
      if (meRes.status === 401 || chatRes.status === 401) {
        router.push('/login');
        return;
      }
      if (meRes.ok) {
        const meData = await meRes.json();
        setMe(meData.user);
        setUsual(meData.usual_order ?? null);
      }
      if (chatRes.ok) {
        const chatData = await chatRes.json();
        setSessionId(chatData.sessionId);
        setMessages(chatData.messages ?? []);
        setPending(chatData.pending ?? null);
        setCart(chatData.cart ?? EMPTY_CART);
      }
      if (ordRes.ok) {
        const ordData = await ordRes.json();
        setOrders(ordData.orders ?? []);
      }
    }
    void init();
  }, [router]);

  function toggleVoiceInput() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = voiceLang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let finalTranscript = '';

    rec.onresult = (ev) => {
      let interim = '';
      for (let i = 0; i < ev.results.length; i++) {
        const res = ev.results[i];
        const text = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalTranscript += `${text} `;
        } else {
          interim += text;
        }
      }
      setInput(`${finalTranscript}${interim}`.trim());
    };

    rec.onerror = (ev) => {
      setListening(false);
      if (ev.error && ev.error !== 'no-speech' && ev.error !== 'aborted') {
        setError(`Voice input error: ${ev.error}`);
      }
    };

    rec.onend = () => {
      setListening(false);
      const spoken = finalTranscript.trim();
      if (spoken) {
        void sendTurn(spoken);
      }
    };

    recognitionRef.current = rec;
    setError(null);
    setListening(true);
    rec.start();
  }

  async function startNewChat() {
    if (streaming) return;
    const res = await fetch('/api/chat?new=1');
    if (res.ok) {
      const data = await res.json();
      setSessionId(data.sessionId);
      setMessages([]);
      setPending(null);
      setCart(data.cart ?? EMPTY_CART);
      setError(null);
    }
  }

  async function clearCart() {
    const res = await fetch('/api/cart', { method: 'DELETE' });
    if (res.ok) {
      setCart(await res.json());
      setPending(null);
    }
  }

  async function sendTurn(text: string, action?: 'confirm' | 'cancel') {
    if (streaming) return;
    const trimmed = text.trim();
    if (!trimmed && !action) return;

    setError(null);
    setStreaming(true);
    setLiveText('');
    setLiveTools([]);
    setLiveOrder(null);

    if (trimmed || action === 'confirm') {
      setMessages((prev) => [
        ...prev,
        {
          id: `temp-${Date.now()}`,
          role: 'user',
          content: trimmed || (action === 'confirm' ? 'Confirm order' : 'Cancel'),
          at: new Date().toISOString(),
        },
      ]);
    }
    if (!action) setInput('');

    let accumulatedText = '';
    const accumulatedTools: ToolTraceEntry[] = [];
    let accumulatedOrder: PlacedOrderSummary | null = null;

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          sessionId,
          ...(action ? { action } : {}),
        }),
      });

      if (res.status === 401) {
        router.push('/login');
        return;
      }
      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        setError(errData.message ?? 'Chat request failed.');
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const clean = line.trim();
          if (!clean) continue;
          const event = JSON.parse(clean) as GenieStreamEvent;
          switch (event.type) {
            case 'session':
              setSessionId(event.sessionId);
              break;
            case 'text':
              accumulatedText += event.delta;
              setLiveText(accumulatedText);
              break;
            case 'tool':
              accumulatedTools.push(event.entry);
              setLiveTools([...accumulatedTools]);
              break;
            case 'cart':
              setCart(event.cart);
              break;
            case 'pending':
              setPending(event.pending);
              break;
            case 'order':
              accumulatedOrder = event.order;
              setLiveOrder(event.order);
              void refreshOrders();
              break;
            case 'error':
              setError(event.message);
              break;
            case 'done':
              break;
          }
        }
      }

      if (accumulatedText || accumulatedTools.length > 0 || accumulatedOrder) {
        setMessages((prev) => [
          ...prev,
          {
            id: `asst-${Date.now()}`,
            role: 'assistant',
            content: accumulatedText,
            ...(accumulatedTools.length > 0 ? { tools: accumulatedTools } : {}),
            ...(accumulatedOrder ? { order: accumulatedOrder } : {}),
            at: new Date().toISOString(),
          },
        ]);
        if (voiceOutRef.current && accumulatedText) {
          speakText(accumulatedText, voiceLangRef.current);
        }
      }
    } catch {
      setError('Lost connection to Genie.');
    } finally {
      setLiveText('');
      setLiveTools([]);
      setLiveOrder(null);
      setStreaming(false);
    }
  }

  const starterPrompts = [
    ...(usual
      ? [`Order my usual from ${usual.restaurant_name}`]
      : []),
    'Order something spicy under ₹350 that arrives fast',
    'Kuch veg aur spicy batao 300 ke andar',
    'Show me top-rated dishes in my city',
    'Something nice',
  ];

  const cartItemCount = cart.items.reduce((sum, i) => sum + i.quantity, 0);

  return (
    <div className="min-h-screen h-screen flex flex-col overflow-hidden">
      <AppHeader userSummary={me} />

      <div className="flex-1 min-h-0 max-w-7xl w-full mx-auto px-3 sm:px-4 py-3 grid lg:grid-cols-[1fr_340px] gap-4">
        {/* Chat Column */}
        <section className="flex flex-col min-h-0 bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-[var(--navy)] text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--brand)] text-white">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <span>Genie Assistant</span>
              {me && (
                <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--safe)] text-white">
                  <ShieldCheck className="h-3 w-3" />
                  Guardrails active
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {ttsSupported && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !voiceOut;
                    setVoiceOut(next);
                    if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                      window.speechSynthesis.cancel();
                    }
                  }}
                  title={voiceOut ? 'Mute Genie voice' : 'Read replies aloud'}
                  className={`inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-full transition cursor-pointer ${
                    voiceOut
                      ? 'bg-[var(--brand)] text-white'
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {voiceOut ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                  <span className="hidden sm:inline">{voiceOut ? 'Voice on' : 'Voice'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={startNewChat}
                className="inline-flex items-center gap-1 text-xs font-medium text-white/85 hover:text-white px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 transition cursor-pointer"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                New chat
              </button>
              <button
                type="button"
                onClick={() => setMobileCartOpen(true)}
                className="lg:hidden inline-flex items-center gap-1 text-xs font-bold bg-[var(--safe)] text-white px-3 py-1.5 rounded-full cursor-pointer"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                Basket{cartItemCount > 0 ? ` (${cartItemCount})` : ''}
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-4">
            {messages.length === 0 && !streaming && (
              <div className="max-w-lg mx-auto py-8 text-center">
                <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] mb-3">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h2 className="text-lg font-bold">What are you craving today?</h2>
                <p className="text-sm text-[var(--ink-muted)] mt-1">
                  Tell Genie your spice preference, budget, or time limit. Every dish is filtered for your diet and allergens automatically.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {starterPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => sendTurn(p)}
                      className="rounded-full border border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--brand-soft)] hover:border-[var(--brand)]/40 hover:text-[var(--brand)] px-3.5 py-1.5 text-xs font-medium transition cursor-pointer"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div className={`max-w-[88%] sm:max-w-[78%]`}>
                  <div
                    className={`rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-[var(--brand)] text-white rounded-br-md'
                        : 'bg-[var(--bg)] border border-[var(--border)] text-[var(--ink)] rounded-bl-md'
                    }`}
                  >
                    {m.role === 'assistant' ? renderFormattedMessage(m.content) : m.content}
                  </div>
                  {m.tools && m.tools.length > 0 && <ToolTrace tools={m.tools} />}
                  {m.order && (
                    <OrderTracker
                      orderId={m.order.order_id}
                      initialStatus={m.order.status}
                      total={m.order.total}
                      etaMinutes={m.order.eta_minutes}
                    />
                  )}
                </div>
              </div>
            ))}

            {streaming && (
              <div className="flex justify-start">
                <div className="max-w-[88%] sm:max-w-[78%]">
                  <div className="rounded-2xl rounded-bl-md px-4 py-2.5 text-sm bg-[var(--bg)] border border-[var(--border)] whitespace-pre-wrap leading-relaxed">
                    {liveText ? (
                      renderFormattedMessage(liveText)
                    ) : (
                      <span className="text-[var(--ink-muted)] animate-pulse">Thinking…</span>
                    )}
                  </div>
                  {liveTools.length > 0 && <ToolTrace tools={liveTools} />}
                  {liveOrder && (
                    <OrderTracker
                      orderId={liveOrder.order_id}
                      initialStatus={liveOrder.status}
                      total={liveOrder.total}
                      etaMinutes={liveOrder.eta_minutes}
                    />
                  )}
                </div>
              </div>
            )}

            {/* Confirmation Card */}
            {pending && !streaming && (
              <div className="rounded-2xl border-2 border-[var(--brand)]/50 bg-[var(--brand-soft)]/50 p-4 max-w-lg">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="font-bold text-sm text-[var(--ink)]">
                    {pending.stage === 'AWAITING_EXTRA'
                      ? 'Second confirmation required'
                      : 'Confirm your order'}
                  </div>
                  <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                    Expires {new Date(pending.expires_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>

                {(pending.needs_high_value_confirmation || pending.needs_over_budget_confirmation) && (
                  <div className="mb-3 rounded-xl bg-[var(--warn-soft)] border border-amber-300 p-2.5 text-xs text-[var(--warn)] flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      {pending.needs_high_value_confirmation && (
                        <div>High-value order: total ₹{pending.cart.total} is above ₹2,000.</div>
                      )}
                      {pending.needs_over_budget_confirmation && me?.budget && (
                        <div>Over budget: total ₹{pending.cart.total} exceeds your default budget of ₹{me.budget}.</div>
                      )}
                    </div>
                  </div>
                )}

                <div className="text-xs space-y-1 mb-3 bg-white rounded-xl border border-[var(--border)] p-3">
                  <div className="font-semibold text-[var(--ink)] mb-1">
                    {pending.cart.restaurant?.name}
                  </div>
                  {pending.cart.items.map((item) => (
                    <div key={item.dish_id} className="flex justify-between gap-2">
                      <span>
                        {item.quantity}× {item.name}
                      </span>
                      <span className="font-medium">₹{item.line_total}</span>
                    </div>
                  ))}
                  <div className="pt-1.5 mt-1.5 border-t border-[var(--border)] flex justify-between font-bold text-sm">
                    <span>Total (ETA ~{pending.cart.eta_minutes}m)</span>
                    <span>₹{pending.cart.total}</span>
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)] pt-1">
                    Deliver to: {pending.delivery_address}
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => sendTurn('Confirm order', 'confirm')}
                    className="flex-1 rounded-full bg-[var(--safe)] hover:bg-[var(--safe-hover)] text-white font-bold py-2.5 text-sm transition cursor-pointer"
                  >
                    {pending.stage === 'AWAITING_EXTRA' ? 'Yes, place anyway' : 'Confirm & Place'}
                  </button>
                  <button
                    type="button"
                    onClick={() => sendTurn('Cancel', 'cancel')}
                    className="rounded-full border border-[var(--border)] bg-white hover:bg-[var(--surface-muted)] px-5 py-2.5 text-sm font-medium transition cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-[var(--danger-soft)] border border-red-200 px-3.5 py-2.5 text-sm text-[var(--danger)]">
                {error}
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendTurn(input);
            }}
            className="p-3 border-t border-[var(--border)] bg-[var(--surface)] flex items-center gap-2"
          >
            {voiceSupported && (
              <>
                <button
                  type="button"
                  onClick={() => setVoiceLang((l) => (l === 'en-IN' ? 'hi-IN' : 'en-IN'))}
                  title="Switch voice language (English India / Hindi)"
                  className="hidden sm:inline-flex h-10 px-2 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--surface-muted)] text-[11px] font-semibold text-[var(--ink-muted)] cursor-pointer shrink-0"
                >
                  {voiceLang === 'en-IN' ? 'EN' : 'HI'}
                </button>
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  disabled={streaming}
                  title={listening ? 'Stop listening' : 'Speak your order'}
                  aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition cursor-pointer shrink-0 ${
                    listening
                      ? 'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)] animate-pulse'
                      : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
              </>
            )}
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={streaming}
              placeholder={
                listening
                  ? `Listening (${voiceLang === 'en-IN' ? 'English' : 'Hindi/Hinglish'})…`
                  : pending
                    ? 'Reply "yes"/"haan" to confirm, or ask to edit'
                    : 'Ask Genie in English or Hinglish…'
              }
              className="flex-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/40"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-50 text-white transition cursor-pointer shrink-0 shadow-xs"
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>

        {/* Desktop Sidebar: Cart / Orders */}
        <aside className="hidden lg:flex flex-col min-h-0 overflow-y-auto space-y-3">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[var(--surface)] border border-[var(--border)]">
            <button
              type="button"
              onClick={() => setSideTab('cart')}
              className={`rounded-xl py-1.5 text-xs font-semibold transition cursor-pointer ${
                sideTab === 'cart'
                  ? 'bg-[var(--brand)] text-white'
                  : 'text-[var(--ink-muted)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              Cart{cartItemCount > 0 ? ` (${cartItemCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                setSideTab('orders');
                void refreshOrders();
              }}
              className={`rounded-xl py-1.5 text-xs font-semibold transition cursor-pointer ${
                sideTab === 'orders'
                  ? 'bg-[var(--brand)] text-white'
                  : 'text-[var(--ink-muted)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              Orders{orders.length > 0 ? ` (${orders.length})` : ''}
            </button>
          </div>

          {sideTab === 'cart' ? (
            <CartPanel
              cart={cart}
              onCartUpdate={(next) => {
                setCart(next);
                setPending(null);
              }}
              onClear={clearCart}
              onRequestPreview={() => sendTurn('Please preview my order so I can confirm.')}
              busy={streaming}
            />
          ) : (
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-4 shadow-sm space-y-3">
              <div className="font-bold text-sm pb-2 border-b border-[var(--border)]">
                Recent Orders
              </div>
              {orders.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--ink-muted)]">
                  No orders yet.
                </div>
              ) : (
                orders.slice(0, 6).map((o) => (
                  <div key={o.order_id} className="space-y-1">
                    <div className="text-xs font-semibold text-[var(--ink)]">
                      {o.restaurant_name} · ₹{o.total}
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)]">
                      {o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                    </div>
                    <OrderTracker
                      orderId={o.order_id}
                      initialStatus={o.status}
                      total={o.total}
                      etaMinutes={o.eta_minutes}
                    />
                  </div>
                ))
              )}
            </div>
          )}
        </aside>
      </div>

      {/* Mobile Cart Drawer */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex justify-end bg-black/30">
          <div className="w-full max-w-sm bg-[var(--bg)] h-full p-4 overflow-y-auto flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm">Your Cart</span>
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--surface-muted)] cursor-pointer"
                aria-label="Close cart"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <CartPanel
              cart={cart}
              onCartUpdate={(next) => {
                setCart(next);
                setPending(null);
              }}
              onClear={clearCart}
              onRequestPreview={() => {
                setMobileCartOpen(false);
                void sendTurn('Please preview my order so I can confirm.');
              }}
              busy={streaming}
            />
          </div>
        </div>
      )}
    </div>
  );
}
