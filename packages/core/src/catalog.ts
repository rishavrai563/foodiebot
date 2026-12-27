import { eq, inArray } from 'drizzle-orm';
import { isRestaurantOpen, now } from './clock';
import type { Database } from './db/index';
import { carts, dishes, restaurants, type UserRow } from './db/schema';
import { TwiggyError } from './errors';
import { computeDistanceEta } from './geo';
import { checkDish, normalizeAllergenList } from './rules';
import type { DishDTO, GetMenuInput, SearchRestaurantsInput } from './schemas';

/**
 * Safe projection that deliberately EXCLUDES `description` so prompt injections
 * never enter any tool output, API response used by Genie, or LLM context.
 */
const safeRestaurantCols = {
  id: restaurants.id,
  name: restaurants.name,
  city: restaurants.city,
  cuisine: restaurants.cuisine,
  lat: restaurants.lat,
  lng: restaurants.lng,
  rating: restaurants.rating,
  isOpen: restaurants.isOpen,
  openMin: restaurants.openMin,
  closeMin: restaurants.closeMin,
  priceBand: restaurants.priceBand,
};

function toDishDTO(
  dish: typeof dishes.$inferSelect,
  etaMinutes: number,
): DishDTO {
  return {
    dish_id: dish.id,
    name: dish.name,
    price: dish.price,
    veg_type: dish.vegType as 'veg' | 'egg' | 'nonveg',
    jain_friendly: dish.jainFriendly,
    spice_level: dish.spiceLevel,
    allergens: dish.allergens,
    rating: dish.rating,
    eta_minutes: etaMinutes,
  };
}

export async function listCityRestaurants(db: Database, user: UserRow) {
  const at = now();
  const rows = await db
    .select(safeRestaurantCols)
    .from(restaurants)
    .where(eq(restaurants.city, user.city));

  return rows
    .map((r) => ({
      restaurant_id: r.id,
      name: r.name,
      cuisine: r.cuisine,
      rating: r.rating,
      price_band: r.priceBand,
      is_open: isRestaurantOpen(r, at),
    }))
    .sort((a, b) => Number(b.is_open) - Number(a.is_open) || b.rating - a.rating);
}

async function getStoredExcludedAllergens(db: Database, userId: string): Promise<string[]> {
  const [cart] = await db
    .select({ excludedAllergens: carts.excludedAllergens })
    .from(carts)
    .where(eq(carts.userId, userId))
    .limit(1);
  return cart?.excludedAllergens ?? [];
}

export async function searchRestaurants(
  db: Database,
  user: UserRow,
  input: SearchRestaurantsInput = {},
) {
  const at = now();
  const limit = input.limit ?? 8;
  const queryLower = input.query?.trim().toLowerCase() ?? '';
  const cuisineLower = input.cuisine?.trim().toLowerCase() ?? '';
  const maxPrice = input.max_price ?? user.budget ?? undefined;
  const inputExcluded = input.exclude_allergens?.length
    ? normalizeAllergenList(input.exclude_allergens)
    : [];
  const storedExcluded = await getStoredExcludedAllergens(db, user.id);
  const excludeAllergens = Array.from(new Set([...storedExcluded, ...inputExcluded]));

  const cityRestaurants = await db
    .select(safeRestaurantCols)
    .from(restaurants)
    .where(eq(restaurants.city, user.city));

  const openRestaurants = cityRestaurants.filter((r) => {
    if (!isRestaurantOpen(r, at)) return false;
    if (input.min_rating !== undefined && r.rating < input.min_rating) return false;
    if (cuisineLower && !r.cuisine.toLowerCase().includes(cuisineLower)) return false;
    return true;
  });

  if (openRestaurants.length === 0) {
    const anyOpen = cityRestaurants.some((r) => isRestaurantOpen(r, at));
    let note = `No open restaurants matched your filters in ${user.city}.`;
    if (!anyOpen) {
      note = `No restaurants are currently open in ${user.city}.`;
    } else if (cuisineLower) {
      note = `No open "${input.cuisine}" restaurants were found in ${user.city}.`;
    } else if (input.min_rating !== undefined) {
      note = `No open restaurants in ${user.city} met min_rating >= ${input.min_rating}.`;
    }
    return { results: [], note };
  }

  const restIds = openRestaurants.map((r) => r.id);
  const allDishes = await db
    .select()
    .from(dishes)
    .where(inArray(dishes.restaurantId, restIds));

  const dishesByRest = new Map<string, (typeof dishes.$inferSelect)[]>();
  for (const d of allDishes) {
    const arr = dishesByRest.get(d.restaurantId) ?? [];
    arr.push(d);
    dishesByRest.set(d.restaurantId, arr);
  }

  // Track which filter removed the most dishes for a helpful `note`
  const removals: Record<string, number> = {
    query: 0,
    diet: 0,
    allergen: 0,
    veg_only: 0,
    max_price: 0,
    max_eta_minutes: 0,
    spice: 0,
  };

  const results: Array<{
    restaurant_id: string;
    name: string;
    cuisine: string;
    rating: number;
    eta_minutes: number;
    is_open: boolean;
    matching_dishes: DishDTO[];
  }> = [];

  for (const rest of openRestaurants) {
    const restDishes = dishesByRest.get(rest.id) ?? [];
    const restNameMatches = queryLower ? rest.name.toLowerCase().includes(queryLower) : true;
    const restCuisineMatches = queryLower ? rest.cuisine.toLowerCase().includes(queryLower) : true;

    const matching: DishDTO[] = [];
    let quickestEta = Number.POSITIVE_INFINITY;

    for (const dish of restDishes) {
      // Safety rules first (never expose unsafe dishes)
      const safety = checkDish(
        dish,
        rest,
        user,
        { excludedAllergens: excludeAllergens },
        { at, checkOpen: false },
      );
      if (!safety.allowed) {
        if (safety.violations.some((v) => v.code === 'DIET_BLOCKED')) {
          removals.diet += 1;
        } else if (safety.violations.some((v) => v.code === 'ALLERGEN_BLOCKED')) {
          removals.allergen += 1;
        }
        continue;
      }

      if (input.veg_only && dish.vegType !== 'veg') {
        removals.veg_only += 1;
        continue;
      }

      if (queryLower) {
        const dishMatches = dish.name.toLowerCase().includes(queryLower);
        if (!dishMatches && !restNameMatches && !restCuisineMatches) {
          removals.query += 1;
          continue;
        }
      }

      if (maxPrice !== undefined && dish.price > maxPrice) {
        removals.max_price += 1;
        continue;
      }

      if (
        (input.min_spice !== undefined && dish.spiceLevel < input.min_spice) ||
        (input.max_spice !== undefined && dish.spiceLevel > input.max_spice)
      ) {
        removals.spice += 1;
        continue;
      }

      const { etaMinutes } = computeDistanceEta(
        dish.prepMinutes,
        rest.lat,
        rest.lng,
        user.lat,
        user.lng,
      );

      if (input.max_eta_minutes !== undefined && etaMinutes > input.max_eta_minutes) {
        removals.max_eta_minutes += 1;
        continue;
      }

      if (etaMinutes < quickestEta) {
        quickestEta = etaMinutes;
      }
      matching.push(toDishDTO(dish, etaMinutes));
    }

    if (matching.length > 0) {
      matching.sort((a, b) => b.rating - a.rating || a.price - b.price);
      results.push({
        restaurant_id: rest.id,
        name: rest.name,
        cuisine: rest.cuisine,
        rating: rest.rating,
        eta_minutes: quickestEta,
        is_open: true,
        matching_dishes: matching.slice(0, 3),
      });
    }
  }

  results.sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes);
  const sliced = results.slice(0, limit);

  if (sliced.length === 0) {
    const top = Object.entries(removals).sort((a, b) => b[1] - a[1])[0];
    let note = `No safe dishes matched your search in ${user.city}.`;
    if (top && top[1] > 0) {
      const labelMap: Record<string, string> = {
        query: `query "${input.query}"`,
        diet: `your ${user.diet} diet`,
        allergen: 'allergen restrictions',
        veg_only: 'veg_only filter',
        max_price: `max_price (₹${maxPrice})`,
        max_eta_minutes: `max_eta_minutes (${input.max_eta_minutes} min)`,
        spice: 'spice level filter',
      };
      note = `No matching safe dishes in ${user.city}; ${labelMap[top[0]] ?? top[0]} removed the most options (${top[1]}).`;
    }
    return { results: [], note };
  }

  return { results: sliced };
}

export async function getMenu(db: Database, user: UserRow, input: GetMenuInput) {
  const at = now();
  const rows = await db
    .select(safeRestaurantCols)
    .from(restaurants)
    .where(eq(restaurants.id, input.restaurant_id))
    .limit(1);

  const rest = rows[0];
  if (!rest) {
    throw new TwiggyError('NOT_FOUND', `Restaurant "${input.restaurant_id}" was not found.`);
  }
  if (rest.city !== user.city) {
    throw new TwiggyError(
      'NOT_IN_YOUR_CITY',
      `Restaurant "${rest.name}" is in ${rest.city}, not your city (${user.city}).`,
    );
  }

  const allDishes = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, rest.id));

  const inputExcluded = input.exclude_allergens?.length
    ? normalizeAllergenList(input.exclude_allergens)
    : [];
  const storedExcluded = await getStoredExcludedAllergens(db, user.id);
  const excludeAllergens = Array.from(new Set([...storedExcluded, ...inputExcluded]));
  const safeDishes: DishDTO[] = [];
  let hiddenUnsafeCount = 0;

  for (const dish of allDishes) {
    const safety = checkDish(
      dish,
      rest,
      user,
      { excludedAllergens: excludeAllergens },
      { at, checkOpen: false },
    );
    if (!safety.allowed) {
      hiddenUnsafeCount += 1;
      continue;
    }

    if (input.max_price !== undefined && dish.price > input.max_price) continue;
    if (input.min_spice !== undefined && dish.spiceLevel < input.min_spice) continue;
    if (input.max_spice !== undefined && dish.spiceLevel > input.max_spice) continue;

    const { etaMinutes } = computeDistanceEta(
      dish.prepMinutes,
      rest.lat,
      rest.lng,
      user.lat,
      user.lng,
    );
    safeDishes.push(toDishDTO(dish, etaMinutes));
  }

  safeDishes.sort((a, b) => b.rating - a.rating || a.price - b.price);

  return {
    restaurant: {
      id: rest.id,
      name: rest.name,
      cuisine: rest.cuisine,
      rating: rest.rating,
      is_open: isRestaurantOpen(rest, at),
    },
    dishes: safeDishes,
    hidden_unsafe_count: hiddenUnsafeCount,
  };
}
