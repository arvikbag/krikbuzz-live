# Deployment guide

**Status: deployment readiness, not a verified deployment.** Nothing in this document has been deployed. The API, web app, and load test have been run only on a local single instance. Docker images have **not** been built, because Docker is not installed in the verification environment.

## Components

| Component | Artifact | Notes |
|---|---|---|
| PostgreSQL 17 | Managed (Neon, Supabase, Railway) or the compose `postgres` service | Set `DATABASE_URL` |
| Redis 7 (optional) | Managed or compose `redis` | Set `REDIS_URL` only if you run more than one API instance |
| API | `apps/api/Dockerfile` (node:20-bookworm-slim). CMD `prisma migrate deploy && npm start` | Port 4000, health `/health`, readiness `/ready` |
| Web | `apps/web/Dockerfile`. Next.js `next build`, then `next start` | Port 3000 |
| Compose | `docker-compose.yml` | Starts postgres, redis, api, web. Requires `JWT_*_SECRET` |

## Environment

Copy `.env.example` to `.env` and replace every placeholder. Never commit real values.

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | yes | At least 16 characters each. Use two different random values |
| `JWT_ACCESS_TTL` | no | Default `15m` |
| `JWT_REFRESH_TTL_DAYS` | no | Default `30` |
| `CORS_ORIGIN` | yes in production | The web origin, for example `https://app.example.com` |
| `COOKIE_SECURE` | yes in production | `true` behind HTTPS |
| `REDIS_URL` | no | Enables the Socket.IO Redis adapter |
| `SIMULATOR_ENABLED` | no | Set `true` on **one** API instance only (see below) |
| `BALL_INTERVAL_MS` | no | Default 2500. Must stay at or below 3000 |
| `SIMULATOR_SEED` | no | Seeds the deterministic RNG |
| `MATCH_RESTART_DELAY_MS` | no | Default 90000 |
| `AI_PROVIDER` | no | `local` (default), `gemini`, `groq`, `openrouter`, `bedrock` (stub) |
| `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` | no | Blank means fallback to `local` |
| `AI_TIMEOUT_MS` | no | Provider timeout |
| `CHAT_RATE_LIMIT_PER_10S`, `CHAT_MAX_LENGTH` | no | Defaults 5 and 500 |
| `API_INTERNAL_URL` | web build | Where Next.js rewrites `/api/v1/*` and `/health` |
| `NEXT_PUBLIC_WS_URL` | web build | Public WebSocket URL, embedded at build time |

## Single-instance constraint (important)

The simulator runs inside the API process. Each API instance with `SIMULATOR_ENABLED=true` starts its own ticker for every live match, so **two instances would both try to write the same match**. Run exactly one instance with the simulator enabled. Other instances must set `SIMULATOR_ENABLED=false`.

`apps/api/src/workers/simulator-worker.ts` is a standalone worker. Its multi-instance behaviour has **not been verified**, so do not rely on it for scaling.

Horizontal scaling of the WebSocket layer through the Redis adapter is implemented but **not verified**.

## Startup recovery

On boot the API rebuilds each live match from the database, so a restart resumes at the last committed ball. A **finished** demo match with the simulator on is restarted automatically after `MATCH_RESTART_DELAY_MS`. This was verified by restarting the API after a completed match.

## Health checks

- `GET /health`: process liveness.
- `GET /ready`: database reachability (`SELECT 1`). Returns 503 `NOT_READY` on failure.
- Admin: `GET /api/v1/admin/health` (requires an admin token): uptime, active socket connections, AI counts, recent events.

## Steps (managed database, single API, web)

1. Create the PostgreSQL database. Set `DATABASE_URL`.
2. Build and deploy the API image with the env vars above (`SIMULATOR_ENABLED=true` on this instance only). The container runs `prisma migrate deploy` before it starts.
3. Run the seed once: `npx prisma db seed` (idempotent). **Change the seeded demo and admin passwords before any public deployment.**
4. Build the web image with `API_INTERNAL_URL` and `NEXT_PUBLIC_WS_URL` pointing at the API.
5. Verify `/ready` on the API and open `/matches/demo`. Check that the score advances and that the network tab shows the WebSocket connected.

## Not yet done

- Docker images have not been built or run.
- No cloud deployment has been made, so there is no deployed URL, uptime, or production load evidence.
- No backup or restore has been tested.
- The 50-client load test ran against a local single instance only.
