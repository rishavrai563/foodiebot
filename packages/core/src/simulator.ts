import { sql } from 'drizzle-orm';
import { getSimSpeed, now } from './clock.js';
import type { Database } from './db/index.js';
import { orderEvents, orders } from './db/schema.js';
import { eq } from 'drizzle-orm';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  PLACED: 'ACCEPTED',
  ACCEPTED: 'PREPARING',
  PREPARING: 'OUT_FOR_DELIVERY',
  OUT_FOR_DELIVERY: 'DELIVERED',
};

export function getNextStatus(status: string): OrderStatus | null {
  return NEXT_STATUS[status as OrderStatus] ?? null;
}

/**
 * Duration (ms) spent in the given status before advancing to the next status.
 * Stage times: 1 min (PLACED->ACCEPTED), 2 min (ACCEPTED->PREPARING),
 * prepMinutes (PREPARING->OUT_FOR_DELIVERY), travelMinutes (OUT_FOR_DELIVERY->DELIVERED),
 * each divided by SIM_SPEED.
 */
export function getStageDurationMs(
  status: string,
  prepMinutes: number,
  travelMinutes: number,
  simSpeed: number = getSimSpeed(),
): number | null {
  const speed = simSpeed > 0 ? simSpeed : 10;
  switch (status) {
    case 'PLACED':
      return 60_000 / speed;
    case 'ACCEPTED':
      return 120_000 / speed;
    case 'PREPARING':
      return Math.max(1, prepMinutes) * 60_000 / speed;
    case 'OUT_FOR_DELIVERY':
      return Math.max(1, travelMinutes) * 60_000 / speed;
    default:
      return null;
  }
}

export async function processDueOrderTransitions(
  db: Database,
  options?: { at?: Date; limit?: number; simSpeed?: number },
): Promise<number> {
  const at = options?.at ?? now();
  const limit = options?.limit ?? 20;
  const simSpeed = options?.simSpeed ?? getSimSpeed();

  return db.transaction(async (tx) => {
    const dueRows = await tx.execute<{
      id: string;
      status: string;
      prep_minutes: number;
      travel_minutes: number;
    }>(sql`
      SELECT id, status, prep_minutes, travel_minutes
      FROM orders
      WHERE next_transition_at IS NOT NULL
        AND next_transition_at <= ${at}
        AND status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY')
      ORDER BY next_transition_at ASC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    `);

    let transitioned = 0;

    for (const row of dueRows.rows) {
      const nextStatus = getNextStatus(row.status);
      if (!nextStatus) continue;

      const nextDurationMs = getStageDurationMs(
        nextStatus,
        row.prep_minutes,
        row.travel_minutes,
        simSpeed,
      );
      const nextTransitionAt =
        nextDurationMs !== null ? new Date(at.getTime() + nextDurationMs) : null;

      await tx
        .update(orders)
        .set({
          status: nextStatus,
          nextTransitionAt,
        })
        .where(eq(orders.id, row.id));

      await tx.insert(orderEvents).values({
        orderId: row.id,
        status: nextStatus,
        at,
      });

      transitioned += 1;
    }

    return transitioned;
  });
}

export function startSimulatorWorker(
  db: Database,
  options?: { intervalMs?: number },
): { stop: () => void } {
  const intervalMs = options?.intervalMs ?? 2000;
  let stopped = false;
  let running = false;

  const timer = setInterval(() => {
    if (stopped || running) return;
    running = true;
    processDueOrderTransitions(db)
      .catch((err) => {
        console.error('Simulator worker tick failed:', err);
      })
      .finally(() => {
        running = false;
      });
  }, intervalMs);

  // Do not prevent process exit in CLI/test scripts
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return {
    stop: () => {
      stopped = true;
      clearInterval(timer);
    },
  };
}
