# Architecture

Krikbuzz Live is a single-repository (npm workspaces) monolith with one backend process, one
frontend app, and one shared contracts package. It deliberately avoids microservices. Each part
has one job, and the database is the source of truth for match state.

```
                       ┌──────────────────────── apps/web (Next.js) ────────────────────────┐
  Browser  ──HTTP────▶ │ /api/v1/* and /health rewrites ──▶ API_INTERNAL_URL (server side)  │
           ──Socket.IO▶│ NEXT_PUBLIC_WS_URL (direct to API)                                  │
                       └─────────────────────────────────────────────────────────────────────┘
                                   │                              │
                                   ▼                              ▼
                 ┌──────────────── apps/api (Express + Socket.IO, one process) ───────────────┐
                 │  REST routes ─▶ services ─▶ Prisma ─▶ PostgreSQL                          │
                 │  Socket.IO   ─▶ rooms per match ◀── broadcastToMatch()                    │
                 │  Simulator   ─▶ engine (pure) ─▶ transaction ─▶ commit ─▶ broadcast       │
                 │  AI service  ─▶ provider (local | gemini | groq | openrouter)             │
                 │  Optional: Redis Socket.IO adapter (REDIS_URL)                            │
                 └────────────────────────────────────────────────────────────────────────────┘
                                   packages/shared: Zod schemas and types used by both sides
```

## Components

### `packages/shared`
Zod schemas for request bodies (`registerSchema`, `loginSchema`, `predictionSubmitSchema`,
`chatSendSchema`), the response envelope, and the match, ball, score, snapshot, and prediction
contracts. Both the API and the web app import from here, so contract drift is a compile error.

### `apps/api`
- **`config/`**: environment parsing with Zod (`env.ts`), a redacting pino logger, the Prisma client, and an optional Redis client.
- **`middleware/`**: JWT `authenticate` and `requireRole`, `validateBody`, the error envelope.
- **`modules/cricket/`**: the pure cricket engine. `applyDelivery(state, outcome, rng)` returns the next state, the delivery record, and events. It has no I/O, which makes it unit-testable and deterministic. `rng.ts` is a seeded PRNG.
- **`modules/simulator/`**: the only writer of ball-by-ball data. Each tick:
  1. Computes the next delivery from the in-memory state (or rebuilds that state from the database).
  2. Persists the delivery, innings, statistics, and `MatchEvent` rows in one transaction with the next `seq`.
  3. Commits the new in-memory state only after the transaction succeeds.
  4. Broadcasts `ball:new` and `score:updated` immediately.
  5. Runs follow-up work (commentary, predictions scoring, leaderboard) afterwards, off the critical path.
- **`modules/websocket/socket.ts`**: Socket.IO setup, optional JWT on the handshake (guests can watch; users can chat and predict), room joins, `match:sync` / replay, `chat:send`, `prediction:submit`, and `broadcastToMatch`.
- **`modules/matches`**: snapshot, scorecard, commentary, stats, and `getEvents` (replay).
- **`modules/predictions`**: question listing, validated submission, locking, and idempotent scoring.
- **`modules/chat`**: rate limiting, duplicate detection, moderation, history.
- **`modules/ai`**: commentary, innings summary, Ask the Match, AI predictions, and the provider abstraction.
- **`modules/admin`**: match and simulator administration, chat moderation, AI usage, system health.

### `apps/web`
- **App Router pages**: home, matches, match centre (`/matches/[matchId]`, six tabs), predictions, leaderboard, fan zone, ask, profile, admin, login, register.
- **Data**: TanStack Query for REST data, Zustand for session UI state. **Match state is never kept only in the browser.** The client always reconciles with the server snapshot.
- **`hooks/use-match-stream.ts`**: subscribes to a match. It de-duplicates by `seq`, detects gaps and requests a sync, stores `lastSeq` in localStorage for resume, and runs a stale-data detector.
- **`lib/socket.ts`**: one shared Socket.IO client. It is connected only after the session is restored, so signed-in users join with their identity.
- **`lib/match-view.ts`**: derives display values (batting side, required run rate) from list payloads.

## Key flows

### Ball delivery (critical path)
1. The simulator tick computes one delivery.
2. The transaction writes the delivery and its `MatchEvent` with `seq = last + 1`. The unique index `(matchId, seq)` guarantees no duplicates even if two writers race.
3. The state commits, then `ball:new` and `score:updated` go to `match:<id>`. This happens before any AI call, so live scores never wait for commentary.
4. Commentary is generated afterwards and emitted as `commentary:new`.

### Reconnect and replay
1. The client stores the highest `seq` it has rendered.
2. On reconnect it sends `match:sync` (or `match:join`) with `lastSeq`.
3. The server replays events after `lastSeq` (`match:replay`, capped at 500), then sends `match:snapshot`.
4. The client applies replayed events in order, drops duplicates, and treats the snapshot as the authoritative state.

### Predictions
1. Validation: the question must exist and be open; the answer must be one of its options; the user must be signed in.
2. Locking: a question closes by status or time. Closed questions reject submissions.
3. Duplicate prevention: a unique index on `(userId, questionId)`. A second submission returns 409.
4. Scoring: when a result is set, the correct answer is derived from the final verified match state. Points are awarded only to rows where `pointsAwarded IS NULL`, so re-running scoring cannot double-award.

### Chat moderation
- Confidence ≥ 0.8 and not `CLEAN`: `REJECTED`. Never broadcast; REST returns 422, socket returns a failed ack.
- Confidence 0.5 to 0.8: `FLAGGED`. Held for admin review. Never broadcast automatically. Admin approval broadcasts it.
- Otherwise `APPROVED`: broadcast as `chat:message`.
- No automatic bans are issued from classifications.

### AI grounding
Every AI input is built from the verified match context (`ai/context.ts`), which reads stored deliveries and statistics. Exact numbers (scores, run rates, wickets, overs, averages) are computed deterministically by the backend. When a provider is unavailable, times out, or is not configured, the deterministic fallback answers and the response is labelled accordingly.

## Consistency and data integrity
- **Per-match sequence**: `seq` is unique per match (`@@unique([matchId, seq])`) and contiguous from 1. Tests assert both.
- **Commit-after-persist**: in-memory state changes only after the database transaction commits. A failed tick leaves both the database and memory unchanged, and the next tick retries from the same state.
- **Resume after restart**: the engine state is rebuilt from the database. Every player in the batting and bowling order is seeded, so the next striker or bowler always exists. A regression test covers this (`tests/integration/simulator-resume.test.ts`).
- **Idempotent writes**: prediction scoring, leaderboard updates, and `MatchEvent` creation are safe to repeat.
- **Admin reset**: resets are applied to one match inside a transaction after the simulator for that match is stopped. Match and team records are kept.

## Scaling and multi-instance notes
- One API process runs the simulator for all matches. A second instance must not run the simulator for the same match. Use the standalone worker (`apps/api/src/workers/simulator-worker.ts`) with a single active simulator, or keep `SIMULATOR_ENABLED=false` on the other instances.
- Socket.IO fan-out across instances requires the Redis adapter (`REDIS_URL`), which is implemented but not verified in this environment.
- Chat rate limiting and duplicate checks are in process memory. Move them to Redis before running more than one API instance.

## Decisions and trade-offs
- **Monolith over microservices**: one deployable, one database, one socket server keeps the consistency story simple.
- **Commit-then-broadcast**: clients never see a ball that is not in the database.
- **Deterministic fallback AI**: keeps every feature working without keys and makes the output reproducible. It is labelled, never presented as a model.
- **Seeded simulator**: the same seed and match id produce the same match, which makes tests and load tests repeatable.

## Known limitations (as verified)

- **One simulator instance.** The simulator runs in-process. Only one API instance may run it (`SIMULATOR_ENABLED=true`). Multi-instance operation is not verified.
- **Innings summary is not persisted.** It is broadcast live at innings end, so a client that joins later misses it.
- **Refresh tokens:** a revoked token is rejected, but reuse does not revoke the whole token family.
- **FLAGGED moderation** is verified with a stubbed provider. The local classifier never returns medium confidence, so a real provider is needed to see it in practice.
- **Redis adapter, real AI providers, and Docker images** are implemented or written but not exercised in this environment.
- **Load evidence** is one local instance with 50 clients over 30 seconds. It is not a deployment measurement.
