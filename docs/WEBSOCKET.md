# WebSocket (Socket.IO) reference

Server: Socket.IO on the same port as the REST API (default 4000). Transports: `websocket` first, then `polling`.
Path: the Socket.IO default (`/socket.io`). In the browser the web app connects to `NEXT_PUBLIC_WS_URL`.

## Connecting and authentication

- Guests may connect and watch. Authenticated users may chat and predict.
- To authenticate, pass the access token in the handshake: `io(url, { auth: { token } })`.
- The token is read **once, at connect time**. After a refresh, the client must reconnect so the new token is used (the web app does this via `refreshSocketAuth()`).
- On connect the server emits `connection:status`:
  `{ connected: true, serverTime, clients }`.

## Rooms

One room per match: `match:<matchId>`. Every broadcast below goes to that room.

## Client → server events

| Event | Payload | Ack |
|---|---|---|
| `match:join` | `{ matchId, lastSeq? }` | `{ ok: true, seq }` or `{ ok: false, error: "Match not found" }` |
| `match:sync` | `{ matchId, lastSeq? }` | same as `match:join`. Used to re-sync after a reconnect |
| `match:leave` | `{ matchId }` | none |
| `chat:send` | `{ matchId, body }` | `{ ok: true, message, moderation }` when approved. `{ ok: true, held: true, message, moderation }` when flagged. `{ ok: false, error, moderation }` when rejected |
| `prediction:submit` | `{ questionId, answer }` | `{ ok: true, prediction }` or `{ ok: false, error }`. Requires an authenticated socket |

## Join, replay, and snapshot

On `match:join` or `match:sync` the server:

1. Joins the socket to `match:<matchId>`.
2. If `lastSeq` is given and is less than the current `seq`, it loads the missed events with `seq > lastSeq` (up to 500).
   - If they fit, it emits `match:replay` with `{ matchId, events, fromSeq, toSeq }`, with events in ascending `seq` order.
   - If there are more than 500, it emits no replay. The client takes the snapshot as its reset point.
3. Emits `match:snapshot` **after** the replay. The snapshot is the authoritative state.
4. Acks with `{ ok: true, seq }`.

`match:replay` is an addition to the contract. It is emitted only on reconnect with `lastSeq`.

## Server → client events

| Event | Payload (summary) | When |
|---|---|---|
| `connection:status` | `{ connected, serverTime, clients }` | On connect |
| `match:snapshot` | Full match snapshot including `seq`, `score`, status | After every join or sync, and after a reset |
| `match:replay` | `{ matchId, events[], fromSeq, toSeq }` | Replay of missed events, before the snapshot |
| `ball:new` | Ball payload with `seq`, `overNumber`, `ballNumber`, batters, bowler, runs, extras, wicket flag | Immediately after each delivery is committed |
| `score:updated` | Snapshot of the score after the delivery | With every `ball:new` |
| `wicket:fallen` | Ball payload for the dismissal | Only on a wicket delivery |
| `commentary:new` | Commentary item with `source` (`AI`, `FALLBACK`), `seq` | Sent after the ball, once commentary is generated. A slow AI provider delays only this event |
| `commentary:new` (summary) | `{ matchId, text, source: "SUMMARY", highlights: [3 strings] }` | At the end of innings 1, right after `innings:completed`. **Live only, not stored**: clients that join later do not receive it |
| `innings:completed` | `{ matchId, innings, target }` | End of innings 1 (sets the chase target) |
| `match:completed` | `{ matchId, result, score }` | When the match finishes |
| `prediction:updated` | Updated AI prediction | After each ball (the rule-based model is recomputed every ball) |
| `leaderboard:updated` | `{ matchId, scored, pointsAwarded }` | After predictions are scored |
| `chat:message` | Chat message object (APPROVED only) | On approved messages, and on admin approval of a held message |
| `chat:moderation` | `{ messageId, status, note }` | Sent to the sender (or in admin actions) for `REJECTED` and `FLAGGED` outcomes |
| `connection:status` | as above | On connect |

## Sequencing and deduplication (client rules)

- Every match event carries a per-match `seq`. `seq` is unique and increments by one within a match (enforced by `Delivery(matchId, seq)` unique and by the `MatchEvent` sequence).
- The web client keeps the highest `seq` it has applied in `localStorage` under `kbl:lastSeq:<matchId>`.
- Events with `seq <= lastSeq` are dropped (dedup). Replay fills gaps in order.
- A reset of the match restarts `seq` from 1. The web client detects this when a snapshot arrives with a `seq` lower than its cursor. It then clears its ball ledger and cursor and resumes from the new sequence. Verified in a browser after an admin reset.

## Ordering guarantees and limits

- Ordering is per match, by `seq`, within one API instance.
- The live path is commit-then-broadcast: a ball is persisted in a transaction before anyone receives it, so clients never see a ball the database lacks.
- Delivery is at-least-once in practice (reconnects). Clients must deduplicate by `seq`.
- Replay is capped at 500 events. Beyond that, the snapshot is the recovery path.

## Redis adapter (optional)

With `REDIS_URL` set, Socket.IO uses `@socket.io/redis-adapter` so that rooms span multiple API instances.
**Status:** the code path is present. It was **not exercised**, because no Redis server was run in the verification environment.

## Load test

`apps/api/scripts/load-test.mjs` connects N clients to `match=demo` for a window and reports connected count, missing and duplicate `seq`, and latency percentiles. Last recorded run: 50 clients, 0 missing, 0 duplicate, p95 34 ms. See [load-test-results.txt](load-test-results.txt). This is single-instance local evidence only.
