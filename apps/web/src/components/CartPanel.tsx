'use client';

import { Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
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

  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-4 shadow-sm flex flex-col">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
        <div className="flex items-center gap-2 font-bold text-sm">
          <ShoppingBag className="h-4 w-4 text-[var(--brand)]" />
          <span>Live Cart</span>
          {cart.items.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-[var(--brand-soft)] text-[var(--brand)] text-xs font-semibold">
              {cart.items.reduce((sum, i) => sum + i.quantity, 0)}
            </span>
          )}
        </div>
        {cart.items.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 text-xs text-[var(--ink-muted)] hover:text-[var(--danger)] transition cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>

      {cart.items.length === 0 ? (
        <div className="py-10 text-center text-sm text-[var(--ink-muted)]">
          Your cart is empty.
          <div className="text-xs mt-1">Ask Genie for a dish to get started.</div>
        </div>
      ) : (
        <>
          <div className="pt-3 pb-2 text-xs font-semibold text-[var(--ink-muted)] uppercase tracking-wide">
            {cart.restaurant?.name}
          </div>

          <div className="space-y-2.5">
            {cart.items.map((item) => (
              <div
                key={item.dish_id}
                className="rounded-2xl bg-[var(--bg)] border border-[var(--border)] p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-medium leading-snug">{item.name}</div>
                    <div className="text-[11px] text-[var(--ink-muted)] mt-0.5 flex flex-wrap gap-x-2">
                      <span>₹{item.price}</span>
                      <span className="capitalize">{item.veg_type}</span>
                      <span>Spice {item.spice_level}/5</span>
                    </div>
                  </div>
                  <div className="text-sm font-semibold shrink-0">₹{item.line_total}</div>
                </div>

                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => adjustQty(item.dish_id, item.quantity - 1)}
                    className="h-6 w-6 rounded-lg border border-[var(--border)] bg-white flex items-center justify-center hover:bg-[var(--surface-muted)] cursor-pointer"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="text-xs font-semibold w-4 text-center">{item.quantity}</span>
                  <button
                    type="button"
                    onClick={() => adjustQty(item.dish_id, item.quantity + 1)}
                    className="h-6 w-6 rounded-lg border border-[var(--border)] bg-white flex items-center justify-center hover:bg-[var(--surface-muted)] cursor-pointer"
                    aria-label="Increase quantity"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {(cart.constraints.excluded_allergens.length > 0 || cart.constraints.max_total !== null) && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {cart.constraints.excluded_allergens.map((a) => (
                <span
                  key={a}
                  className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[var(--danger-soft)] text-[var(--danger)]"
                >
                  No {a}
                </span>
              ))}
              {cart.constraints.max_total !== null && (
                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[var(--warn-soft)] text-[var(--warn)]">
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

          <div className="mt-4 pt-3 border-t border-[var(--border)] space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--ink-muted)]">Estimated ETA</span>
              <span className="font-medium">~{cart.eta_minutes} min</span>
            </div>
            <div className="flex justify-between text-base font-bold">
              <span>Total</span>
              <span>₹{cart.total}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onRequestPreview}
            className="mt-3 w-full rounded-xl bg-[var(--brand)] hover:bg-[var(--brand-hover)] disabled:opacity-60 text-white font-semibold py-2.5 text-sm transition cursor-pointer"
          >
            Preview &amp; Checkout
          </button>
        </>
      )}
    </div>
  );
}
