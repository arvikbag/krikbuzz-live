# Krikbuzz Live

Krikbuzz Live is a real-time cricket match centre. A server-side ball-by-ball simulator drives the
live match, every delivery is persisted with a per-match sequence number and broadcast over
Socket.IO, and the web app renders the live score, scorecard, commentary, statistics, predictions,
fan chat, and an admin console. AI features are grounded in the verified match record.

- **Live Web App (Vercel):** https://krikbuzz-arvik.vercel.app
- **Live Match Centre:** https://krikbuzz-arvik.vercel.app/matches/demo
- **Live API & WebSocket Server (Railway):** https://api-production-8d529572.up.railway.app
- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn-style components
- **Backend:** Express, Socket.IO, Prisma, PostgreSQL, Zod-validated contracts (`packages/shared`)
- **Auth:** JWT access tokens with refresh-token rotation (httpOnly cookie)
- **Optional:** Redis Socket.IO adapter, external AI providers (Gemini, Groq, OpenRouter)

See [ARCHITECTURE.md](ARCHITECTURE.md) for the design. Reference docs:
[API](docs/API.md) · [WebSocket](docs/WEBSOCKET.md) · [Database](docs/DATABASE.md) · [Deployment](docs/DEPLOYMENT.md)

---

## Quick start (local development)

Requirements: Node.js 20+, npm 10+. Docker is optional.

```bash
# 1. Install all workspaces from the repo root
npm install

# 2. Local PostgreSQL (native binaries shipped with the embedded-postgres package, data in .local-pg)
npm run pg:start --workspace=@krikbuzz/api

# 3. Environment: copy the template and fill in secrets
cp .env.example .env
cp .env apps/api/.env                 # the API loads .env from its working directory (apps/api)
#   Generate JWT secrets:  node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"

# 4. Schema and seed (idempotent: creates the demo match "demo")
npm run db:setup --workspace=@krikbuzz/api

# 5. Run the API (port 4000) and the web app (port 3000)
npm run dev --workspace=@krikbuzz/api
npm run dev --workspace=@krikbuzz/web  # or: build + start for a production-like run
```

Open http://localhost:3000 and the demo match at http://localhost:3000/matches/demo.

The simulator starts automatically with the API (`SIMULATOR_ENABLED=true`). It plays one ball at
least every 3 seconds (`BALL_INTERVAL_MS`, default 2500) and restarts a finished demo match after
`MATCH_RESTART_DELAY_MS` (default 90 s).

### Seeded development accounts (local only, change for any shared environment)

| Role  | Email                   | Password    |
|-------|-------------------------|-------------|
| User  | `demo@krikbuzz.live`    | `Demo123!`  |
| Admin | `admin@krikbuzz.live`   | `Admin123!` |

Public registration always creates a `USER` account. Roles cannot be changed through any public
endpoint; admins are created by the seed or directly in the database.

### Docker (optional)

```bash
docker compose up --build     # PostgreSQL, Redis, API, web
```

The Dockerfiles and compose file are written but **have not been built or run in this environment**
(Docker is not available here). See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## Features

| Area | What it does |
|------|--------------|
| Live match centre | Scoreboard, ball feed, scorecard, commentary, statistics (run-rate chart), players panel, six tabs |
| Simulator | Server-side, seeded RNG, persists each delivery in a transaction, then broadcasts; pause, resume, stop, reset |
| Realtime | Socket.IO rooms per match, per-match `seq`, de-duplication, gap detection, replay from `lastSeq`, snapshot after replay |
| AI commentary | Generated after the ball is broadcast; never delays the score update |
| Ask the Match | Answers from verified match state; reports the score, run rate, and other facts it can verify |
| AI predictions | Probability and projected score from live match state, with the factors listed |
| Predictions | Server-side validation, one answer per question, locks, duplicate prevention (409), idempotent scoring |
| Leaderboards | Global and per-match, updated after scoring |
| Fan chat | Authenticated, rate-limited, duplicate-checked; moderation holds uncertain messages for admin review |
| Admin | Create and update matches, simulator controls, chat moderation queue, AI usage, system health and connections |

## Verification status (honest summary)

Everything below was run in this sandbox against a local single-instance API and a local PostgreSQL
18.1 server. Nothing here is evidence of a deployed environment.

| Check | Result |
|-------|--------|
| TypeScript (`apps/api`, `apps/web`) | `tsc --noEmit` passes |
| Unit tests (`apps/api/tests/unit`) | 19 / 19 pass |
| Full API suite (`API_URL=http://localhost:4000 npx vitest run`, against live API) | 53 / 53 pass across 8 files, including simulator resume, reset consistency, FLAGGED moderation, and WebSocket tests |
| FLAGGED chat path (`flagged-moderation.test.ts`, stubbed provider) | Verified: held message returns `held: true`, is not broadcast or public, appears in the admin queue. Admin approval broadcasts `chat:message` exactly once. A second approval returns 409. REJECTED messages cannot be approved |
| Startup recovery | A finished demo match with the simulator on is restarted automatically after `MATCH_RESTART_DELAY_MS` when the API boots. Verified by restarting the API after a completed match; the demo returned to LIVE on its own |
| Reset consistency (`reset-consistency.test.ts`) | Passes. Fails if the leaderboard and point reversal is disabled |
| Simulator resume regression (`simulator-resume.test.ts`) | Fails without the fix (exact production error), passes with it |
| 50-client Socket.IO load test (`scripts/load-test.mjs 50 30`) | PASS on the final API build: 50/50 connected, 0 missing, 0 duplicate, p95 85 ms, max 90 ms (the earlier run on this build gave p95 34 ms; see [docs/load-test-results.txt](docs/load-test-results.txt)). Local single instance only |
| Browser end-to-end (Playwright, Chromium, `docs/e2e-results.json`) | 22 / 22 checks pass on the final build (live updates, reconnect, tabs, auth, predictions, chat, Ask, admin, authorization, mobile nav). The 6 console errors are all the expected 401s from logged-out requests |
| Innings summary (three highlights) | Verified at runtime at the end of innings 1: `SUMMARY` with three highlights, overs in cricket notation (`20.0`), target 188, values matching the stored innings and stats |
| Browser cursor after admin reset | Verified: the stored cursor falls to the new sequence and live balls keep arriving. Before the fix, the client dropped new balls until the old sequence was passed |
| Admin recent events panel | Added and rendered from `/admin/health` `recentEvents`; covered by the type check and build, not by a dedicated E2E check |
| Next.js production build | Passes (13 routes) |
| Production deployment (Vercel + Railway) | Verified live: Vercel (`apps/web`) proxies `/api/v1/*` and `/health` to Railway (`apps/api` via `apps/api/Dockerfile`) + Railway PostgreSQL; all 11 web routes return HTTP 200, live Socket.IO `ball:new` events stream, and auth/predictions/Ask endpoints pass |
| Docker images | `apps/api/Dockerfile` built and running in production on Railway (`node:20-bookworm-slim` + `openssl`) |
| Redis adapter | Code path present; **not exercised** |
| Real AI providers (Gemini, Groq, OpenRouter) | Code present; **not exercised** (no API keys). The default `AI_PROVIDER=local` is a deterministic fallback |

Load-test scope: a custom Node Socket.IO script (not k6 or Artillery), 50 clients, 30 seconds, one
API instance on localhost. It measures delivery completeness and latency on one host. It is not a
sustained, multi-instance, or internet-latency test.

### Bonus features

| Feature | Status |
|---------|--------|
| AI innings summary (exactly three highlights) | Implemented and observed: built from stored innings and player statistics, broadcast at the end of innings 1. **Not persisted**: it is a live broadcast only, so a client that joins after the innings break does not receive it |
| Redis Socket.IO adapter | Implemented behind `REDIS_URL`; not verified here |
| Web Push, PWA install, voice Ask | **Not implemented** |

---

## Scripts

Run from the repo root with `--workspace=<name>`.

| Command | Where | Purpose |
|---------|-------|---------|
| `npm run pg:start` | `@krikbuzz/api` | Start local PostgreSQL (idempotent). `pg:status`, `pg:stop` also available |
| `npm run db:setup` | `@krikbuzz/api` | `prisma migrate deploy` + seed |
| `npm run dev` | `@krikbuzz/api`, `@krikbuzz/web` | Dev servers |
| `npm start` | `@krikbuzz/api` | Production start (`tsx src/server.ts`) |
| `npm test` | `@krikbuzz/api` | Vitest: unit, integration, WebSocket (WebSocket tests need `API_URL`) |
| `npm run test:load` | `@krikbuzz/api` | 50-client load test (`node scripts/load-test.mjs 50 30`) |
| `npm run typecheck` | `@krikbuzz/api` | Type check |

WebSocket tests use the live API: `API_URL=http://localhost:4000 npm test --workspace=@krikbuzz/api`.

## Repository layout

```
apps/
  api/        Express + Socket.IO + Prisma backend (see ARCHITECTURE.md)
  web/        Next.js App Router frontend
packages/
  shared/     Zod schemas and shared types (single source of truth for contracts)
docs/         API, WebSocket, database, deployment docs; test evidence; screenshots
```

## Security notes

- Secrets live only in environment variables. `.env` is git-ignored. `.env.example` contains placeholders only.
- Passwords are hashed with bcrypt. Refresh tokens are stored hashed and rotated on every refresh.
- Access tokens are short-lived (default 15 minutes). The refresh token is an httpOnly cookie.
- Admin routes require the `ADMIN` role. Public registration cannot set a role.
- Chat messages from uncertain moderation results are held for review, not broadcast, and never trigger an automatic ban.

## AI usage log

- **Development & debugging:** Used an AI coding assistant to fix Windows compatibility in `apps/api/scripts/local-pg.mjs` and `apps/api/package.json`, add `openssl` to `apps/api/Dockerfile` for Prisma, configure `trust proxy` and pre-match AI prediction baselines in `apps/api/src/modules/ai/ai.service.ts`, refine the Next.js UI layout (`apps/web`), and deploy/verify the frontend on Vercel and backend/PostgreSQL on Railway. All changes were reviewed, typechecked, built, and verified with the 53-test Vitest suite and live HTTP/WebSocket checks.
- **In-app AI runtime logging:** Every commentary generation, Ask the Match response, and innings summary is recorded in the `AIInteraction` table (provider name, type, latency, success) and exposed via `/api/v1/admin/health` and `/admin`.

## Known limitations

- The local AI fallback is template-based. It is labelled `FALLBACK` everywhere it appears, and it is
  not an LLM. Real provider output is labelled `AI` only when a provider actually returns text.
- The bundled moderation classifier is keyword-based and conservative. High-confidence matches are
  rejected, so some mildly strong words are also held.
- The in-memory rate limiter and duplicate check are per process. With several API instances, enable Redis.
- Replay after a long disconnect is capped at 500 events. Beyond that the client receives the snapshot
  only and must treat it as a reset (see [docs/WEBSOCKET.md](docs/WEBSOCKET.md)).
- The demo match is simulated. Its deliveries, scores, and statistics are generated by the simulator and are not real results. Team and player names are real names used only to make the demo readable.
