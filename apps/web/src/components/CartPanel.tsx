'use client';

import { CheckCircle2, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import type { CartDTO } from '@twiggy/core';

export function CartPanel({
  cart,
  onCartUpdate,
  onClear,
  onRequestPreview,
  busy,
}: {
  cart: CartDTO;
  onCartUpdate: (next: CartDTO) => void;
  onClear: () => void;
  onRequestPreview: () => void;
  busy?: boolean;
}) {
  async function adjustQty(dishId: string, nextQty: number) {
    const res = await fetch('/api/cart', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dish_id: dishId, mode: 'set', quantity: nextQty }),
    });
    if (res.ok) {
      const updated = (await res.json()) as CartDTO;
      onCartUpdate(updated);
    }
  }

  const totalCount = cart.items.reduce((sum, i) => sum + i.quantity, 0);

  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-sm flex flex-col">
      {/* Emerald Basket Header (Figma Order.uk Basket bar) */}
      <div className="bg-[var(--safe)] text-white px-4 py-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-sm">
          <ShoppingBag className="h-4 w-4" />
          <span>My Basket</span>
          {totalCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-white text-[var(--safe)] text-xs font-bold">
              {totalCount}
            </span>
          )}
        </div>
        {cart.items.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 text-xs font-medium text-white/85 hover:text-white transition cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>

      <div className="p-4 flex flex-col">
        {cart.items.length === 0 ? (
          <div className="py-10 text-center text-sm text-[var(--ink-muted)]">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--ink-muted)] mb-2">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <div className="font-semibold text-[var(--navy)]">Your basket is empty</div>
            <div className="text-xs mt-1">Ask Genie for a dish to get started.</div>
          </div>
        ) : (
          <>
            <div className="pb-2.5 text-xs font-bold text-[var(--navy)] uppercase tracking-wide flex items-center justify-between">
              <span className="truncate">{cart.restaurant?.name}</span>
              <span className="text-[11px] font-semibold text-[var(--safe)]">Safe ✓</span>
            </div>

            <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
              {cart.items.map((item) => (
                <div key={item.dish_id} className="py-3 flex items-start gap-2.5">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--brand)] text-white text-xs font-bold shrink-0 mt-0.5">
                    {item.quantity}x
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-semibold text-[var(--navy)] leading-snug">{item.name}</div>
                      <div className="text-sm font-bold text-[var(--safe)] shrink-0">₹{item.line_total}</div>
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)] mt-0.5 flex flex-wrap gap-x-2">
                      <span>₹{item.price} each</span>
                      <span className="capitalize">{item.veg_type}</span>
                      <span>Spice {item.spice_level}/5</span>
                    </div>
                    <div className="mt-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => adjustQty(item.dish_id, item.quantity - 1)}
                        className="h-6 w-6 rounded-full border border-[var(--border)] bg-[var(--bg)] flex items-center justify-center hover:bg-[var(--surface-muted)] cursor-pointer"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="text-xs font-semibold w-4 text-center">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => adjustQty(item.dish_id, item.quantity + 1)}
                        className="h-6 w-6 rounded-full border border-[var(--border)] bg-[var(--bg)] flex items-center justify-center hover:bg-[var(--surface-muted)] cursor-pointer"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {(cart.constraints.excluded_allergens.length > 0 || cart.constraints.max_total !== null) && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {cart.constraints.excluded_allergens.map((a) => (
                  <span
                    key={a}
                    className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--danger-soft)] text-[var(--danger)]"
                  >
                    No {a}
                  </span>
                ))}
                {cart.constraints.max_total !== null && (
                  <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
                    Cap ₹{cart.constraints.max_total}
                  </span>
                )}
              </div>
            )}

            {cart.warnings.length > 0 && (
              <div className="mt-3 rounded-xl bg-[var(--warn-soft)] border border-amber-200 p-2.5 text-xs text-[var(--warn)] space-y-1">
                {cart.warnings.map((w, i) => (
                  <div key={i}>{w}</div>
                ))}
              </div>
            )}

            <div className="mt-3.5 rounded-xl bg-[var(--brand)] text-white px-4 py-3 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-medium text-white/85">Total to pay</div>
                <div className="text-xl font-bold leading-tight">₹{cart.total}</div>
              </div>
              <div className="text-right text-[11px] font-medium text-white/90">
                <div>Est. ETA</div>
                <div className="font-bold text-sm">~{cart.eta_minutes} min</div>
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={onRequestPreview}
              className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-full bg-[var(--safe)] hover:bg-[var(--safe-hover)] disabled:opacity-60 text-white font-bold py-3 text-sm transition cursor-pointer shadow-xs"
            >
              <CheckCircle2 className="h-4 w-4" />
              Checkout Preview
            </button>
          </>
        )}
      </div>
    </div>
  );
}
