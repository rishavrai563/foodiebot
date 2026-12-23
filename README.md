# Twiggy Genie

AI-powered food ordering system for Twiggy: Commerce API, Streamable HTTP MCP server (`/mcp`), and Genie web agent.

## Status

In active development (Phase 3 complete).

| Area | Status |
| --- | --- |
| M1 Auth and profile | Done (API + core; web UI in Phase 4) |
| M2 Commerce API | Done (verified end-to-end to DELIVERED) |
| M3 MCP server | Done (`/mcp`, 8 tools, 17/17 red-team passing) |
| M4 Genie agent | Not started (Phase 4) |
| M5 Guardrails in code | Done (verified by unit + 17/17 red-team tests) |
| M6 Evals | Not started (Phase 5) |
| G1 Streaming + tool trace | Not started |
| G2 Preference memory | Core helper ready (`getUsualOrderSummary`) |
| G3 Live order tracking (SSE) | API endpoint ready (`GET /api/orders/:id/events`) |
| Bonus: Voice / Hinglish | Not started |

## Local setup

1. Copy `.env.example` to `.env` and fill in `MODEL_API_KEY` and `SESSION_SECRET`.
2. Start PostgreSQL: `docker compose up -d`
3. Install dependencies: `pnpm install`
4. Push schema & seed dataset: `pnpm db:push && pnpm seed`
5. Start services: `pnpm dev`

## Assumptions

- Users without coordinates receive the centroid of their city's restaurants (no external geocoding service).
- City aliases (`Bangalore`, `New Delhi`, `Bombay`, `Madras`) are normalized; unknown cities are rejected with 400.
- ETA = `prep_minutes + ceil(haversine_km / TRAVEL_KMPH * 60) + ETA_BUFFER_MIN` (defaults: 25 km/h, 5 min buffer).
- Order total = sum of `price * quantity` (no delivery fee or tax).
- Profile budget is soft (defaults `max_price` in search; exceeding requires `confirm_over_budget: true`). Explicit `max_total` on the cart is a hard cap (`BUDGET_EXCEEDED`).
- Restaurant `description` is never returned by any catalog/menu/agent endpoint.

## AI usage log

| Date (IST) | AI Tool | What it produced | What the human changed / checked |
| --- | --- | --- | --- |
| 2026-12-23 | Antigravity | `.gitignore`, `.env.example`, dataset copy into `data/`, Phase 1 pnpm monorepo scaffold, Docker Compose Postgres config, Drizzle DB schema, idempotent seed script, Hono API `/health` route & Dockerfile | Configured Git auth, started Docker Desktop, approved Node v25.4.0 and `pnpm@10` install; requested keeping `Twiggy_Genie_instructions.md` local-only |
| 2026-12-23 | Antigravity | Phase 2 core domain (`errors`, `clock`, `geo`, `rules`, `schemas`, `auth`, `catalog`, `cart`, `orders`, `simulator`), 16 Vitest unit tests, Hono REST API routes, rate-limited `/api/eval/token`, SSE `/api/orders/:id/events`, verified full order lifecycle to `DELIVERED` | Pending review |
| 2026-12-23 | Antigravity | Phase 3 Streamable HTTP MCP server (`/mcp`) with exact 8 tools, bearer auth + Origin check, typed Zod v4 schemas, structured error codes, and 17-case MCP red-team suite (`evals/src/redteam.ts`, 17/17 passed); removed duplicate `drizzle-orm` peers | Pending review (MCP Inspector check optional) |
