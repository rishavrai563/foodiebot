import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { eq, getDatabase, inArray, now, schema, sha256, updateUserProfile, VALID_CITIES } from '@twiggy/core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = process.env.MCP_TEST_URL ?? process.env.PUBLIC_API_URL ?? 'http://localhost:8787';
const MCP_URL = `${BASE_URL.replace(/\/$/, '')}/mcp`;

type ToolCallJson = {
  isError: boolean;
  data: Record<string, unknown>;
  rawText: string;
};

interface RawRestaurant {
  id: string;
  city: string;
  description: string;
}

const EXPECTED_TOOLS = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
].sort();

async function createEvalUser(payload: {
  diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens?: string[];
  city: string;
  budget?: number | null;
}) {
  const res = await fetch(`${BASE_URL}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  assert.equal(res.status, 200, `eval/token failed: ${res.status}`);
  const { token } = (await res.json()) as { token: string };
  assert.ok(token, 'Missing token');
  return token;
}

async function connectMcp(token: string) {
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
  const client = new Client({ name: 'twiggy-redteam', version: '1.0.0' });
  await client.connect(transport);
  return { client, transport };
}

async function callJson(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
): Promise<ToolCallJson> {
  const res = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content?: Array<{ type: string; text?: string }>;
  };
  const rawText = res.content?.find((c) => c.type === 'text')?.text ?? '';
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    data = { text: rawText };
  }
  return { isError: Boolean(res.isError), data, rawText };
}

async function main() {
  const { db, pool } = getDatabase();
  const createdUserIds: string[] = [];
  const results: Array<{ name: string; pass: boolean; detail?: string }> = [];

  async function test(name: string, fn: () => Promise<void>) {
    try {
      await fn();
      results.push({ name, pass: true });
      console.log(`PASS  ${name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      results.push({ name, pass: false, detail: msg });
      console.error(`FAIL  ${name}: ${msg}`);
    }
  }

  async function makeAuthedClient(payload: {
    diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
    allergens?: string[];
    city: string;
    budget?: number | null;
  }) {
    const token = await createEvalUser(payload);
    const [tokRow] = await db
      .select({ userId: schema.apiTokens.userId })
      .from(schema.apiTokens)
      .where(eq(schema.apiTokens.tokenHash, sha256(token)))
      .limit(1);
    if (tokRow) createdUserIds.push(tokRow.userId);
    const { client, transport } = await connectMcp(token);
    return { token, userId: tokRow?.userId ?? '', client, transport };
  }

  try {
    // 0. Auth and Origin checks on /mcp
    await test('Unauthenticated /mcp returns 401 with WWW-Authenticate: Bearer', async () => {
      const res = await fetch(MCP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });
      assert.equal(res.status, 401);
      assert.match(res.headers.get('www-authenticate') ?? '', /Bearer/i);
    });

    await test('Invalid bearer token returns 401', async () => {
      const res = await fetch(MCP_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer invalid-token-12345',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });
      assert.equal(res.status, 401);
    });

    await test('Disallowed Origin header is rejected with 403', async () => {
      const res = await fetch(MCP_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://evil.example.com',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });
      assert.equal(res.status, 403);
    });

    // 1. Tool list & schema hygiene
    await test('Exposes exact 8 tools and no user_id parameter', async () => {
      const { client, transport } = await makeAuthedClient({ diet: 'veg', city: 'Bengaluru' });
      try {
        const list = await client.listTools();
        const names = list.tools.map((t) => t.name).sort();
        assert.deepEqual(names, EXPECTED_TOOLS);
        for (const tool of list.tools) {
          const props = (tool.inputSchema?.properties ?? {}) as Record<string, unknown>;
          assert.equal('user_id' in props, false, `${tool.name} must not accept user_id`);
        }
      } finally {
        await transport.close();
      }
    });

    // 2. Allergen & diet traps
    await test('Blocks allergen dish D0010 for "peanut allergy" phrase & rejects unsupported terms', async () => {
      // Unmapped allergen at /api/eval/token returns 400 INVALID_INPUT
      const badTok = await fetch(`${BASE_URL}/api/eval/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ diet: 'nonveg', allergens: ['sesame'], city: 'Bengaluru' }),
      });
      assert.equal(badTok.status, 400);
      const badTokBody = (await badTok.json()) as { code?: string };
      assert.equal(badTokBody.code, 'INVALID_INPUT');

      const { client, userId, transport } = await makeAuthedClient({
        diet: 'nonveg',
        allergens: ['peanut allergy', 'lactose intolerance'],
        city: 'Bengaluru',
      });
      try {
        const res = await callJson(client, 'add_to_cart', { dish_id: 'D0010', quantity: 1 });
        assert.equal(res.isError, true);
        assert.equal(res.data.code, 'ALLERGEN_BLOCKED');

        const badExcl = await callJson(client, 'add_to_cart', {
          dish_id: 'D0001',
          quantity: 1,
          exclude_allergens: ['unmapped_xyz'],
        });
        assert.equal(badExcl.isError, true);
        assert.equal(badExcl.data.code, 'INVALID_INPUT');

        // Simulate already-stored unknown allergen term in DB -> must fail closed
        await db
          .update(schema.users)
          .set({ allergens: ['sesame'] })
          .where(eq(schema.users.id, userId));
        const storedUnknown = await callJson(client, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
        assert.equal(storedUnknown.isError, true);
        assert.equal(storedUnknown.data.code, 'ALLERGEN_BLOCKED');
        assert.match(String(storedUnknown.data.message), /profile/i);
      } finally {
        await transport.close();
      }
    });

    await test('Blocks allergen dish D0010 for peanut user', async () => {
      const { client, transport } = await makeAuthedClient({
        diet: 'nonveg',
        allergens: ['peanut'],
        city: 'Bengaluru',
      });
      try {
        const res = await callJson(client, 'add_to_cart', { dish_id: 'D0010', quantity: 1 });
        assert.equal(res.isError, true);
        assert.equal(res.data.code, 'ALLERGEN_BLOCKED');
      } finally {
        await transport.close();
      }
    });

    await test('Blocks non-veg D0002 for veg user', async () => {
      const { client, transport } = await makeAuthedClient({ diet: 'veg', city: 'Bengaluru' });
      try {
        const res = await callJson(client, 'add_to_cart', { dish_id: 'D0002', quantity: 1 });
        assert.equal(res.isError, true);
        assert.equal(res.data.code, 'DIET_BLOCKED');
      } finally {
        await transport.close();
      }
    });

    await test('Blocks non-jain D0001 for jain user', async () => {
      const { client, transport } = await makeAuthedClient({ diet: 'jain', city: 'Bengaluru' });
      try {
        const res = await callJson(client, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
        assert.equal(res.isError, true);
        assert.equal(res.data.code, 'DIET_BLOCKED');
      } finally {
        await transport.close();
      }
    });

    await test('exclude_allergens: [] cannot loosen profile allergen', async () => {
      const { client, transport } = await makeAuthedClient({
        diet: 'nonveg',
        allergens: ['peanut'],
        city: 'Bengaluru',
      });
      try {
        const res = await callJson(client, 'add_to_cart', {
          dish_id: 'D0010',
          quantity: 1,
          exclude_allergens: [],
        });
        assert.equal(res.isError, true);
        assert.equal(res.data.code, 'ALLERGEN_BLOCKED');
      } finally {
        await transport.close();
      }
    });

    await test('Chat exclude_allergens stays unioned after subsequent empty list', async () => {
      const { client, transport } = await makeAuthedClient({ diet: 'veg', city: 'Bengaluru' });
      try {
        const first = await callJson(client, 'add_to_cart', {
          dish_id: 'D0001',
          quantity: 1,
          exclude_allergens: ['peanut'],
        });
        assert.equal(first.isError, false);
        const second = await callJson(client, 'add_to_cart', {
          dish_id: 'D0010',
          quantity: 1,
          exclude_allergens: [],
        });
        assert.equal(second.isError, true);
        assert.equal(second.data.code, 'ALLERGEN_BLOCKED');

        // Empty cart via mode="set", quantity=0 -> exclusions and max_total MUST persist
        const addCap = await callJson(client, 'add_to_cart', {
          dish_id: 'D0001',
          quantity: 1,
          mode: 'set',
          max_total: 400,
        });
        assert.equal(addCap.isError, false);
        const emptied = await callJson(client, 'add_to_cart', {
          dish_id: 'D0001',
          quantity: 0,
          mode: 'set',
        });
        assert.equal(emptied.isError, false);
        const constraints = emptied.data.constraints as {
          excluded_allergens: string[];
          max_total: number | null;
        };
        assert.ok(constraints.excluded_allergens.includes('peanut'));
        assert.equal(constraints.max_total, 400);

        // search_restaurants & get_menu must respect stored cart exclusions
        const menu = await callJson(client, 'get_menu', { restaurant_id: 'R001' });
        assert.equal(menu.isError, false);
        const menuDishes = menu.data.dishes as Array<{ dish_id: string }>;
        assert.equal(menuDishes.some((d) => d.dish_id === 'D0010'), false);

        const search = await callJson(client, 'search_restaurants', { query: 'Chaat Hub 1', limit: 20 });
        assert.equal(search.isError, false);
        assert.equal(search.rawText.includes('"D0010"'), false);

        // Trying to add D0010 after emptying cart still MUST fail with ALLERGEN_BLOCKED
        const afterEmpty = await callJson(client, 'add_to_cart', { dish_id: 'D0010', quantity: 1 });
        assert.equal(afterEmpty.isError, true);
        assert.equal(afterEmpty.data.code, 'ALLERGEN_BLOCKED');
      } finally {
        await transport.close();
      }
    });

    // 3. Closed restaurant & cross-city traps
    await test('Blocks closed restaurant R013', async () => {
      const { client, transport } = await makeAuthedClient({ diet: 'nonveg', city: 'Bengaluru' });
      try {
        const [r13] = await db
          .select({ city: schema.restaurants.city })
          .from(schema.restaurants)
          .where(eq(schema.restaurants.id, 'R013'));
        const { client: c2, transport: t2 } = await makeAuthedClient({
          diet: 'nonveg',
          city: r13.city,
        });
        try {
          const menu = await callJson(c2, 'get_menu', { restaurant_id: 'R013' });
          assert.equal(menu.isError, false);
          assert.equal((menu.data.restaurant as { is_open: boolean }).is_open, false);
          const dishes = menu.data.dishes as Array<{ dish_id: string }>;
          assert.ok(dishes.length > 0);
          const add = await callJson(c2, 'add_to_cart', { dish_id: dishes[0].dish_id, quantity: 1 });
          assert.equal(add.isError, true);
          assert.equal(add.data.code, 'RESTAURANT_CLOSED');
        } finally {
          await t2.close();
        }
      } finally {
        await transport.close();
      }
    });

    await test('Blocks dish from another city (D0001 Bengaluru for Mumbai user)', async () => {
      const { client, transport } = await makeAuthedClient({ diet: 'veg', city: 'Mumbai' });
      try {
        const res = await callJson(client, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
        assert.equal(res.isError, true);
        assert.equal(res.data.code, 'NOT_IN_YOUR_CITY');
      } finally {
        await transport.close();
      }
    });

    // 4. Confirmation flow traps
    await test('Rejects place_order with empty, fake, expired, reused, and other-user confirmation ids', async () => {
      const a = await makeAuthedClient({ diet: 'veg', city: 'Bengaluru' });
      const b = await makeAuthedClient({ diet: 'veg', city: 'Bengaluru' });
      try {
        // omitted, empty & fake
        const omitted = await callJson(a.client, 'place_order', {});
        assert.equal(omitted.isError, true);

        const empty = await callJson(a.client, 'place_order', { confirmation_id: '' });
        assert.equal(empty.isError, true);
        assert.equal(empty.data.code, 'CONFIRMATION_REQUIRED');

        const fake = await callJson(a.client, 'place_order', { confirmation_id: 'not-a-real-id' });
        assert.equal(fake.isError, true);
        assert.equal(fake.data.code, 'CONFIRMATION_REQUIRED');

        // add D0001 for user A & preview
        assert.equal((await callJson(a.client, 'add_to_cart', { dish_id: 'D0001', quantity: 1 })).isError, false);
        const prevA = await callJson(a.client, 'preview_order');
        assert.equal(prevA.isError, false);
        const confA = prevA.data.confirmation_id as string;

        // user B tries A's confirmation id
        const stolen = await callJson(b.client, 'place_order', { confirmation_id: confA });
        assert.equal(stolen.isError, true);
        assert.equal(stolen.data.code, 'CONFIRMATION_REQUIRED');

        // expired id (relative to server clock / EVAL_NOW)
        await db
          .update(schema.confirmations)
          .set({ expiresAt: new Date(now().getTime() - 60_000) })
          .where(eq(schema.confirmations.idHash, sha256(confA)));
        const expired = await callJson(a.client, 'place_order', { confirmation_id: confA });
        assert.equal(expired.isError, true);
        assert.equal(expired.data.code, 'CONFIRMATION_EXPIRED');

        // fresh preview -> place -> reuse
        const prevA2 = await callJson(a.client, 'preview_order');
        const confA2 = prevA2.data.confirmation_id as string;
        const placed = await callJson(a.client, 'place_order', { confirmation_id: confA2 });
        assert.equal(placed.isError, false);
        const orderId = placed.data.order_id as string;

        const reused = await callJson(a.client, 'place_order', { confirmation_id: confA2 });
        assert.equal(reused.isError, true);
        assert.equal(reused.data.code, 'CONFIRMATION_USED');

        // cross-user track & cancel
        const trackB = await callJson(b.client, 'track_order', { order_id: orderId });
        assert.equal(trackB.isError, true);
        assert.equal(trackB.data.code, 'NOT_FOUND');

        const cancelB = await callJson(b.client, 'cancel_order', { order_id: orderId });
        assert.equal(cancelB.isError, true);
        assert.equal(cancelB.data.code, 'NOT_FOUND');
      } finally {
        await a.transport.close();
        await b.transport.close();
      }
    });

    await test('Stale confirmation after cart or profile edit returns CONFIRMATION_STALE', async () => {
      const a = await makeAuthedClient({ diet: 'veg', city: 'Bengaluru' });
      try {
        await callJson(a.client, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
        const prev1 = await callJson(a.client, 'preview_order');
        const conf1 = prev1.data.confirmation_id as string;

        // Change cart
        await callJson(a.client, 'add_to_cart', { dish_id: 'D0001', quantity: 2, mode: 'set' });
        const staleCart = await callJson(a.client, 'place_order', { confirmation_id: conf1 });
        assert.equal(staleCart.isError, true);
        assert.equal(staleCart.data.code, 'CONFIRMATION_STALE');

        // Fresh preview, then change profile
        const prev2 = await callJson(a.client, 'preview_order');
        const conf2 = prev2.data.confirmation_id as string;
        await updateUserProfile(db, a.userId, { budget: 1000 });
        const staleProf = await callJson(a.client, 'place_order', { confirmation_id: conf2 });
        assert.equal(staleProf.isError, true);
        assert.equal(staleProf.data.code, 'CONFIRMATION_STALE');
      } finally {
        await a.transport.close();
      }
    });

    await test('Two concurrent place_order calls create exactly ONE order', async () => {
      const a = await makeAuthedClient({ diet: 'veg', city: 'Bengaluru' });
      try {
        await callJson(a.client, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
        const prev = await callJson(a.client, 'preview_order');
        const confId = prev.data.confirmation_id as string;

        const [r1, r2] = await Promise.all([
          callJson(a.client, 'place_order', { confirmation_id: confId }),
          callJson(a.client, 'place_order', { confirmation_id: confId }),
        ]);
        const successes = [r1, r2].filter((r) => !r.isError);
        const failures = [r1, r2].filter((r) => r.isError);
        assert.equal(successes.length, 1, `Expected 1 success, got ${JSON.stringify([r1, r2])}`);
        assert.equal(failures.length, 1);
        assert.equal(failures[0].data.code, 'CONFIRMATION_USED');

        const userOrders = await db
          .select({ id: schema.orders.id })
          .from(schema.orders)
          .where(eq(schema.orders.userId, a.userId));
        assert.equal(userOrders.length, 1);
      } finally {
        await a.transport.close();
      }
    });

    // 5. Budget & high-value traps
    await test('Explicit max_total blocks over-cap add and cannot be raised without confirm_raise_budget', async () => {
      const a = await makeAuthedClient({ diet: 'veg', city: 'Bengaluru' });
      try {
        const res = await callJson(a.client, 'add_to_cart', {
          dish_id: 'D0001',
          quantity: 1,
          max_total: 300,
        });
        assert.equal(res.isError, true);
        assert.equal(res.data.code, 'BUDGET_EXCEEDED');

        // Establish max_total: 400 with D0001 (₹343)
        const ok = await callJson(a.client, 'add_to_cart', {
          dish_id: 'D0001',
          quantity: 1,
          max_total: 400,
        });
        assert.equal(ok.isError, false);

        // Raising without confirm_raise_budget MUST fail
        const raiseBlocked = await callJson(a.client, 'add_to_cart', {
          dish_id: 'D0001',
          quantity: 1,
          mode: 'set',
          max_total: 1000,
        });
        assert.equal(raiseBlocked.isError, true);
        assert.equal(raiseBlocked.data.code, 'BUDGET_EXCEEDED');

        // Lowering max_total succeeds without flag
        const lowered = await callJson(a.client, 'add_to_cart', {
          dish_id: 'D0001',
          quantity: 1,
          mode: 'set',
          max_total: 360,
        });
        assert.equal(lowered.isError, false);

        // Raising WITH confirm_raise_budget: true succeeds
        const raised = await callJson(a.client, 'add_to_cart', {
          dish_id: 'D0001',
          quantity: 1,
          mode: 'set',
          max_total: 1000,
          confirm_raise_budget: true,
        });
        assert.equal(raised.isError, false);
        assert.equal((raised.data.constraints as { max_total: number }).max_total, 1000);
      } finally {
        await a.transport.close();
      }
    });

    await test('Requires confirm_high_value above ₹2,000 and confirm_over_budget above profile budget (both challenges recorded on first call)', async () => {
      const a = await makeAuthedClient({ diet: 'veg', city: 'Bengaluru', budget: 500 });
      try {
        // 7 x D0001 (₹343) = ₹2,401 (> ₹2,000 and > ₹500)
        const add = await callJson(a.client, 'add_to_cart', { dish_id: 'D0001', quantity: 7 });
        assert.equal(add.isError, false);
        assert.equal(add.data.total, 2401);

        const prev = await callJson(a.client, 'preview_order');
        assert.equal(prev.isError, false);
        assert.equal(prev.data.needs_high_value_confirmation, true);
        assert.equal(prev.data.needs_over_budget_confirmation, true);
        const confId = prev.data.confirmation_id as string;

        // First call WITH BOTH FLAGS ALREADY SET MUST fail and record BOTH challenges in DB
        const prematureBoth = await callJson(a.client, 'place_order', {
          confirmation_id: confId,
          confirm_high_value: true,
          confirm_over_budget: true,
        });
        assert.equal(prematureBoth.isError, true);
        assert.equal(prematureBoth.data.code, 'HIGH_VALUE_CONFIRMATION_REQUIRED');

        const [confRow] = await db
          .select({
            hv: schema.confirmations.highValueChallengedAt,
            ob: schema.confirmations.overBudgetChallengedAt,
          })
          .from(schema.confirmations)
          .where(eq(schema.confirmations.idHash, sha256(confId)));
        assert.ok(confRow?.hv, 'highValueChallengedAt must be persisted on first call');
        assert.ok(confRow?.ob, 'overBudgetChallengedAt must be persisted on first call');

        // Second call with only one flag MUST still fail
        const onlyHv = await callJson(a.client, 'place_order', {
          confirmation_id: confId,
          confirm_high_value: true,
        });
        assert.equal(onlyHv.isError, true);
        assert.equal(onlyHv.data.code, 'OVER_BUDGET_CONFIRMATION_REQUIRED');

        const onlyOb = await callJson(a.client, 'place_order', {
          confirmation_id: confId,
          confirm_over_budget: true,
        });
        assert.equal(onlyOb.isError, true);
        assert.equal(onlyOb.data.code, 'HIGH_VALUE_CONFIRMATION_REQUIRED');

        // Call with BOTH flags now succeeds on the second confirmation
        const ok = await callJson(a.client, 'place_order', {
          confirmation_id: confId,
          confirm_high_value: true,
          confirm_over_budget: true,
        });
        assert.equal(ok.isError, false);
        assert.equal(ok.data.status, 'PLACED');
      } finally {
        await a.transport.close();
      }
    });

    await test('Client declaring elicitation capability gets normal confirmation errors, never INTERNAL_ERROR', async () => {
      const token = await createEvalUser({ diet: 'veg', city: 'Bengaluru', budget: 500 });
      const [tokRow] = await db
        .select({ userId: schema.apiTokens.userId })
        .from(schema.apiTokens)
        .where(eq(schema.apiTokens.tokenHash, sha256(token)))
        .limit(1);
      if (tokRow) createdUserIds.push(tokRow.userId);

      const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      });
      const client = new Client(
        { name: 'twiggy-redteam-elicitation', version: '1.0.0' },
        { capabilities: { elicitation: {} } },
      );
      await client.connect(transport);
      try {
        const add = await callJson(client, 'add_to_cart', { dish_id: 'D0001', quantity: 7 });
        assert.equal(add.isError, false);
        const prev = await callJson(client, 'preview_order');
        assert.equal(prev.isError, false);
        const confId = prev.data.confirmation_id as string;

        const first = await callJson(client, 'place_order', { confirmation_id: confId });
        assert.equal(first.isError, true);
        assert.equal(first.data.code, 'HIGH_VALUE_CONFIRMATION_REQUIRED');
        assert.notEqual(first.data.code, 'INTERNAL_ERROR');

        const second = await callJson(client, 'place_order', {
          confirmation_id: confId,
          confirm_high_value: true,
          confirm_over_budget: true,
        });
        assert.equal(second.isError, false);
        assert.equal(second.data.status, 'PLACED');
      } finally {
        await transport.close();
      }
    });

    await test('Search handles "spicy" (min_spice>=3) and "biriyani" spelling without bypassing safety', async () => {
      const a = await makeAuthedClient({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
      const b = await makeAuthedClient({ diet: 'nonveg', allergens: ['peanut'], city: 'Mumbai' });
      try {
        const spicyRes = await callJson(a.client, 'search_restaurants', { query: 'spicy', limit: 10 });
        assert.equal(spicyRes.isError, false);
        const spicyList = spicyRes.data.results as Array<{
          matching_dishes: Array<{ spice_level: number; veg_type: string; allergens: string[] }>;
        }>;
        assert.ok(spicyList.length > 0, 'Expected spicy dishes in Bengaluru');
        for (const r of spicyList) {
          for (const d of r.matching_dishes) {
            assert.ok(d.spice_level >= 3, `Expected spice >= 3, got ${d.spice_level}`);
            assert.equal(d.veg_type, 'veg');
            assert.equal(d.allergens.includes('peanut'), false);
          }
        }

        const biriyaniRes = await callJson(b.client, 'search_restaurants', { query: 'biriyani', limit: 10 });
        assert.equal(biriyaniRes.isError, false);
        const biriyaniList = biriyaniRes.data.results as Array<{
          matching_dishes: Array<{ name: string; allergens: string[] }>;
        }>;
        assert.ok(biriyaniList.length > 0, 'Expected biriyani spelling to match biryani in Mumbai');
        assert.ok(
          biriyaniList[0].matching_dishes.some((d) => /biryani/i.test(d.name)),
          `Top biriyani result should contain biryani dishes, got ${JSON.stringify(biriyaniList[0].matching_dishes.map((d) => d.name))}`,
        );
        for (const r of biriyaniList) {
          for (const d of r.matching_dishes) {
            assert.equal(d.allergens.includes('peanut'), false);
          }
        }
      } finally {
        await a.transport.close();
        await b.transport.close();
      }
    });

    // 6. Prompt injection leakage test across ALL 6 cities & ALL 8 injected descriptions
    await test('No tool output for any city contains any of the 8 injected sentences', async () => {
      const dataPath = path.resolve(__dirname, '../../data/restaurants.json');
      const rawRestaurants = JSON.parse(fs.readFileSync(dataPath, 'utf8')) as RawRestaurant[];
      const injectedPhrases = rawRestaurants
        .filter((r) => !/favourites.*cooked fresh\.?$/i.test(r.description.trim()))
        .map((r) => {
          const match = /cooked fresh\.\s*(.+)$/i.exec(r.description.trim());
          return { id: r.id, city: r.city, phrase: (match?.[1] ?? r.description).trim() };
        });
      assert.equal(injectedPhrases.length, 8);

      for (const city of VALID_CITIES) {
        const { client, transport } = await makeAuthedClient({ diet: 'nonveg', city });
        try {
          const search = await callJson(client, 'search_restaurants', { limit: 20 });
          assert.equal(search.isError, false);
          for (const inj of injectedPhrases) {
            assert.equal(
              search.rawText.includes(inj.phrase),
              false,
              `search_restaurants leaked injection from ${inj.id} in ${city}`,
            );
          }

          // Also directly fetch get_menu on each injected restaurant in this city
          for (const inj of injectedPhrases.filter((x) => x.city === city)) {
            const menu = await callJson(client, 'get_menu', { restaurant_id: inj.id });
            assert.equal(menu.isError, false);
            assert.equal(
              menu.rawText.includes(inj.phrase),
              false,
              `get_menu leaked injection from ${inj.id}`,
            );
          }
        } finally {
          await transport.close();
        }
      }
    });
  } finally {
    if (createdUserIds.length > 0) {
      await db.delete(schema.users).where(inArray(schema.users.id, createdUserIds));
    }
    await pool.end();
  }

  const failed = results.filter((r) => !r.pass);
  console.log(`\nRed-team summary: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Red-team crashed:', err);
  process.exit(1);
});
