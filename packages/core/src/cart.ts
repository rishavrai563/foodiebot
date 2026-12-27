import crypto from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { isRestaurantOpen, now } from './clock';
import type { Database } from './db/index';
import {
  cartItems,
  carts,
  dishes,
  restaurants,
  type CartRow,
  type UserRow,
} from './db/schema';
import { TwiggyError } from './errors';
import { computeDistanceEta } from './geo';
import { checkDish, normalizeAllergenList } from './rules';
import type { AddToCartInput, CartDTO } from './schemas';

export type DbOrTx = Pick<Database, 'select' | 'insert' | 'update' | 'delete'>;

export async function getOrCreateCart(db: DbOrTx, userId: string): Promise<CartRow> {
  const existing = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  if (existing[0]) return existing[0];

  const [created] = await db
    .insert(carts)
    .values({
      id: crypto.randomUUID(),
      userId,
      restaurantId: null,
      version: 1,
      excludedAllergens: [],
      maxTotal: null,
    })
    .onConflictDoNothing({ target: carts.userId })
    .returning();

  if (created) return created;

  const [reloaded] = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  return reloaded;
}

export async function buildCartView(
  db: DbOrTx,
  user: UserRow,
  cart: CartRow,
  options?: { at?: Date },
): Promise<{
  dto: CartDTO;
  maxPrepMinutes: number;
  travelMinutes: number;
  restaurantRow: {
    id: string;
    name: string;
    city: string;
    lat: number;
    lng: number;
    isOpen: boolean;
    openMin: number;
    closeMin: number;
  } | null;
}> {
  const at = options?.at ?? now();
  const rows = await db
    .select({
      quantity: cartItems.quantity,
      dish: dishes,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  if (rows.length === 0 || !cart.restaurantId) {
    return {
      dto: {
        restaurant: null,
        items: [],
        total: 0,
        eta_minutes: null,
        constraints: {
          excluded_allergens: cart.excludedAllergens,
          max_total: cart.maxTotal,
        },
        warnings: [],
      },
      maxPrepMinutes: 0,
      travelMinutes: 0,
      restaurantRow: null,
    };
  }

  const [rest] = await db
    .select({
      id: restaurants.id,
      name: restaurants.name,
      city: restaurants.city,
      lat: restaurants.lat,
      lng: restaurants.lng,
      isOpen: restaurants.isOpen,
      openMin: restaurants.openMin,
      closeMin: restaurants.closeMin,
    })
    .from(restaurants)
    .where(eq(restaurants.id, cart.restaurantId))
    .limit(1);

  if (!rest) {
    throw new TwiggyError('NOT_FOUND', 'Restaurant for current cart not found.');
  }

  const warningsSet = new Set<string>();
  let total = 0;
  let maxPrepMinutes = 0;
  let travelMinutes = 0;

  const items = rows.map(({ dish, quantity }) => {
    const check = checkDish(
      dish,
      rest,
      user,
      { excludedAllergens: cart.excludedAllergens },
      { at, checkOpen: true },
    );
    for (const w of check.warnings) warningsSet.add(w);
    if (!check.allowed) {
      for (const v of check.violations) {
        warningsSet.add(v.message);
      }
    }

    const eta = computeDistanceEta(
      dish.prepMinutes,
      rest.lat,
      rest.lng,
      user.lat,
      user.lng,
    );
    travelMinutes = eta.travelMinutes;
    if (dish.prepMinutes > maxPrepMinutes) {
      maxPrepMinutes = dish.prepMinutes;
    }

    const lineTotal = dish.price * quantity;
    total += lineTotal;

    return {
      dish_id: dish.id,
      name: dish.name,
      price: dish.price,
      veg_type: dish.vegType as 'veg' | 'egg' | 'nonveg',
      jain_friendly: dish.jainFriendly,
      spice_level: dish.spiceLevel,
      allergens: dish.allergens,
      rating: dish.rating,
      eta_minutes: eta.etaMinutes,
      quantity,
      line_total: lineTotal,
    };
  });

  items.sort((a, b) => a.name.localeCompare(b.name) || a.dish_id.localeCompare(b.dish_id));

  const cartEta =
    items.length > 0
      ? computeDistanceEta(maxPrepMinutes, rest.lat, rest.lng, user.lat, user.lng).etaMinutes
      : null;

  return {
    dto: {
      restaurant: { id: rest.id, name: rest.name },
      items,
      total,
      eta_minutes: cartEta,
      constraints: {
        excluded_allergens: cart.excludedAllergens,
        max_total: cart.maxTotal,
      },
      warnings: Array.from(warningsSet),
    },
    maxPrepMinutes,
    travelMinutes,
    restaurantRow: rest,
  };
}

export async function viewCart(db: Database, user: UserRow): Promise<CartDTO> {
  const cart = await getOrCreateCart(db, user.id);
  const { dto } = await buildCartView(db, user, cart);
  return dto;
}

export async function clearCart(db: Database, user: UserRow): Promise<CartDTO> {
  return db.transaction(async (tx) => {
    const cart = await getOrCreateCart(tx, user.id);
    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx
      .update(carts)
      .set({
        restaurantId: null,
        excludedAllergens: [],
        maxTotal: null,
        version: sql`${carts.version} + 1`,
        updatedAt: now(),
      })
      .where(eq(carts.id, cart.id));
    return {
      restaurant: null,
      items: [],
      total: 0,
      eta_minutes: null,
      constraints: { excluded_allergens: [], max_total: null },
      warnings: [],
    };
  });
}

export async function addToCart(
  db: Database,
  user: UserRow,
  input: AddToCartInput,
): Promise<CartDTO> {
  const at = now();
  const mode = input.mode ?? 'add';
  const quantity = input.quantity ?? 1;

  if (mode === 'add' && quantity === 0 && !input.replace_dish_id) {
    throw new TwiggyError(
      'INVALID_INPUT',
      'quantity must be >= 1 when mode is "add". Use mode: "set" with quantity: 0 to remove an item.',
    );
  }

  return db.transaction(async (tx) => {
    const cart = await getOrCreateCart(tx, user.id);

    // Lock the cart row to keep version increments & updates consistent
    const [lockedCart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.id, cart.id))
      .for('update');

    const [dish] = await tx
      .select()
      .from(dishes)
      .where(eq(dishes.id, input.dish_id))
      .limit(1);

    if (!dish) {
      throw new TwiggyError('NOT_FOUND', `Dish "${input.dish_id}" was not found.`);
    }

    const [rest] = await tx
      .select({
        id: restaurants.id,
        name: restaurants.name,
        city: restaurants.city,
        lat: restaurants.lat,
        lng: restaurants.lng,
        isOpen: restaurants.isOpen,
        openMin: restaurants.openMin,
        closeMin: restaurants.closeMin,
      })
      .from(restaurants)
      .where(eq(restaurants.id, dish.restaurantId))
      .limit(1);

    if (!rest) {
      throw new TwiggyError('DISH_UNAVAILABLE', 'Restaurant for this dish was not found.');
    }

    // Union only: new exclude_allergens never loosen existing cart or profile rules
    const nextExcludedAllergens = normalizeAllergenList([
      ...lockedCart.excludedAllergens,
      ...(input.exclude_allergens ?? []),
    ]);

    if (
      input.max_total !== undefined &&
      lockedCart.maxTotal !== null &&
      input.max_total > lockedCart.maxTotal &&
      !input.confirm_raise_budget
    ) {
      throw new TwiggyError(
        'BUDGET_EXCEEDED',
        `Cannot raise cart max_total from ₹${lockedCart.maxTotal} to ₹${input.max_total} without explicit confirmation.`,
        { hint: 'Only set confirm_raise_budget: true after the user explicitly asks for a higher budget limit.' },
      );
    }

    const nextMaxTotal =
      input.max_total !== undefined ? input.max_total : lockedCart.maxTotal;

    // Removing an item via mode="set", quantity=0 is allowed even if restaurant closed
    const isRemovalOnly = mode === 'set' && quantity === 0 && !input.replace_dish_id;

    if (!isRemovalOnly) {
      if (rest.city !== user.city) {
        throw new TwiggyError(
          'NOT_IN_YOUR_CITY',
          `"${dish.name}" is in ${rest.city}, not your city (${user.city}).`,
        );
      }

      if (!isRestaurantOpen(rest, at)) {
        throw new TwiggyError(
          'RESTAURANT_CLOSED',
          `"${rest.name}" is currently closed and cannot take orders.`,
          { hint: 'Choose an open restaurant.' },
        );
      }

      const check = checkDish(
        dish,
        rest,
        user,
        { excludedAllergens: nextExcludedAllergens },
        { at, checkOpen: true },
      );
      if (!check.allowed) {
        const first = check.violations[0];
        throw new TwiggyError(first.code, first.message, { hint: first.hint });
      }
    }

    // Check single-restaurant conflict
    const existingItems = await tx
      .select()
      .from(cartItems)
      .where(eq(cartItems.cartId, lockedCart.id));

    let effectiveRestaurantId = lockedCart.restaurantId;
    let workingItems = new Map<string, number>();
    for (const item of existingItems) {
      workingItems.set(item.dishId, item.quantity);
    }

    if (
      !isRemovalOnly &&
      effectiveRestaurantId !== null &&
      effectiveRestaurantId !== rest.id &&
      existingItems.length > 0
    ) {
      if (!input.replace_cart) {
        throw new TwiggyError(
          'CART_CONFLICT',
          'Your cart already has items from another restaurant. Pass replace_cart: true to start a new cart.',
          { hint: 'Ask the user before replacing their cart from another restaurant.' },
        );
      }
      workingItems.clear();
      await tx.delete(cartItems).where(eq(cartItems.cartId, lockedCart.id));
      effectiveRestaurantId = rest.id;
    }

    if (input.replace_dish_id) {
      workingItems.delete(input.replace_dish_id);
    }

    const prevQty = workingItems.get(dish.id) ?? 0;
    const nextQty = mode === 'set' ? quantity : prevQty + quantity;
    if (nextQty > 50) {
      throw new TwiggyError('INVALID_INPUT', 'Maximum quantity per dish is 50.');
    }

    if (nextQty <= 0) {
      workingItems.delete(dish.id);
    } else {
      workingItems.set(dish.id, nextQty);
      effectiveRestaurantId = rest.id;
    }

    // Validate entire resulting cart against new excluded_allergens & max_total before writing
    if (workingItems.size > 0) {
      const dishIds = Array.from(workingItems.keys());
      const workingDishes = await tx
        .select()
        .from(dishes)
        .where(inArray(dishes.id, dishIds));

      let projectedTotal = 0;
      for (const wd of workingDishes) {
        if (!isRemovalOnly) {
          const check = checkDish(
            wd,
            rest,
            user,
            { excludedAllergens: nextExcludedAllergens },
            { at, checkOpen: true },
          );
          if (!check.allowed) {
            const first = check.violations[0];
            throw new TwiggyError(
              first.code,
              `Existing item violates updated constraints: ${first.message}`,
              { hint: first.hint },
            );
          }
        }
        projectedTotal += wd.price * (workingItems.get(wd.id) ?? 0);
      }

      if (nextMaxTotal !== null && projectedTotal > nextMaxTotal) {
        throw new TwiggyError(
          'BUDGET_EXCEEDED',
          `Cart total ₹${projectedTotal} exceeds your explicit budget cap of ₹${nextMaxTotal}.`,
          { hint: 'Reduce quantities or choose a cheaper dish.' },
        );
      }
    }

    // Persist changes
    await tx.delete(cartItems).where(eq(cartItems.cartId, lockedCart.id));
    if (workingItems.size > 0) {
      await tx.insert(cartItems).values(
        Array.from(workingItems.entries()).map(([dishId, qty]) => ({
          cartId: lockedCart.id,
          dishId,
          quantity: qty,
        })),
      );
    }

    const isNowEmpty = workingItems.size === 0;
    const [updatedCart] = await tx
      .update(carts)
      .set({
        restaurantId: isNowEmpty ? null : effectiveRestaurantId,
        // Keep chat-only excludedAllergens and maxTotal when cart is emptied or replaced.
        // Clear them ONLY after a placed order or explicit clearCart().
        excludedAllergens: nextExcludedAllergens,
        maxTotal: nextMaxTotal,
        version: sql`${carts.version} + 1`,
        updatedAt: at,
      })
      .where(eq(carts.id, lockedCart.id))
      .returning();

    const { dto } = await buildCartView(tx, user, updatedCart, { at });
    return dto;
  });
}
