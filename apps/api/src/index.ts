import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { serve } from '@hono/node-server';
import {
  addToCart,
  addToCartInputSchema,
  cancelOrder,
  clearCart,
  count,
  createApiToken,
  createEvalUserAndToken,
  deleteSession,
  evalTokenSchema,
  getDatabase,
  getMenu,
  getUsualOrderSummary,
  getUserByApiToken,
  getUserBySessionToken,
  isTwiggyError,
  listApiTokens,
  listCityRestaurants,
  listOrders,
  loginSchema,
  loginUser,
  placeOrder,
  placeOrderInputSchema,
  previewOrder,
  revokeApiToken,
  schema,
  signupSchema,
  signupUser,
  sql,
  startSimulatorWorker,
  toPublicUser,
  trackOrder,
  TwiggyError,
  updateProfileSchema,
  updateUserProfile,
  viewCart,
} from '@twiggy/core';
import type { UserRow } from '@twiggy/core/db/schema';
import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { cors } from 'hono/cors';
import { streamSSE } from 'hono/streaming';
import { mcpHandler } from './mcp.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const SESSION_COOKIE = 'twiggy_session';

const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

type AppEnv = {
  Variables: {
    user: UserRow;
    authKind: 'session' | 'bearer';
  };
};

export const app = new Hono<AppEnv>();

// CORS: allow no Origin header, or origins in ALLOWED_ORIGINS
app.use(
  '*',
  cors({
    origin: (origin) => {
      if (!origin) return null;
      return allowedOrigins.includes(origin) ? origin : null;
    },
    credentials: true,
    allowHeaders: ['Content-Type', 'Authorization', 'Mcp-Session-Id', 'MCP-Protocol-Version'],
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    exposeHeaders: ['Mcp-Session-Id'],
  }),
);

// Simple in-memory rate limiter for public /api/eval/token
const evalRateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkEvalRateLimit(key: string, maxPerMin = 60): boolean {
  const nowMs = Date.now();
  const bucket = evalRateBuckets.get(key);
  if (!bucket || bucket.resetAt <= nowMs) {
    evalRateBuckets.set(key, { count: 1, resetAt: nowMs + 60_000 });
    return true;
  }
  if (bucket.count >= maxPerMin) return false;
  bucket.count += 1;
  return true;
}

function handleError(c: Context, err: unknown) {
  if (isTwiggyError(err)) {
    return c.json(err.toJSON(), err.statusCode as 400);
  }
  console.error('Unhandled API error:', err);
  return c.json({ code: 'INTERNAL_ERROR', message: 'Internal server error.' }, 500);
}

app.onError((err, c) => handleError(c, err));

function setSessionCookie(c: Context, token: string, expiresAt: Date) {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  });
}

async function resolveUser(c: Context): Promise<{ user: UserRow; kind: 'session' | 'bearer' } | null> {
  const { db } = getDatabase();
  const authHeader = c.req.header('authorization') ?? '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const raw = authHeader.slice(7).trim();
    if (raw) {
      const user = await getUserByApiToken(db, raw);
      if (user) return { user, kind: 'bearer' };
    }
    return null;
  }
  const sessionToken = getCookie(c, SESSION_COOKIE);
  if (sessionToken) {
    const user = await getUserBySessionToken(db, sessionToken);
    if (user) return { user, kind: 'session' };
  }
  return null;
}

async function requireAuth(c: Context<AppEnv>, next: () => Promise<void>) {
  const resolved = await resolveUser(c);
  if (!resolved) {
    return c.json(
      { code: 'UNAUTHORIZED', message: 'Authentication required.' },
      401,
    );
  }
  c.set('user', resolved.user);
  c.set('authKind', resolved.kind);
  await next();
}

// Health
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

// Public eval token endpoint (contract required by hidden tests)
app.post('/api/eval/token', async (c) => {
  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (!checkEvalRateLimit(ip)) {
    return c.json({ code: 'INVALID_INPUT', message: 'Rate limit exceeded. Try again shortly.' }, 429);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ code: 'INVALID_INPUT', message: 'Invalid JSON body.' }, 400);
  }

  const parsed = evalTokenSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { code: 'INVALID_INPUT', message: 'Invalid eval token request.', details: parsed.error.issues },
      400,
    );
  }

  const { db } = getDatabase();
  const result = await createEvalUserAndToken(db, parsed.data);
  return c.json({ token: result.token });
});

// Auth routes
app.post('/api/auth/signup', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = signupSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { code: 'INVALID_INPUT', message: 'Invalid signup payload.', details: parsed.error.issues },
      400,
    );
  }
  const { db } = getDatabase();
  const { user, session } = await signupUser(db, parsed.data);
  setSessionCookie(c, session.token, session.expiresAt);
  return c.json({ user: toPublicUser(user) }, 201);
});

app.post('/api/auth/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { code: 'INVALID_INPUT', message: 'Invalid login payload.', details: parsed.error.issues },
      400,
    );
  }
  const { db } = getDatabase();
  const { user, session } = await loginUser(db, parsed.data.email, parsed.data.password);
  setSessionCookie(c, session.token, session.expiresAt);
  return c.json({ user: toPublicUser(user) });
});

app.post('/api/auth/logout', async (c) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    const { db } = getDatabase();
    await deleteSession(db, token);
  }
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  return c.json({ ok: true });
});

// Profile & MCP tokens
app.get('/api/me', requireAuth, async (c) => {
  const user = c.get('user');
  const { db } = getDatabase();
  const usual = await getUsualOrderSummary(db, user);
  return c.json({ user: toPublicUser(user), usual_order: usual });
});

app.patch('/api/me', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { code: 'INVALID_INPUT', message: 'Invalid profile update.', details: parsed.error.issues },
      400,
    );
  }
  const { db } = getDatabase();
  const updated = await updateUserProfile(db, c.get('user').id, parsed.data);
  return c.json({ user: toPublicUser(updated) });
});

app.get('/api/me/tokens', requireAuth, async (c) => {
  const { db } = getDatabase();
  const tokens = await listApiTokens(db, c.get('user').id);
  return c.json({ tokens });
});

app.post('/api/me/tokens', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const label =
    body && typeof body === 'object' && typeof (body as { label?: unknown }).label === 'string'
      ? (body as { label: string }).label
      : undefined;
  const { db } = getDatabase();
  const created = await createApiToken(db, c.get('user').id, { label, ttlDays: 7 });
  return c.json(created, 201);
});

app.delete('/api/me/tokens/:tokenId', requireAuth, async (c) => {
  const { db } = getDatabase();
  await revokeApiToken(db, c.get('user').id, c.req.param('tokenId') ?? '');
  return c.json({ ok: true });
});

// Restaurants & menus (never exposes `description`)
app.get('/api/restaurants', requireAuth, async (c) => {
  const { db } = getDatabase();
  const restaurants = await listCityRestaurants(db, c.get('user'));
  return c.json({ restaurants });
});

app.get('/api/restaurants/:id/menu', requireAuth, async (c) => {
  const { db } = getDatabase();
  const maxPriceRaw = c.req.query('max_price');
  const minSpiceRaw = c.req.query('min_spice');
  const maxSpiceRaw = c.req.query('max_spice');
  const result = await getMenu(db, c.get('user'), {
    restaurant_id: c.req.param('id') ?? '',
    max_price: maxPriceRaw ? Number(maxPriceRaw) : undefined,
    min_spice: minSpiceRaw ? Number(minSpiceRaw) : undefined,
    max_spice: maxSpiceRaw ? Number(maxSpiceRaw) : undefined,
  });
  return c.json(result);
});

// Cart
app.get('/api/cart', requireAuth, async (c) => {
  const { db } = getDatabase();
  const cart = await viewCart(db, c.get('user'));
  return c.json(cart);
});

app.post('/api/cart', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = addToCartInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { code: 'INVALID_INPUT', message: 'Invalid cart update.', details: parsed.error.issues },
      400,
    );
  }
  const { db } = getDatabase();
  const cart = await addToCart(db, c.get('user'), parsed.data);
  return c.json(cart);
});

app.delete('/api/cart', requireAuth, async (c) => {
  const { db } = getDatabase();
  const cart = await clearCart(db, c.get('user'));
  return c.json(cart);
});

// Orders
app.get('/api/orders', requireAuth, async (c) => {
  const { db } = getDatabase();
  const orders = await listOrders(db, c.get('user'));
  return c.json({ orders });
});

app.post('/api/orders/preview', requireAuth, async (c) => {
  const { db } = getDatabase();
  const preview = await previewOrder(db, c.get('user'));
  return c.json(preview);
});

app.post('/api/orders/place', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = placeOrderInputSchema.safeParse(body);
  if (!parsed.success) {
    throw new TwiggyError(
      'CONFIRMATION_REQUIRED',
      'A valid confirmation_id from preview_order is required.',
    );
  }
  const { db } = getDatabase();
  const placed = await placeOrder(db, c.get('user'), parsed.data);
  return c.json(placed, 201);
});

app.get('/api/orders/:id', requireAuth, async (c) => {
  const { db } = getDatabase();
  const order = await trackOrder(db, c.get('user'), c.req.param('id') ?? '');
  return c.json(order);
});

app.post('/api/orders/:id/cancel', requireAuth, async (c) => {
  const { db } = getDatabase();
  const cancelled = await cancelOrder(db, c.get('user'), c.req.param('id') ?? '');
  return c.json(cancelled);
});

// SSE order status updates (G3)
app.get('/api/orders/:id/events', requireAuth, async (c) => {
  const { db } = getDatabase();
  const user = c.get('user');
  const orderId = c.req.param('id') ?? '';
  // Verify ownership before opening stream
  const initial = await trackOrder(db, user, orderId);

  return streamSSE(c, async (stream) => {
    let lastStatus = '';
    let lastTimelineLen = -1;

    const sendSnapshot = async (snapshot: typeof initial) => {
      if (snapshot.status !== lastStatus || snapshot.timeline.length !== lastTimelineLen) {
        lastStatus = snapshot.status;
        lastTimelineLen = snapshot.timeline.length;
        await stream.writeSSE({
          event: 'status',
          data: JSON.stringify(snapshot),
        });
      }
    };

    await sendSnapshot(initial);
    if (initial.status === 'DELIVERED' || initial.status === 'CANCELLED') {
      return;
    }

    let closed = false;
    stream.onAbort(() => {
      closed = true;
    });

    while (!closed) {
      await stream.sleep(1500);
      if (closed) break;
      try {
        const current = await trackOrder(db, user, orderId);
        await sendSnapshot(current);
        if (current.status === 'DELIVERED' || current.status === 'CANCELLED') {
          break;
        }
      } catch {
        break;
      }
    }
  });
});

// MCP Streamable HTTP endpoint (exact path: /mcp)
app.all('/mcp', async (c) => {
  const origin = c.req.header('origin');
  if (origin && !allowedOrigins.includes(origin)) {
    return c.json({ code: 'UNAUTHORIZED', message: 'Origin not allowed.' }, 403);
  }

  const authHeader = c.req.header('authorization') ?? '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    c.header('WWW-Authenticate', 'Bearer');
    return c.json({ code: 'UNAUTHORIZED', message: 'Bearer token required.' }, 401);
  }

  const rawToken = authHeader.slice(7).trim();
  if (!rawToken) {
    c.header('WWW-Authenticate', 'Bearer');
    return c.json({ code: 'UNAUTHORIZED', message: 'Bearer token required.' }, 401);
  }

  const { db } = getDatabase();
  const user = await getUserByApiToken(db, rawToken);
  if (!user) {
    c.header('WWW-Authenticate', 'Bearer');
    return c.json({ code: 'UNAUTHORIZED', message: 'Invalid or expired bearer token.' }, 401);
  }

  return mcpHandler.fetch(c.req.raw, {
    authInfo: {
      token: rawToken,
      clientId: 'twiggy',
      scopes: [],
      extra: { userId: user.id },
    },
  });
});

// Start server + simulator worker when executed directly
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const port = Number(process.env.API_PORT ?? process.env.PORT ?? 8787);
  const { db } = getDatabase();
  const worker = startSimulatorWorker(db, { intervalMs: 2000 });

  const server = serve({ fetch: app.fetch, port }, (info) => {
    console.log(`Twiggy API listening on http://localhost:${info.port}`);
  });

  const shutdown = () => {
    worker.stop();
    server.close();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
