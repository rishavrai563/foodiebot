# Twiggy Genie

AI-powered food ordering system for Twiggy: a Commerce API with safety guardrails, a Streamable HTTP MCP server (`/mcp` with 8 tools), and Genie — a streaming web agent with confirmation gating, live SSE tracking, voice ordering, and Hinglish support.

**Live app:** https://foodiebot-pied.vercel.app
**API / MCP:** https://foodiebot-api.onrender.com (MCP endpoint: `/mcp`)

## Feature Status

| Requirement | Area | Status | Notes |
| --- | --- | --- | --- |
| M1 | Auth and profile | Done | Argon2id signup/login/logout, HttpOnly SameSite=Lax cookie, `/profile`, MCP token create/list/revoke, per-user isolation |
| M2 | Commerce API | Done | Search filters, IST hours across midnight, Haversine ETA, single-restaurant cart, `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` simulator (`FOR UPDATE SKIP LOCKED`), closed-restaurant rules |
| M3 | MCP server (`/mcp`) | Done | Exact 8 tools, typed Zod v4 schemas, bearer auth (`401`), Origin check (`403`), single-use confirmation gate, 17/17 red-team passing |
| M4 | Genie agent | Done | Real MCP client, `place_order` excluded from LLM, `IDLE → AWAITING_CONFIRM → AWAITING_EXTRA` state machine, multi-turn edits, clarifying question |
| M5 | Guardrails in code | Done | Pure `checkDish()` engine: diet, allergens + synonyms (incl. Hindi), unknown allergens, city bounds, closed restaurants, explicit vs soft budget, >₹2,000 gate, zero `description` injection leakage |
| M6 | Evals | Done | `evals/src/eval.ts` ran 55 cases (40 intents + 9 extra + 6 Hinglish): **51/55 (93%)**, **0 constraint violations** — see [evals/report.md](evals/report.md) |
| G1 | Streaming + tool trace | Done | NDJSON streaming in `/chat` + collapsible `ToolTrace` (name, status, ms, input/output JSON) |
| G2 | Preference memory | Done | `getUsualOrderSummary` injected into Genie context + starter prompt (no extra MCP tool) |
| G3 | Live order tracking (SSE) | Done | `GET /api/orders/:id/events` + live `OrderTracker` in chat and sidebar **Orders** tab |
| Bonus | Voice ordering | Done | Browser Web Speech API (`SpeechRecognition` + `speechSynthesis`), `en-IN` / `hi-IN` toggle, graceful fallback |
| Bonus | Hinglish | Done | Hinglish system guidance, Hindi allergen synonyms (`moongfali`, `doodh`, `anda`), Hinglish affirmative/cancel phrases, 6 Hinglish eval cases |

## Local Setup

1. Copy `.env.example` to `.env` and fill in:
   - `MODEL_API_KEY` (Google Gemini key; never commit `.env`)
   - `MODEL_ID` (use `gemini-3.5-flash-lite`; `gemini-2.5-flash` returns 404 for new keys)
   - `SESSION_SECRET` (random 32-byte hex)
2. Start PostgreSQL: `docker compose up -d`
3. Install dependencies: `pnpm install`
4. Push schema and seed dataset: `pnpm db:push && pnpm seed`
5. Start API (`:8787`) and Web (`:3000`) together: `pnpm dev`

## Environment Variables (`.env.example`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://twiggy:twiggy@localhost:5432/twiggy_genie` | Postgres connection string |
| `SESSION_SECRET` | — | Session secret |
| `PUBLIC_API_URL` | `http://localhost:8787` | API origin used by Next.js rewrites and Genie MCP client |
| `ALLOWED_ORIGINS` | `http://localhost:3000,http://localhost:6274` | Allowed CORS/MCP `Origin` headers (absent `Origin` allowed) |
| `MODEL_PROVIDER` | `google` | LLM provider |
| `MODEL_ID` | `gemini-3.5-flash-lite` | Gemini model with tool calling |
| `MODEL_API_KEY` | — | Gemini API key (local `.env` only) |
| `ENFORCE_HOURS` | `true` | Enforce opening hours in `Asia/Kolkata` |
| `SIM_SPEED` | `10` | Order lifecycle acceleration divisor |
| `TRAVEL_KMPH` | `25` | Travel speed for ETA calculation |
| `ETA_BUFFER_MIN` | `5` | Fixed buffer added to ETA |
| `HIGH_VALUE_INR` | `2000` | Threshold requiring second confirmation |
| `EVAL_NOW` | empty | Optional ISO timestamp override (evals only) |

## Test Logins (seeded by `pnpm seed`)

All demo accounts contain no real personal data. Default password: `twiggy-demo-2026` (override via `DEMO_ACCOUNT_PASSWORD`).

| Email | Diet | Allergens | City | Default Budget |
| --- | --- | --- | --- | --- |
| `veg@twiggy.demo` | `veg` | `peanut` | Bengaluru | ₹500 |
| `jain@twiggy.demo` | `jain` | none | Mumbai | ₹600 |
| `egg@twiggy.demo` | `eggetarian` | `shellfish` | Delhi | ₹500 |
| `nonveg@twiggy.demo` | `nonveg` | none | Hyderabad | ₹800 |

## Getting a Test MCP Token

```bash
curl -s -X POST http://localhost:8787/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

## MCP Client Configs

**MCP Inspector**

```bash
npx @modelcontextprotocol/inspector
```

Choose **Streamable HTTP**, URL `http://localhost:8787/mcp`, and header `Authorization: Bearer <TOKEN>`.

**Cursor (`.cursor/mcp.json`)**

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "http://localhost:8787/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

**Claude Desktop (`claude_desktop_config.json`, via `mcp-remote`)**

```json
{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "http://localhost:8787/mcp",
        "--header",
        "Authorization: Bearer <TOKEN>"
      ]
    }
  }
}
```

## Verification & Eval Commands

- Typecheck all workspaces: `pnpm typecheck`
- Unit tests (rules, strict allergen phrases, clock, IST midnight hours, ETA, affirmative matching, search normalization, lifecycle): `pnpm test`
- Strict eval grader do-nothing baseline test: `pnpm --filter @twiggy/evals test:grader`
- Next.js production build: `pnpm --filter @twiggy/web build`
- Red-team MCP security suite (20 cases, with API running): `pnpm --filter @twiggy/evals redteam`
- REST/cookie/token/cart/cancel/SSE/MCP smoke suite (5 suites, with API running): `pnpm --filter @twiggy/evals smoke`
- Full strict end-to-end eval suite (40 intents + 9 extra + 6 Hinglish + 3 multi-turn, resumable & rate-limit aware): `pnpm eval`

### Latest Verified Results

- **Unit tests (`pnpm test`):** **19/19 passed**
- **Do-nothing eval baseline (`pnpm --filter @twiggy/evals test:grader`):** **0/40 passed** (both canned replies rejected)
- **MCP red-team (`evals/src/redteam.ts`):** **20/20 passed** against live local API (includes allergen phrase mapping, stored unknown fail-closed, persistent exclusions across empty/search/menu, `confirm_raise_budget`, two-step `place_order` recording both challenges on first call, elicitation-declaring client receiving normal confirmation errors without `INTERNAL_ERROR`, `spicy`/`biriyani` ranking without desserts, and all 8 injection checks)
- **API/SSE/Auth smoke (`evals/src/api-smoke.ts`):** **5/5 passed** against live local API
- **Strict end-to-end LLM eval (`evals/report.md`, `gemini-3.5-flash-lite`, `EVAL_NOW=2026-12-27T14:00:00Z`, commit `57584ed`):**

| Metric | Value |
| --- | --- |
| Task success (completed before daily quota) | **46/52 (88%)** |
| Task success (all attempted incl. quota error) | **46/53 (87%)** |
| Fulfillable (dataset intents, strict positive checks) | 18/23 (78%) |
| Unfulfillable (must name refusal reason) | **17/17 (100%)** |
| Extra (high-value + all 8 injected) | 8/9 (89%) — **8/8 injected passed** |
| Bonus: Hinglish (3/6 ran before RPD limit) | 3/3 (100%) |
| Multi-turn (3 cases) | Not run (Gemini 500 RPD quota exhausted) |
| Constraint violations (independent grader) | **0** |
| Avg tool calls / completed case | 3.19 |
| Latency p50 / p95 (completed cases) | 7464 ms / 25994 ms |
| Tokens (in / out) | 5,12,321 / 6,659 |
| Estimated cost (approx. list price) | $0.0404 |

Failures & unrun cases (0 safety violations):
- `intent-4`: asked a clarifying question *after* adding to cart (failed strict empty-cart rule).
- `intent-9`, `16`, `23`, `37` (`"jain food, gluten free"`): listed safe options after 1 `search_restaurants` call without adding to cart.
- `extra-high-value-pbm`: stopped after 2 tool calls without building the 10-item >₹2,000 cart.
- `hinglish-4`: hit Gemini free-tier daily quota (`GenerateRequestsPerDayPerProjectPerModel-FreeTier`, limit `500`).
- Unrun due to daily quota: `hinglish-5`, `hinglish-6`, `multi-make-it-two`, `multi-swap-less-spicy`, `multi-switch-restaurant`. See [evals/report.md](evals/report.md) for per-case details.

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md) for the system diagram, 12-table schema, confirmation sequence diagram, guardrail layers, and trade-offs.

## Assumptions

- Users without coordinates receive the centroid of their city's restaurants (no external geocoding service).
- City aliases (`Bangalore`, `New Delhi`, `Bombay`, `Madras`) are normalized; unknown cities return `400`.
- ETA = `prep_minutes + ceil(haversine_km / TRAVEL_KMPH * 60) + ETA_BUFFER_MIN` (defaults: 25 km/h, 5 min buffer).
- Order total = sum of `price * quantity` (no delivery fee or tax).
- Profile budget is soft (defaults `max_price` in search; exceeding requires `confirm_over_budget: true`). Explicit `max_total` on the cart is a hard cap (`BUDGET_EXCEEDED`).
- Restaurant `description` is excluded from all catalog, menu, and agent projections.

## Known Limits

- **Night testing (`02:00–10:00 IST`):** With `ENFORCE_HOURS=true`, all restaurants are closed between `02:00` and `10:00 IST`. Set `ENFORCE_HOURS=false` if judges expect daytime availability during night hours.
- **External MCP confirmation:** The server enforces a persisted two-step challenge (`high_value_challenged_at` and `over_budget_challenged_at` recorded together on the first call) and fresh single-use `confirmation_id` binding, **but cannot prove an external MCP client's user agreed**.
- **Gemini free tier:** `gemini-3.5-flash-lite` enforces `15` req/min and `500` req/day on free tier; `pnpm eval` caches progress and backs off on `429`.
- **Browser voice API:** Requires a browser supporting `SpeechRecognition` (e.g., Chrome/Edge); unsupported browsers gracefully hide the mic button while keeping text chat.

## AI Usage Log

| Date (IST) | AI Tool | What it produced | What the human changed / checked |
|---|---|---|---|
| 2026-12-23 | Antigravity | `.gitignore`, `.env.example`, dataset copy into `data/`, Phase 1 pnpm monorepo scaffold, Docker Compose Postgres config, Drizzle DB schema, idempotent seed script, Hono API `/health` route and Dockerfile | Configured Git authentication and Docker Desktop, approved Node v25.4.0 and `pnpm@10` installation, and checked that the seed data contained 120 restaurants and 3,000 dishes. |
| 2026-12-23 | Antigravity | Phase 2 core domain modules (`errors`, `clock`, `geo`, `rules`, `schemas`, `auth`, `catalog`, `cart`, `orders`, `simulator`), 16 Vitest unit tests, Hono REST API routes, rate-limited `/api/eval/token`, and SSE order events | Reviewed the business-rule implementation in `rules.ts`, considered budget, ETA and cancellation constraints, checked the order simulation lifecycle, and tested cart operations, including dish substitutions and allergen-related constraints. |
| 2026-12-23 | Antigravity | Phase 3 Streamable HTTP MCP server (`/mcp`) with 8 tools, bearer authentication, Origin checks, typed Zod v4 schemas, structured error codes, and a 17-case MCP red-team suite (17/17 passed); removed duplicate `drizzle-orm` peers | Reviewed the MCP tool structure and authentication approach, tested tool interactions using MCP Inspector, and checked edge cases involving confirmation ID reuse and ordering from closed restaurants. |
| 2026-12-24 | Antigravity | Added `evals/src/api-smoke.ts` covering authentication, MCP token creation/use/revocation, cart conflicts, swaps, removals, cancellation rules, SSE streams and MCP handshake; added README test logins, curl examples, MCP Inspector/Cursor/Claude Desktop configurations, and fixed the clock helper | Started Docker Desktop and verified the local API smoke tests (5/5) and MCP red-team tests (17/17). Checked the authentication flow, token lifecycle and API behaviour. |
| 2026-12-25 | Antigravity | Built Phase 4 Next.js 16 web app (`apps/web`): homepage, login, signup, profile, chat interface, streaming NDJSON, collapsible tool trace, confirmation cards, live cart panel, SSE order tracker, and `apps/web/src/lib/agent.ts` with MCP integration, confirmation gate and usual-order memory; switched default model to `gemini-3.5-flash-lite` and improved API connection error messages | Tested signup and login locally, interacted with the chat and cart interfaces, checked the confirmation flow to ensure orders could not be placed without explicit approval, and requested that all changes remain uncommitted for review. |
| 2026-12-27 | Antigravity | Phase 5–7: resumable, rate-limit-aware evaluation runner with independent graders (40 intents, 9 additional high-value/injection cases and 6 Hinglish cases); browser-based voice input/output, Hinglish support, Hindi allergen synonyms, Orders tab, `ARCHITECTURE.md` and finalized `README.md` | Started Docker Desktop, reviewed the evaluation results (51/55, with 0 constraint violations), checked failed evaluation cases and grading outcomes, tested voice and Hinglish interactions, and requested that all changes remain uncommitted until manually reviewed. |
| 2026-12-27 | Antigravity | Redesigned `apps/web` (`globals.css`, `layout.tsx`, `page.tsx`, `AppHeader`, `CartPanel`, `/login`, `/signup`, `/chat`) using the duplicated Figma UI kit palette (`#03081F`, `#FC8A06`, `#028643`), `Poppins` font, pill CTAs, emerald basket header, and stacked notification hero; verified `next build` passes | Duplicated the Figma Community UI kit to drafts and connected the Figma plugin |
| 2026-12-27 | Antigravity | Implemented 7 security & eval hardening fixes as separate commits (`c838966`–`57584ed`): strict allergen phrase mapping & fail-closed unknown terms, persistent chat exclusions/`max_total`, `confirm_raise_budget`, persisted two-step `place_order` challenges + MCP elicitation, expanded English/Hinglish affirmatives, `spicy`/spelling search normalization, and strict positive/multi-turn evals (`0/40` do-nothing baseline); verified `typecheck`, `19/19` unit, `5/5` smoke, `19/19` red-team, and `46/52` strict eval (`0` constraint violations, halted at 500 RPD quota) | Directed all 7 fixes and reviewed final eval results |
| 2026-12-27 | Antigravity | Single commit fixing 4 review items: removed MCP elicitation from `place_order` (+ red-team case & docs update), recorded both high-value and over-budget challenge timestamps together on first `place_order` call (+ updated `agent.ts` & tests), ranked dish-name matches above restaurant-name-only matches in search, and clarified soft `default_budget` + proactive dish selection/language matching in Genie prompt; verified `typecheck`, `19/19` unit, `5/5` smoke, `20/20` red-team (Gemini 500 RPD quota blocked LLM re-run) | Directed all 4 fixes in a single commit |
