import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { serve } from '@hono/node-server';
import { getDatabase, schema } from '@twiggy/core';
import { count, sql } from 'drizzle-orm';
import { Hono } from 'hono';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const app = new Hono();

app.get('/health', async (c) => {
  try {
    const { db } = getDatabase();
    await db.execute(sql`SELECT 1`);
    const [{ value: restaurants }] = await db
      .select({ value: count() })
      .from(schema.restaurants);
    const [{ value: dishes }] = await db.select({ value: count() }).from(schema.dishes);

    return c.json({
      ok: true,
      service: 'twiggy-api',
      db: 'connected',
      counts: { restaurants, dishes },
      time: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Health check failed:', err);
    return c.json(
      {
        ok: false,
        service: 'twiggy-api',
        db: 'error',
      },
      503,
    );
  }
});

const port = Number(process.env.API_PORT ?? process.env.PORT ?? 8787);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Twiggy API listening on http://localhost:${info.port}`);
});
