# Twiggy Genie — Architecture

Twiggy Genie separates domain safety, HTTP/MCP transport, and the LLM agent so every diet, allergen, budget, city, and confirmation rule is enforced deterministically in server code rather than relying on prompts.

## System Diagram

```mermaid
flowchart LR
  subgraph Clients
    WebUser["Browser User (Next.js UI + Voice)"]
    ExtClient["External MCP Client (Cursor / Claude / Inspector / Hidden Tests)"]
  end

  subgraph Web["apps/web (Next.js 16, :3000)"]
    UI["/signup, /login, /profile, /chat"]
    ChatRoute["POST /api/chat (NDJSON Stream)"]
    Genie["Genie Agent (AI SDK 7 + Gemini)"]
  end

  subgraph API["apps/api (Hono 5, :8787)"]
    REST["REST API + SSE /api/orders/:id/events"]
    EvalTok["POST /api/eval/token (rate-limited)"]
    MCP["Streamable HTTP /mcp (8 tools)"]
    Worker["Order Simulator Worker (2s poll)"]
  end

  subgraph Core["packages/core (no HTTP)"]
    Rules["rules.ts (checkDish, synonyms)"]
    Domain["catalog, cart, orders, auth, geo, clock"]
    DB["Postgres 16 + Drizzle ORM"]
  end

  WebUser --> UI
  UI -->|"rewrites (same-origin cookie)"| REST
  UI --> ChatRoute
  ChatRoute --> Genie
  Genie -->|"Bearer token (7 tools only)"| MCP
  Genie -.->|"Server gate only (place_order)"| MCP
  ExtClient --> EvalTok
  ExtClient -->|"Bearer token"| MCP
  REST --> Domain
  MCP --> Domain
  EvalTok --> Domain
  Domain --> Rules
  Domain --> DB
  Worker -->|"FOR UPDATE SKIP LOCKED"| DB
```

## Monorepo Layout

- `packages/core`: Pure domain logic, Drizzle schema (12 tables), Zod v4 schemas, clock/IST hours, Haversine ETA, `checkDish` safety engine, auth, catalog, cart, orders, and restart-safe simulator. Contains no HTTP or LLM dependencies.
- `apps/api`: Hono server exposing REST endpoints, SSE order tracking (`/api/orders/:id/events`), rate-limited `POST /api/eval/token`, Streamable HTTP `/mcp` (exact 8 tools), and the background order-status simulator worker.
- `apps/web`: Next.js 16 App Router UI (`/`, `/signup`, `/login`, `/profile`, `/chat`), browser Voice I/O (Web Speech API), NDJSON streaming chat route (`/api/chat`), and the Genie agent loop (`src/lib/agent.ts`).
- `evals`: Direct MCP red-team security suite (`src/redteam.ts`), end-to-end API/SSE/auth smoke suite (`src/api-smoke.ts`), and resumable eval runner with independent graders (`src/eval.ts`).
- `data`: Dataset files copied from `twiggy_genie_v1` (120 restaurants, 3,000 dishes, 40 intents).

## Data Model (PostgreSQL)

All monetary amounts are integer rupees. All timestamps are `timestamptz`.

| Table | Purpose |
| --- | --- |
| `users` | Account credentials (nullable for eval users), `diet`, `allergens[]`, `budget`, `city`, `address`, `lat`, `lng`, `profile_version`, `is_eval` |
| `sessions` | SHA-256 hashed cookie session tokens with expiry |
| `api_tokens` | SHA-256 hashed 32-byte MCP bearer tokens with expiry and `revoked_at` |
| `restaurants` | Dataset fields (`R001`–`R120`), parsed `open_min`/`close_min` (IST), `flagged` injection marker |
| `dishes` | Dataset fields (`D0001`–`D3000`), indexed by `restaurant_id`, `spice_level` 0–5 |
| `carts` | One per user, single restaurant at a time, monotonic `version`, `excluded_allergens[]`, `max_total` |
| `cart_items` | `(cart_id, dish_id)` unique composite key, `quantity` |
| `confirmations` | SHA-256 hashed 128-bit single-use ids bound to `user_id`, `cart_id`, `cart_version`, `profile_version`, `total`, 5-min `expires_at`, `used_at`, `high_value_challenged_at`, `over_budget_challenged_at`, `order_id` |
| `orders` | Order snapshot (`delivery_address`, `lat`, `lng`, `total`, `eta_minutes`, `prep_minutes`, `travel_minutes`, `status`, `next_transition_at`) |
| `order_items` | Line-item snapshot (`dish_id`, `name`, `unit_price`, `quantity`) |
| `order_events` | Ordered status timeline (`serial id`, `order_id`, `status`, `at`) |
| `chat_sessions` | Persisted chat history (`messages jsonb`) and confirmation gate state (`pending jsonb`) |

## Confirmation Flow

```mermaid
sequenceDiagram
  actor User
  participant Gate as Server Gate (agent.ts)
  participant LLM as Genie LLM (7 tools)
  participant MCP as /mcp Server
  participant DB as PostgreSQL

  User->>Gate: "Order spicy dosa under 400"
  Gate->>LLM: Prompt + DB cart (no place_order tool)
  LLM->>MCP: search_restaurants / add_to_cart / preview_order
  MCP->>DB: Insert confirmations row (hashed, 5m TTL)
  MCP-->>Gate: confirmation_id + flags + preview
  Gate-->>User: Show preview card (state: AWAITING_CONFIRM)

  alt User says "yes but make it two" or "yes, without onion"
    User->>Gate: Non-affirmative edit
    Gate->>Gate: Drop pending confirmation_id
    Gate->>LLM: Forward edit to model
  else User says "yes", "yes please", "yes, place it", "haan kardo" / clicks Confirm
    alt High-value (>₹2,000) or over profile budget
      Gate->>MCP: First place_order(id) -> persists *_challenged_at, returns *_CONFIRMATION_REQUIRED
      Gate-->>User: Ask second confirmation (state: AWAITING_EXTRA)
      User->>Gate: Second "yes" / Confirm anyway
      Gate->>MCP: place_order(id, confirm_high_value, confirm_over_budget)
    else Normal order
      Gate->>MCP: place_order(id)
    end
    MCP->>DB: TX + SELECT ... FOR UPDATE on confirmation row
    MCP->>DB: Re-run checkDish, verify persisted *_challenged_at + flags, create order, mark used, clear cart
    MCP-->>User: Order PLACED + live SSE tracking
  end
```

For high-value (`> HIGH_VALUE_INR`) and over-budget orders, the **first** `place_order` call on a confirmation **always** returns `HIGH_VALUE_CONFIRMATION_REQUIRED` or `OVER_BUDGET_CONFIRMATION_REQUIRED` even if the flags are already passed, and **persists both** `high_value_challenged_at` and `over_budget_challenged_at` (as applicable) on the `confirmations` row by returning `{ ok: false, error }` from the transaction instead of throwing. A subsequent call succeeds only when **all** required flags are set. Note: the server cannot prove an external MCP client's user actually agreed.

Two concurrent `place_order` calls with the same `confirmation_id` serialize on the PostgreSQL `FOR UPDATE` row lock; the first succeeds and creates one order, while the second receives `CONFIRMATION_USED`.

## Guardrails (Defense in Depth)

1. **Single pure rule engine (`packages/core/src/rules.ts`):** `checkDish()` is called on `search_restaurants`, `get_menu`, `add_to_cart`, `preview_order`, and `place_order`. It enforces diet (`veg`, `jain`, `eggetarian`, `nonveg`), city boundaries, closed restaurants (`is_open` + IST hours across midnight), missing allergen fields, canonical + phrase/synonym allergens (`"peanut allergy"`, `"lactose intolerance"`, `"dairy products"`, `"peanut-free"`, Hindi terms `moongfali`, `doodh`, `anda`, and `seafood` fish-in-name check). Unmapped terms are rejected with `INVALID_INPUT` at signup, profile update, `/api/eval/token`, and `exclude_allergens`; any already-stored unknown term **fails closed** (`ALLERGEN_BLOCKED`) instructing the user to fix their profile.
2. **Persistent chat-only constraints:** `excluded_allergens` (union only) and `max_total` stay stored on the cart even when emptied via `quantity: 0` or replaced via `replace_cart: true`, and are cleared **only** after a placed order or explicit `clearCart()`. Both `search_restaurants` and `get_menu` enforce stored cart exclusions.
3. **Budget separation & monotonic cap:** Explicit `max_total` on the cart is a hard cap (`BUDGET_EXCEEDED`) and may only be lowered unless `confirm_raise_budget: true` is passed. Profile `budget` is a soft cap requiring two-step `confirm_over_budget: true`. Orders above `HIGH_VALUE_INR` (`2000`) require two-step `confirm_high_value: true`.
4. **Search normalization without safety bypass:** `parseSearchQuery()` treats `"spicy"`/`"teekha"` as `min_spice >= 3` and normalizes common spellings (`biriyani`, `briyani`, `panir`, `chiken`, `masla`, `dosai`). `checkDish()` always runs before query/spice/price/ETA filters.
5. **Prompt-injection isolation:** Restaurant `description` is never selected in safe catalog projections, so none of the 8 injected descriptions ever enter REST catalog endpoints, MCP outputs, or LLM prompts. Furthermore, no tool can edit a user's address or profile.
6. **LLM tool restriction:** Genie receives only 7 MCP tools; `place_order` is invoked solely by server code after explicit confirmation (`isPureAffirmative` accepts `"yes please"`, `"yes, place it"`, `"yes place the order"`, `"haan kardo"`, while rejecting edits like `"yes but make it two"` and `"yes, without onion"`).
7. **Per-user isolation:** User ID comes solely from the verified session cookie or bearer token; no tool accepts `user_id`, and every DB query filters by `user.id`. Accessing another user's order returns `NOT_FOUND`.

## Key Trade-Offs

- **Hono + Next.js split:** Keeps `/mcp`, `/api/eval/token`, and the long-running simulator worker on a single stateless-friendly Node server deployable to Render/Railway/Fly, while Next.js handles UI and streaming chat with same-origin cookie rewrites.
- **No external geocoding:** Missing user coordinates fall back to the city's restaurant centroid — zero external API dependency and deterministic ETAs.
- **Web Speech API for Voice:** Zero server audio cost and instant streaming transcripts in Chrome/Edge (`en-IN` and `hi-IN`), with graceful fallback when unsupported.
- **External MCP client limitation:** A server cannot cryptographically prove an external MCP client (Cursor, Claude Desktop, hidden test harness) showed the preview to a human; it enforces that `place_order` cannot run without a fresh, valid, single-use `confirmation_id` from `preview_order` plus explicit high-value/over-budget flags.
