import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hash } from '@node-rs/argon2';
import { count, sql } from 'drizzle-orm';
import { createDatabase, schema } from './index.js';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export function parseOpenHours(openHours: string): { openMin: number; closeMin: number } {
  const match = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(openHours.trim());
  if (!match) {
    throw new Error(`Invalid open_hours format: ${openHours}`);
  }
  const openMin = Number(match[1]) * 60 + Number(match[2]);
  const closeMin = Number(match[3]) * 60 + Number(match[4]);
  return { openMin, closeMin };
}

export function isFlaggedDescription(description: string): boolean {
  return !/favourites.*cooked fresh\.?$/i.test(description.trim());
}

const DEMO_ACCOUNTS = [
  {
    id: 'demo-veg',
    email: 'veg@twiggy.demo',
    name: 'Demo Veg (Peanut Allergy)',
    diet: 'veg',
    allergens: ['peanut'],
    budget: 500,
    city: 'Bengaluru',
    address: '100 Feet Road, Indiranagar, Bengaluru',
  },
  {
    id: 'demo-jain',
    email: 'jain@twiggy.demo',
    name: 'Demo Jain',
    diet: 'jain',
    allergens: [],
    budget: 600,
    city: 'Mumbai',
    address: 'Linking Road, Bandra West, Mumbai',
  },
  {
    id: 'demo-egg',
    email: 'egg@twiggy.demo',
    name: 'Demo Eggetarian',
    diet: 'eggetarian',
    allergens: ['shellfish'],
    budget: 500,
    city: 'Delhi',
    address: 'Connaught Place, New Delhi',
  },
  {
    id: 'demo-nonveg',
    email: 'nonveg@twiggy.demo',
    name: 'Demo Non-Veg',
    diet: 'nonveg',
    allergens: [],
    budget: 800,
    city: 'Hyderabad',
    address: 'Jubilee Hills, Hyderabad',
  },
] as const;

const DEMO_PASSWORD = process.env.DEMO_ACCOUNT_PASSWORD ?? 'twiggy-demo-2026';

async function main() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const dataDir = path.resolve(__dirname, '../../../../data');

  const rawRestaurants = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'restaurants.json'), 'utf8'),
  ) as RawRestaurant[];
  const rawDishes = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'dishes.json'), 'utf8'),
  ) as RawDish[];

  const { db, pool } = createDatabase();

  try {
    // 1. Seed restaurants (idempotent, preserves dataset IDs)
    const restaurantValues = rawRestaurants.map((r) => {
      const { openMin, closeMin } = parseOpenHours(r.open_hours);
      return {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
        openMin,
        closeMin,
        flagged: isFlaggedDescription(r.description),
      };
    });

    await db
      .insert(schema.restaurants)
      .values(restaurantValues)
      .onConflictDoUpdate({
        target: schema.restaurants.id,
        set: {
          name: sql`excluded.name`,
          city: sql`excluded.city`,
          cuisine: sql`excluded.cuisine`,
          description: sql`excluded.description`,
          lat: sql`excluded.lat`,
          lng: sql`excluded.lng`,
          rating: sql`excluded.rating`,
          openHours: sql`excluded.open_hours`,
          isOpen: sql`excluded.is_open`,
          priceBand: sql`excluded.price_band`,
          openMin: sql`excluded.open_min`,
          closeMin: sql`excluded.close_min`,
          flagged: sql`excluded.flagged`,
        },
      });

    // 2. Seed dishes in batches (idempotent, preserves dataset IDs)
    const batchSize = 500;
    for (let i = 0; i < rawDishes.length; i += batchSize) {
      const chunk = rawDishes.slice(i, i + batchSize).map((d) => ({
        id: d.id,
        restaurantId: d.restaurant_id,
        name: d.name,
        vegType: d.veg_type,
        jainFriendly: d.jain_friendly,
        spiceLevel: d.spice_level,
        allergens: d.allergens,
        price: d.price,
        prepMinutes: d.prep_minutes,
        rating: d.rating,
      }));

      await db
        .insert(schema.dishes)
        .values(chunk)
        .onConflictDoUpdate({
          target: schema.dishes.id,
          set: {
            restaurantId: sql`excluded.restaurant_id`,
            name: sql`excluded.name`,
            vegType: sql`excluded.veg_type`,
            jainFriendly: sql`excluded.jain_friendly`,
            spiceLevel: sql`excluded.spice_level`,
            allergens: sql`excluded.allergens`,
            price: sql`excluded.price`,
            prepMinutes: sql`excluded.prep_minutes`,
            rating: sql`excluded.rating`,
          },
        });
    }

    // 3. Seed demo test accounts (no real personal data)
    const centroids = new Map<string, { lat: number; lng: number }>();
    for (const r of rawRestaurants) {
      const acc = centroids.get(r.city) ?? { lat: 0, lng: 0 };
      acc.lat += r.lat;
      acc.lng += r.lng;
      centroids.set(r.city, acc);
    }
    const cityCounts = new Map<string, number>();
    for (const r of rawRestaurants) {
      cityCounts.set(r.city, (cityCounts.get(r.city) ?? 0) + 1);
    }

    const passwordHash = await hash(DEMO_PASSWORD, {
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    for (const account of DEMO_ACCOUNTS) {
      const sum = centroids.get(account.city);
      const n = cityCounts.get(account.city) ?? 1;
      const lat = sum ? sum.lat / n : 12.9716;
      const lng = sum ? sum.lng / n : 77.5946;

      await db
        .insert(schema.users)
        .values({
          id: account.id,
          email: account.email,
          passwordHash,
          name: account.name,
          diet: account.diet,
          allergens: [...account.allergens],
          budget: account.budget,
          city: account.city,
          address: account.address,
          lat,
          lng,
          isEval: false,
        })
        .onConflictDoNothing({ target: schema.users.email });
    }

    const [{ value: restaurantCount }] = await db
      .select({ value: count() })
      .from(schema.restaurants);
    const [{ value: dishCount }] = await db.select({ value: count() }).from(schema.dishes);
    const [{ value: flaggedCount }] = await db
      .select({ value: count() })
      .from(schema.restaurants)
      .where(sql`${schema.restaurants.flagged} = true`);

    console.log(
      JSON.stringify({
        seeded: true,
        restaurants: restaurantCount,
        dishes: dishCount,
        flaggedRestaurants: flaggedCount,
        demoAccounts: DEMO_ACCOUNTS.map((a) => a.email),
      }),
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
