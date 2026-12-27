'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';

interface OrderSnapshot {
  order_id: string;
  status: string;
  timeline: Array<{ status: string; at: string }>;
  eta_minutes: number;
}

const STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

const LABELS: Record<string, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export function OrderTracker({
  orderId,
  initialStatus,
  total,
  etaMinutes,
}: {
  orderId: string;
  initialStatus?: string;
  total?: number;
  etaMinutes?: number;
}) {
  const [snap, setSnap] = useState<OrderSnapshot>({
    order_id: orderId,
    status: initialStatus ?? 'PLACED',
    timeline: [],
    eta_minutes: etaMinutes ?? 0,
  });
  const [cancelling, setCancelling] = useState(false);
  const [cancelErr, setCancelErr] = useState<string | null>(null);

  useEffect(() => {
    const es = new EventSource(`/api/orders/${orderId}/events`);
    es.addEventListener('status', (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data) as OrderSnapshot;
        setSnap(data);
        if (data.status === 'DELIVERED' || data.status === 'CANCELLED') {
          es.close();
        }
      } catch {
        // ignore malformed chunk
      }
    });
    es.onerror = () => {
      es.close();
    };
    return () => {
      es.close();
    };
  }, [orderId]);

  async function handleCancel() {
    setCancelling(true);
    setCancelErr(null);
    try {
      const res = await fetch(`/api/orders/${orderId}/cancel`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCancelErr(data.message ?? 'Cannot cancel order.');
      } else {
        setSnap((prev) => ({
          ...prev,
          status: 'CANCELLED',
          timeline: [...prev.timeline, { status: 'CANCELLED', at: new Date().toISOString() }],
        }));
      }
    } finally {
      setCancelling(false);
    }
  }

  const isCancelled = snap.status === 'CANCELLED';
  const isDelivered = snap.status === 'DELIVERED';
  const canCancel = snap.status === 'PLACED' || snap.status === 'ACCEPTED';
  const activeIdx = STEPS.indexOf(snap.status);

  return (
    <div className="mt-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-xs">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {isCancelled ? (
            <XCircle className="h-4 w-4 text-[var(--danger)] shrink-0" />
          ) : isDelivered ? (
            <CheckCircle2 className="h-4 w-4 text-[var(--safe)] shrink-0" />
          ) : (
            <Clock className="h-4 w-4 text-[var(--brand)] shrink-0" />
          )}
          <div className="text-xs font-semibold truncate">
            Order #{orderId.slice(0, 8)} ·{' '}
            <span
              className={
                isCancelled
                  ? 'text-[var(--danger)]'
                  : isDelivered
                    ? 'text-[var(--safe)]'
                    : 'text-[var(--brand)]'
              }
            >
              {LABELS[snap.status] ?? snap.status}
            </span>
          </div>
        </div>
        <div className="text-xs text-[var(--ink-muted)] shrink-0">
          {total !== undefined ? `₹${total} · ` : ''}ETA ~{snap.eta_minutes}m
        </div>
      </div>

      {!isCancelled && (
        <div className="grid grid-cols-5 gap-1 mb-2.5">
          {STEPS.map((step, idx) => {
            const done = idx <= activeIdx;
            return (
              <div key={step} className="space-y-1">
                <div
                  className={`h-1.5 rounded-full transition-all ${
                    done ? 'bg-[var(--brand)]' : 'bg-[var(--surface-muted)]'
                  }`}
                />
                <div className="text-[10px] text-[var(--ink-muted)] truncate text-center">
                  {LABELS[step]}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {snap.timeline.length > 0 && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-[var(--ink-muted)]">
          {snap.timeline.map((ev, i) => (
            <span key={`${ev.status}-${i}`}>
              {LABELS[ev.status] ?? ev.status}{' '}
              {new Date(ev.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          ))}
        </div>
      )}

      {canCancel && (
        <div className="mt-2.5 flex items-center gap-2">
          <button
            type="button"
            disabled={cancelling}
            onClick={handleCancel}
            className="rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] px-2.5 py-1 text-xs font-medium transition cursor-pointer"
          >
            {cancelling ? 'Cancelling…' : 'Cancel order'}
          </button>
          {cancelErr && <span className="text-xs text-[var(--danger)]">{cancelErr}</span>}
        </div>
      )}
    </div>
  );
}
