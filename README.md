# Twiggy Genie

AI-powered food ordering system for Twiggy: Commerce API, Streamable HTTP MCP server (`/mcp`), and Genie web agent.

## Status

In active development (Phase 1 scaffolded).

| Area | Status |
| --- | --- |
| M1 Auth and profile | Not started |
| M2 Commerce API | Not started |
| M3 MCP server | Not started |
| M4 Genie agent | Not started |
| M5 Guardrails in code | Not started |
| M6 Evals | Not started |
| G1 Streaming + tool trace | Not started |
| G2 Preference memory | Not started |
| G3 Live order tracking (SSE) | Not started |
| Bonus: Voice / Hinglish | Not started |

## Local setup

1. Copy `.env.example` to `.env` and fill in `MODEL_API_KEY` and `SESSION_SECRET`.
2. Start PostgreSQL: `docker compose up -d`
3. Install dependencies: `pnpm install`
4. Push schema & seed dataset: `pnpm db:push && pnpm seed`
5. Start services: `pnpm dev`

## Assumptions

(Updated as domain decisions are implemented.)

## AI usage log

| Date (IST) | AI Tool | What it produced | What the human changed / checked |
| --- | --- | --- | --- |
| 2026-12-23 | Antigravity | `.gitignore`, `.env.example`, dataset copy into `data/`, Phase 1 pnpm monorepo scaffold, Docker Compose Postgres config, Drizzle DB schema, idempotent seed script, Hono API `/health` route & Dockerfile | Configured Git auth, started Docker Desktop, approved Node v25.4.0 and `pnpm@10` install; requested keeping `Twiggy_Genie_instructions.md` local-only |
