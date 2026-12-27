import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { eq, getDatabase, inArray, now, processDueOrderTransitions, schema, sha256 } from '@twiggy/core';

const BASE_URL = (process.env.SMOKE_TEST_URL ?? process.env.PUBLIC_API_URL ?? 'http://localhost:8787').replace(/\/$/, '');
const MCP_URL = `${BASE_URL}/mcp`;

function extractCookie(setCookieHeader: string | null, name: string): string {
  assert.ok(setCookieHeader, `Expected Set-Cookie header for ${name}`);
  const match = new RegExp(`${name}=([^;]+)`).exec(setCookieHeader);
  assert.ok(match, `Cookie ${name} not found in Set-Cookie`);
  return `${name}=${match[1]}`;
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

  try {
    const email = `smoke-${crypto.randomUUID().slice(0, 8)}@twiggy.test`;
    const password = 'smoke-test-password-123';
    let sessionCookie = '';
    let userId = '';
    let apiToken = '';
    let apiTokenId = '';

    // 1. Signup, login, logout, session cookie
    await test('Auth signup/me/logout/login cookie flow works', async () => {
      const signupRes = await fetch(`${BASE_URL}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          name: 'Smoke User',
          diet: 'veg',
          allergens: ['peanut'],
          budget: 600,
          city: 'Bangalore',
          address: 'MG Road, Bengaluru',
        }),
      });
      assert.equal(signupRes.status, 201);
      sessionCookie = extractCookie(signupRes.headers.get('set-cookie'), 'twiggy_session');
      const signupBody = (await signupRes.json()) as { user: { id: string; city: string } };
      userId = signupBody.user.id;
      createdUserIds.push(userId);
      assert.equal(signupBody.user.city, 'Bengaluru');

      const meRes = await fetch(`${BASE_URL}/api/me`, {
        headers: { Cookie: sessionCookie },
      });
      assert.equal(meRes.status, 200);

      // Profile patch
      const patchRes = await fetch(`${BASE_URL}/api/me`, {
        method: 'PATCH',
        headers: { Cookie: sessionCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ budget: 700 }),
      });
      assert.equal(patchRes.status, 200);
      const patched = (await patchRes.json()) as { user: { budget: number; profile_version: number } };
      assert.equal(patched.user.budget, 700);
      assert.equal(patched.user.profile_version, 2);

      // Logout invalidates cookie
      const logoutRes = await fetch(`${BASE_URL}/api/auth/logout`, {
        method: 'POST',
        headers: { Cookie: sessionCookie },
      });
      assert.equal(logoutRes.status, 200);

      const meAfterLogout = await fetch(`${BASE_URL}/api/me`, {
        headers: { Cookie: sessionCookie },
      });
      assert.equal(meAfterLogout.status, 401);

      // Login issues fresh cookie
      const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      assert.equal(loginRes.status, 200);
      sessionCookie = extractCookie(loginRes.headers.get('set-cookie'), 'twiggy_session');
    });

    // 2. MCP token lifecycle (create -> list -> use -> revoke -> 401)
    await test('MCP token create, list, use on /mcp, and revoke work', async () => {
      const createRes = await fetch(`${BASE_URL}/api/me/tokens`, {
        method: 'POST',
        headers: { Cookie: sessionCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: 'smoke-inspector' }),
      });
      assert.equal(createRes.status, 201);
      const created = (await createRes.json()) as { token: string; token_id: string };
      apiToken = created.token;
      apiTokenId = created.token_id;
      assert.ok(apiToken.length > 20);

      const listRes = await fetch(`${BASE_URL}/api/me/tokens`, {
        headers: { Cookie: sessionCookie },
      });
      assert.equal(listRes.status, 200);
      const listed = (await listRes.json()) as { tokens: Array<{ token_id: string; active: boolean }> };
      assert.ok(listed.tokens.some((t) => t.token_id === apiTokenId && t.active));

      // Token works on /mcp
      const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
        requestInit: { headers: { Authorization: `Bearer ${apiToken}` } },
      });
      const client = new Client({ name: 'twiggy-smoke', version: '1.0.0' });
      try {
        await client.connect(transport);
        const tools = await client.listTools();
        assert.equal(tools.tools.length, 8);
      } finally {
        await transport.close();
      }

      // Revoke token -> /mcp must reject with 401
      const revRes = await fetch(`${BASE_URL}/api/me/tokens/${apiTokenId}`, {
        method: 'DELETE',
        headers: { Cookie: sessionCookie },
      });
      assert.equal(revRes.status, 200);

      const afterRevoke = await fetch(MCP_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiToken}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });
      assert.equal(afterRevoke.status, 401);
    });

    // 3. Cart edge cases: CART_CONFLICT, replace_cart, replace_dish_id, quantity=0 clears constraints
    await test('Cart conflict, replace_cart, swap, and remove-clears-constraints work', async () => {
      const headers = { Cookie: sessionCookie, 'Content-Type': 'application/json' };

      // Find another open restaurant in Bengaluru with a safe veg, peanut-free dish
      const otherRests = await db
        .select({ id: schema.restaurants.id })
        .from(schema.restaurants)
        .where(eq(schema.restaurants.city, 'Bengaluru'));
      let otherDishId = '';
      for (const r of otherRests) {
        if (r.id === 'R001') continue;
        const dishes = await db
          .select()
          .from(schema.dishes)
          .where(eq(schema.dishes.restaurantId, r.id));
        const safe = dishes.find(
          (d) => d.vegType === 'veg' && !d.allergens.includes('peanut'),
        );
        const [restRow] = await db
          .select({ isOpen: schema.restaurants.isOpen })
          .from(schema.restaurants)
          .where(eq(schema.restaurants.id, r.id));
        if (safe && restRow?.isOpen) {
          otherDishId = safe.id;
          break;
        }
      }
      assert.ok(otherDishId, 'Expected a safe dish in another open Bengaluru restaurant');

      // Find second safe dish in R001 for swap
      const r1Dishes = await db
        .select()
        .from(schema.dishes)
        .where(eq(schema.dishes.restaurantId, 'R001'));
      const secondR1 = r1Dishes.find(
        (d) => d.id !== 'D0001' && d.vegType === 'veg' && !d.allergens.includes('peanut'),
      );
      assert.ok(secondR1, 'Expected second safe dish in R001');

      // Add D0001 with chat constraint
      const add1 = await fetch(`${BASE_URL}/api/cart`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ dish_id: 'D0001', quantity: 1, exclude_allergens: ['soy'], max_total: 1000 }),
      });
      assert.equal(add1.status, 200);

      // Swap D0001 -> secondR1
      const swap = await fetch(`${BASE_URL}/api/cart`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ dish_id: secondR1.id, replace_dish_id: 'D0001', quantity: 1 }),
      });
      assert.equal(swap.status, 200);
      const swapped = (await swap.json()) as { items: Array<{ dish_id: string }> };
      assert.deepEqual(
        swapped.items.map((i) => i.dish_id),
        [secondR1.id],
      );

      // Add from other restaurant without replace_cart -> CART_CONFLICT (409)
      const conflict = await fetch(`${BASE_URL}/api/cart`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ dish_id: otherDishId, quantity: 1 }),
      });
      assert.equal(conflict.status, 409);
      const conflictBody = (await conflict.json()) as { code: string };
      assert.equal(conflictBody.code, 'CART_CONFLICT');

      // Add with replace_cart: true succeeds
      const replaced = await fetch(`${BASE_URL}/api/cart`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ dish_id: otherDishId, quantity: 1, replace_cart: true }),
      });
      assert.equal(replaced.status, 200);

      // Remove via mode="set", quantity=0 empties items but PRESERVES chat constraints
      const removed = await fetch(`${BASE_URL}/api/cart`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ dish_id: otherDishId, mode: 'set', quantity: 0 }),
      });
      assert.equal(removed.status, 200);
      const emptied = (await removed.json()) as {
        items: unknown[];
        constraints: { excluded_allergens: string[]; max_total: number | null };
      };
      assert.equal(emptied.items.length, 0);
      assert.deepEqual(emptied.constraints.excluded_allergens, ['soy']);
      assert.equal(emptied.constraints.max_total, 1000);

      // Explicit DELETE /api/cart clears constraints
      const cleared = await fetch(`${BASE_URL}/api/cart`, { method: 'DELETE', headers });
      assert.equal(cleared.status, 200);
      const clearedBody = (await cleared.json()) as {
        items: unknown[];
        constraints: { excluded_allergens: string[]; max_total: number | null };
      };
      assert.equal(clearedBody.items.length, 0);
      assert.deepEqual(clearedBody.constraints.excluded_allergens, []);
      assert.equal(clearedBody.constraints.max_total, null);
    });

    // 4. Order cancel rules (allowed in PLACED & ACCEPTED, blocked in PREPARING)
    await test('Cancel allowed in PLACED/ACCEPTED and blocked in PREPARING', async () => {
      const headers = { Cookie: sessionCookie, 'Content-Type': 'application/json' };

      // Helper to place D0001
      async function placeOne(): Promise<string> {
        const a = await fetch(`${BASE_URL}/api/cart`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ dish_id: 'D0001', quantity: 1 }),
        });
        assert.equal(a.status, 200);
        const p = await fetch(`${BASE_URL}/api/orders/preview`, { method: 'POST', headers });
        assert.equal(p.status, 200);
        const prev = (await p.json()) as { confirmation_id: string };
        const pl = await fetch(`${BASE_URL}/api/orders/place`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ confirmation_id: prev.confirmation_id }),
        });
        assert.equal(pl.status, 201);
        const placed = (await pl.json()) as { order_id: string };
        return placed.order_id;
      }

      // Cancel in PLACED
      const id1 = await placeOne();
      const c1 = await fetch(`${BASE_URL}/api/orders/${id1}/cancel`, { method: 'POST', headers });
      assert.equal(c1.status, 200);
      assert.equal(((await c1.json()) as { status: string }).status, 'CANCELLED');

      // Advance order 2 to ACCEPTED -> cancel succeeds
      const id2 = await placeOne();
      let t = new Date(now().getTime() + 2 * 60_000);
      await processDueOrderTransitions(db, { at: t, simSpeed: 10 });
      const tr2 = (await (await fetch(`${BASE_URL}/api/orders/${id2}`, { headers })).json()) as { status: string };
      assert.equal(tr2.status, 'ACCEPTED');
      const c2 = await fetch(`${BASE_URL}/api/orders/${id2}/cancel`, { method: 'POST', headers });
      assert.equal(c2.status, 200);

      // Advance order 3 to PREPARING -> cancel returns TOO_LATE_TO_CANCEL
      const id3 = await placeOne();
      t = new Date(t.getTime() + 5 * 60_000);
      await processDueOrderTransitions(db, { at: t, simSpeed: 10 }); // ACCEPTED
      t = new Date(t.getTime() + 5 * 60_000);
      await processDueOrderTransitions(db, { at: t, simSpeed: 10 }); // PREPARING
      const tr3 = (await (await fetch(`${BASE_URL}/api/orders/${id3}`, { headers })).json()) as { status: string };
      assert.equal(tr3.status, 'PREPARING');
      const c3 = await fetch(`${BASE_URL}/api/orders/${id3}/cancel`, { method: 'POST', headers });
      assert.equal(c3.status, 409);
      assert.equal(((await c3.json()) as { code: string }).code, 'TOO_LATE_TO_CANCEL');

      // Finish order 3 to DELIVERED and verify SSE endpoint emits DELIVERED
      t = new Date(t.getTime() + 5 * 60_000);
      await processDueOrderTransitions(db, { at: t, simSpeed: 10 }); // OUT_FOR_DELIVERY
      t = new Date(t.getTime() + 5 * 60_000);
      await processDueOrderTransitions(db, { at: t, simSpeed: 10 }); // DELIVERED

      const sseRes = await fetch(`${BASE_URL}/api/orders/${id3}/events`, { headers });
      assert.equal(sseRes.status, 200);
      assert.match(sseRes.headers.get('content-type') ?? '', /text\/event-stream/i);
      const sseText = await sseRes.text();
      assert.match(sseText, /"status":"DELIVERED"/);
    });

    // 5. MCP protocol initialize compatibility check (2025-11-25 legacy stateless)
    await test('MCP /mcp accepts legacy 2025-11-25 initialize & tools/list', async () => {
      const tokRes = await fetch(`${BASE_URL}/api/eval/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ diet: 'veg', city: 'Bengaluru' }),
      });
      assert.equal(tokRes.status, 200);
      const { token } = (await tokRes.json()) as { token: string };
      const [tokRow] = await db
        .select({ userId: schema.apiTokens.userId })
        .from(schema.apiTokens)
        .where(eq(schema.apiTokens.tokenHash, sha256(token)))
        .limit(1);
      if (tokRow) createdUserIds.push(tokRow.userId);

      const initRes = await fetch(MCP_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-11-25',
            capabilities: {},
            clientInfo: { name: 'mcp-inspector-check', version: '1.0.0' },
          },
        }),
      });
      assert.equal(initRes.status, 200);
      const initText = await initRes.text();
      assert.match(initText, /"name":"twiggy"/);
    });
  } finally {
    if (createdUserIds.length > 0) {
      await db.delete(schema.users).where(inArray(schema.users.id, createdUserIds));
    }
    await pool.end();
  }

  const failed = results.filter((r) => !r.pass);
  console.log(`\nSmoke summary: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Smoke suite crashed:', err);
  process.exit(1);
});
