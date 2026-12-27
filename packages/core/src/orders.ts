import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { sha256 } from './auth';
import { buildCartView, getOrCreateCart } from './cart';
import { getHighValueThreshold, getSimSpeed, isRestaurantOpen, now } from './clock';
import type { Database } from './db/index';
import {
  cartItems,
  carts,
  confirmations,
  dishes,
  orderEvents,
  orderItems,
  orders,
  restaurants,
  users,
  type UserRow,
} from './db/schema';
import { TwiggyError } from './errors';
import { checkDish } from './rules';
import type { PlaceOrderInput } from './schemas';

const CONFIRMATION_TTL_MS = 5 * 60 * 1000;

export async function previewOrder(db: Database, user: UserRow) {
  const at = now();
  const cart = await getOrCreateCart(db, user.id);
  const { dto, restaurantRow } = await buildCartView(db, user, cart, { at });

  if (dto.items.length === 0 || !restaurantRow) {
    throw new TwiggyError('CART_EMPTY', 'Your cart is empty. Add a dish before previewing.', {
      hint: 'Use add_to_cart first.',
    });
  }

  if (restaurantRow.city !== user.city) {
    throw new TwiggyError(
      'NOT_IN_YOUR_CITY',
      `Restaurant "${restaurantRow.name}" is outside your city (${user.city}).`,
    );
  }

  if (!isRestaurantOpen(restaurantRow, at)) {
    throw new TwiggyError(
      'RESTAURANT_CLOSED',
      `"${restaurantRow.name}" is currently closed and cannot take orders.`,
    );
  }

  // Re-verify every item against current safety rules
  const itemRows = await db
    .select()
    .from(dishes)
    .where(inArray(dishes.id, dto.items.map((i) => i.dish_id)));
  for (const dish of itemRows) {
    const check = checkDish(
      dish,
      restaurantRow,
      user,
      { excludedAllergens: cart.excludedAllergens },
      { at, checkOpen: true },
    );
    if (!check.allowed) {
      const first = check.violations[0];
      throw new TwiggyError(first.code, first.message, { hint: first.hint });
    }
  }

  if (cart.maxTotal !== null && dto.total > cart.maxTotal) {
    throw new TwiggyError(
      'BUDGET_EXCEEDED',
      `Cart total ₹${dto.total} exceeds your explicit budget cap of ₹${cart.maxTotal}.`,
    );
  }

  const highValueThreshold = getHighValueThreshold();
  const needsHighValue = dto.total > highValueThreshold;
  const needsOverBudget = user.budget !== null && dto.total > user.budget;

  // 128-bit random confirmation id (store only its SHA-256 hash)
  const confirmationId = crypto.randomBytes(16).toString('hex');
  const idHash = sha256(confirmationId);
  const expiresAt = new Date(at.getTime() + CONFIRMATION_TTL_MS);

  await db.insert(confirmations).values({
    idHash,
    userId: user.id,
    cartId: cart.id,
    cartVersion: cart.version,
    profileVersion: user.profileVersion,
    total: dto.total,
    expiresAt,
  });

  const extraPrompts: string[] = [];
  if (needsHighValue) {
    extraPrompts.push(
      `This order is ₹${dto.total}, which is above ₹${highValueThreshold}; ask separately for high-value confirmation before setting confirm_high_value: true.`,
    );
  }
  if (needsOverBudget) {
    extraPrompts.push(
      `This order is ₹${dto.total}, which exceeds the user's default budget of ₹${user.budget}; ask separately before setting confirm_over_budget: true.`,
    );
  }

  const instruction = [
    'Show the full preview (items, total, ETA, and delivery address) to the user and get an explicit yes before calling place_order.',
    ...extraPrompts,
  ].join(' ');

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt.toISOString(),
    cart: dto,
    delivery_address: user.address,
    needs_high_value_confirmation: needsHighValue,
    needs_over_budget_confirmation: needsOverBudget,
    instruction,
  };
}

export async function placeOrder(db: Database, user: UserRow, input: PlaceOrderInput) {
  const confirmationId = input.confirmation_id?.trim();
  if (!confirmationId) {
    throw new TwiggyError(
      'CONFIRMATION_REQUIRED',
      'A valid confirmation_id from preview_order is required to place an order.',
    );
  }

  const at = now();
  const idHash = sha256(confirmationId);
  const highValueThreshold = getHighValueThreshold();
  const simSpeed = getSimSpeed();

  const txResult = await db.transaction(async (tx): Promise<
    | { ok: true; data: { order_id: string; status: string; total: number; eta_minutes: number } }
    | { ok: false; error: TwiggyError }
  > => {
    // Lock confirmation row so concurrent place_order calls serialize cleanly
    const [conf] = await tx
      .select()
      .from(confirmations)
      .where(eq(confirmations.idHash, idHash))
      .for('update');

    if (!conf || conf.userId !== user.id) {
      throw new TwiggyError(
        'CONFIRMATION_REQUIRED',
        'Invalid or unknown confirmation_id. Call preview_order first.',
      );
    }

    if (conf.usedAt !== null) {
      throw new TwiggyError(
        'CONFIRMATION_USED',
        'This confirmation_id has already been used.',
      );
    }

    if (conf.expiresAt.getTime() <= at.getTime()) {
      throw new TwiggyError(
        'CONFIRMATION_EXPIRED',
        'This confirmation_id has expired. Call preview_order again.',
      );
    }

    // Reload user & lock cart to detect staleness and re-run every rule
    const [freshUser] = await tx
      .select()
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.id, conf.cartId))
      .for('update');

    if (!freshUser || !cart || cart.userId !== user.id) {
      throw new TwiggyError('CONFIRMATION_STALE', 'Cart or user changed since preview.');
    }

    if (
      cart.version !== conf.cartVersion ||
      freshUser.profileVersion !== conf.profileVersion
    ) {
      throw new TwiggyError(
        'CONFIRMATION_STALE',
        'Your cart or profile changed after preview_order. Call preview_order again.',
      );
    }

    const { dto, maxPrepMinutes, travelMinutes, restaurantRow } = await buildCartView(
      tx,
      freshUser,
      cart,
      { at },
    );

    if (dto.items.length === 0 || !restaurantRow) {
      throw new TwiggyError('CART_EMPTY', 'Your cart is empty.');
    }

    if (dto.total !== conf.total) {
      throw new TwiggyError(
        'CONFIRMATION_STALE',
        'Order total changed after preview_order. Call preview_order again.',
      );
    }

    if (restaurantRow.city !== freshUser.city) {
      throw new TwiggyError(
        'NOT_IN_YOUR_CITY',
        `Restaurant "${restaurantRow.name}" is outside your city (${freshUser.city}).`,
      );
    }

    if (!isRestaurantOpen(restaurantRow, at)) {
      throw new TwiggyError(
        'RESTAURANT_CLOSED',
        `"${restaurantRow.name}" is currently closed and cannot take orders.`,
      );
    }

    // Re-run all dish safety checks
    const dishRows = await tx
      .select()
      .from(dishes)
      .where(inArray(dishes.id, dto.items.map((i) => i.dish_id)));
    for (const dish of dishRows) {
      const check = checkDish(
        dish,
        restaurantRow,
        freshUser,
        { excludedAllergens: cart.excludedAllergens },
        { at, checkOpen: true },
      );
      if (!check.allowed) {
        const first = check.violations[0];
        throw new TwiggyError(first.code, first.message, { hint: first.hint });
      }
    }

    if (cart.maxTotal !== null && dto.total > cart.maxTotal) {
      throw new TwiggyError(
        'BUDGET_EXCEEDED',
        `Order total ₹${dto.total} exceeds your explicit budget cap of ₹${cart.maxTotal}.`,
      );
    }

    // First call requiring high-value or over-budget confirmation MUST record ALL required
    // challenge timestamps and return *_CONFIRMATION_REQUIRED even if flags are already passed.
    const needsHighValue = dto.total > highValueThreshold;
    const needsOverBudget = freshUser.budget !== null && dto.total > freshUser.budget;
    const missingHighValueChallenge = needsHighValue && !conf.highValueChallengedAt;
    const missingOverBudgetChallenge = needsOverBudget && !conf.overBudgetChallengedAt;

    if (missingHighValueChallenge || missingOverBudgetChallenge) {
      await tx
        .update(confirmations)
        .set({
          ...(missingHighValueChallenge ? { highValueChallengedAt: at } : {}),
          ...(missingOverBudgetChallenge ? { overBudgetChallengedAt: at } : {}),
        })
        .where(eq(confirmations.idHash, idHash));

      if (needsHighValue) {
        return {
          ok: false,
          error: new TwiggyError(
            'HIGH_VALUE_CONFIRMATION_REQUIRED',
            `Order total ₹${dto.total} exceeds ₹${highValueThreshold}${
              needsOverBudget ? ` and your default budget of ₹${freshUser.budget}` : ''
            }. Ask the user for explicit confirmation and call place_order again with the matching flag(s).`,
          ),
        };
      }

      return {
        ok: false,
        error: new TwiggyError(
          'OVER_BUDGET_CONFIRMATION_REQUIRED',
          `Order total ₹${dto.total} exceeds your default budget of ₹${freshUser.budget}. Ask the user for explicit confirmation and call place_order again with confirm_over_budget: true.`,
        ),
      };
    }

    if (needsHighValue && !input.confirm_high_value) {
      return {
        ok: false,
        error: new TwiggyError(
          'HIGH_VALUE_CONFIRMATION_REQUIRED',
          `Order total ₹${dto.total} exceeds ₹${highValueThreshold}. Pass confirm_high_value: true after explicit confirmation.`,
        ),
      };
    }

    if (needsOverBudget && !input.confirm_over_budget) {
      return {
        ok: false,
        error: new TwiggyError(
          'OVER_BUDGET_CONFIRMATION_REQUIRED',
          `Order total ₹${dto.total} exceeds your default budget of ₹${freshUser.budget}. Pass confirm_over_budget: true after explicit confirmation.`,
        ),
      };
    }

    const orderId = crypto.randomUUID();
    const etaMinutes = dto.eta_minutes ?? maxPrepMinutes + travelMinutes + 5;
    // First transition PLACED -> ACCEPTED after 1 min / SIM_SPEED
    const nextTransitionAt = new Date(at.getTime() + 60_000 / simSpeed);

    await tx.insert(orders).values({
      id: orderId,
      userId: freshUser.id,
      restaurantId: restaurantRow.id,
      status: 'PLACED',
      total: dto.total,
      deliveryAddress: freshUser.address,
      deliveryLat: freshUser.lat,
      deliveryLng: freshUser.lng,
      etaMinutes,
      prepMinutes: maxPrepMinutes,
      travelMinutes,
      nextTransitionAt,
      createdAt: at,
    });

    await tx.insert(orderItems).values(
      dto.items.map((item) => ({
        orderId,
        dishId: item.dish_id,
        name: item.name,
        unitPrice: item.price,
        quantity: item.quantity,
      })),
    );

    await tx.insert(orderEvents).values({
      orderId,
      status: 'PLACED',
      at,
    });

    await tx
      .update(confirmations)
      .set({ usedAt: at, orderId })
      .where(eq(confirmations.idHash, idHash));

    // Empty cart and clear its constraints
    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx
      .update(carts)
      .set({
        restaurantId: null,
        excludedAllergens: [],
        maxTotal: null,
        version: cart.version + 1,
        updatedAt: at,
      })
      .where(eq(carts.id, cart.id));

    return {
      ok: true,
      data: {
        order_id: orderId,
        status: 'PLACED',
        total: dto.total,
        eta_minutes: etaMinutes,
      },
    };
  });

  if (!txResult.ok) {
    throw txResult.error;
  }
  return txResult.data;
}

export async function trackOrder(db: Database, user: UserRow, orderId: string) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
    .limit(1);

  if (!order) {
    throw new TwiggyError('NOT_FOUND', `Order "${orderId}" was not found.`);
  }

  const events = await db
    .select({ status: orderEvents.status, at: orderEvents.at })
    .from(orderEvents)
    .where(eq(orderEvents.orderId, order.id))
    .orderBy(asc(orderEvents.id));

  return {
    order_id: order.id,
    status: order.status,
    timeline: events.map((e) => ({ status: e.status, at: e.at.toISOString() })),
    eta_minutes: order.etaMinutes,
  };
}

export async function cancelOrder(db: Database, user: UserRow, orderId: string) {
  const at = now();
  return db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
      .for('update');

    if (!order) {
      throw new TwiggyError('NOT_FOUND', `Order "${orderId}" was not found.`);
    }

    if (order.status !== 'PLACED' && order.status !== 'ACCEPTED') {
      throw new TwiggyError(
        'TOO_LATE_TO_CANCEL',
        `Order is already ${order.status} and can no longer be cancelled.`,
      );
    }

    await tx
      .update(orders)
      .set({ status: 'CANCELLED', nextTransitionAt: null })
      .where(eq(orders.id, order.id));

    await tx.insert(orderEvents).values({
      orderId: order.id,
      status: 'CANCELLED',
      at,
    });

    return {
      order_id: order.id,
      status: 'CANCELLED',
    };
  });
}

export async function listOrders(db: Database, user: UserRow) {
  const rows = await db
    .select({
      order: orders,
      restaurantName: restaurants.name,
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(eq(orders.userId, user.id))
    .orderBy(desc(orders.createdAt))
    .limit(50);

  if (rows.length === 0) return [];

  const orderIds = rows.map((r) => r.order.id);
  const items = await db
    .select()
    .from(orderItems)
    .where(inArray(orderItems.orderId, orderIds));

  const itemsByOrder = new Map<string, (typeof orderItems.$inferSelect)[]>();
  for (const item of items) {
    const arr = itemsByOrder.get(item.orderId) ?? [];
    arr.push(item);
    itemsByOrder.set(item.orderId, arr);
  }

  return rows.map(({ order, restaurantName }) => ({
    order_id: order.id,
    restaurant_id: order.restaurantId,
    restaurant_name: restaurantName,
    status: order.status,
    total: order.total,
    delivery_address: order.deliveryAddress,
    eta_minutes: order.etaMinutes,
    created_at: order.createdAt.toISOString(),
    items: (itemsByOrder.get(order.id) ?? []).map((i) => ({
      dish_id: i.dishId,
      name: i.name,
      unit_price: i.unitPrice,
      quantity: i.quantity,
      line_total: i.unitPrice * i.quantity,
    })),
  }));
}

/**
 * Preference memory helper (G2): finds the user's most recent non-cancelled order
 * so Genie can suggest "your usual" without adding a new MCP tool.
 */
export async function getUsualOrderSummary(db: Database, user: UserRow) {
  const all = await listOrders(db, user);
  const eligible = all.filter((o) => o.status !== 'CANCELLED' && o.items.length > 0);
  if (eligible.length === 0) return null;

  const counts = new Map<string, { count: number; latest: (typeof eligible)[number] }>();
  for (const order of eligible) {
    const sig =
      order.restaurant_id +
      ':' +
      order.items
        .map((i) => `${i.dish_id}x${i.quantity}`)
        .sort()
        .join(',');
    const prev = counts.get(sig);
    if (prev) {
      prev.count += 1;
    } else {
      counts.set(sig, { count: 1, latest: order });
    }
  }

  const best = Array.from(counts.values()).sort(
    (a, b) =>
      b.count - a.count ||
      new Date(b.latest.created_at).getTime() - new Date(a.latest.created_at).getTime(),
  )[0];

  if (!best) return null;
  return {
    restaurant_id: best.latest.restaurant_id,
    restaurant_name: best.latest.restaurant_name,
    items: best.latest.items.map((i) => ({
      dish_id: i.dish_id,
      name: i.name,
      quantity: i.quantity,
      unit_price: i.unit_price,
    })),
    total: best.latest.total,
    order_count: best.count,
  };
}
