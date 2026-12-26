# REST API reference

Base path: `/api/v1`. Health endpoints sit at the root: `GET /health` and `GET /ready`.
Each route below was checked against the route files in `apps/api/src/modules/*/*.routes.ts`.

## Conventions

Success:
```json
{ "success": true, "data": { }, "error": null }
```

Error:
```json
{ "success": false, "data": null, "error": { "code": "VALIDATION_ERROR", "message": "..." } }
```

Error codes used by the API:

| Code | Status | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Body or query failed validation |
| `INVALID_ANSWER` | 400 | Prediction answer is not one of the question's options |
| `INVALID_CREDENTIALS` | 401 | Login failed |
| `INVALID_REFRESH_TOKEN` | 401 | Refresh token missing, expired, or already revoked |
| `UNAUTHORIZED` / `FORBIDDEN` | 401 / 403 | Missing token / role not allowed |
| `NOT_FOUND` | 404 | Match, question, or innings does not exist (or innings not started) |
| `DUPLICATE` | 409 | Second prediction for the same question |
| `LOCKED` | 409 | Question is no longer open |
| `DUPLICATE_MESSAGE` | 409 | Identical chat message repeated |
| `NOT_HELD` | 409 | Admin moderation applied to a message that is not held (only FLAGGED can be resolved) |
| `RATE_LIMITED` | 429 | Chat rate limit or auth/ask limiter hit |
| `MODERATION_REJECTED` | 422 | Chat message rejected by moderation (never published) |
| `NOT_READY` | 503 | `/ready` cannot reach the database |

**Authentication:** `Authorization: Bearer <accessToken>`. Access tokens use `JWT_ACCESS_TTL` (default 15 minutes). The refresh token is an httpOnly cookie named `kb_refresh`.

**Roles:** `USER` (assigned to every new account) and `ADMIN`. No public endpoint can change a role.

**Trust in the record:** scores, wickets, overs, and statistics come only from the stored deliveries. AI endpoints read that same record.

---

## Health (root, no `/api/v1` prefix)

| Method | Path | Auth | Response |
|---|---|---|---|
| GET | `/health` | none | `{ status: "ok", uptime }` |
| GET | `/ready` | none | `{ status, ... }` after `SELECT 1`; 503 `NOT_READY` on failure |

## Auth — `/api/v1/auth`

| Method | Path | Auth | Body and result |
|---|---|---|---|
| POST | `/register` | none | Body `{ email, username, password }`. `username` is 3–24 characters, letters, digits, and `_`. `password` is 8–128 characters. Returns 201 `{ user, accessToken }` and sets `kb_refresh`. Limited to 30 requests per 15 minutes per IP |
| POST | `/login` | none | Body `{ email, password }`. Returns `{ user, accessToken }` and sets `kb_refresh`. Same limiter |
| POST | `/refresh` | `kb_refresh` cookie (or `refreshToken` in body) | Revokes the presented token and issues a new one (rotation). Returns a new access token |
| POST | `/logout` | `kb_refresh` cookie | Revokes the refresh token and clears the cookie |
| GET | `/me` | access token | The current user |

Rotation limitation: a revoked refresh token is rejected with 401. Reuse of a revoked token does **not** revoke the whole token family. This is a known gap.

## Matches — `/api/v1/matches`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/` | none | Match list with teams, status and a compact live score |
| GET | `/:matchId` | none | Match detail with innings summary and `simulatorOn` |
| GET | `/:matchId/snapshot` | none | Authoritative live state for the match, including `seq` |
| GET | `/:matchId/scorecard` | none | Batting and bowling cards per innings, fall of wickets, partnerships |
| GET | `/:matchId/commentary?page=` | none | Commentary items; `source` is `AI`, `FALLBACK`, or `SUMMARY` |
| GET | `/:matchId/events?afterSeq=` | none | Ball events with `seq > afterSeq`, ascending, with full payloads. Returns up to 500 events per call (the service default) |
| GET | `/:matchId/stats` | none | Deterministic statistics for the current innings (run-rate progression and related figures) |

Example `snapshot.data` (shape):
```json
{
  "matchId": "demo",
  "seq": 93,
  "status": "LIVE",
  "score": {
    "battingTeam": { "id": "…", "name": "India", "shortName": "IND" },
    "runs": 127, "wickets": 2, "overs": "14.3",
    "runRate": 8.76, "target": null, "innings": 1
  }
}
```

## Predictions — `/api/v1/matches/:matchId`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/predictions` | none | The match's prediction questions with options, points, and status (`OPEN` or closed or scored) |
| POST | `/predictions` | access token | Body `{ questionId, answer }`. Returns 201 with the saved prediction |
| GET | `/leaderboard` | none | Leaderboard for this match only |

Rules: the question must be `OPEN`; `answer` must match one of the question's options; one answer per user per question. Scoring runs once per question and awards points only where `pointsAwarded IS NULL`, so a repeated scoring pass cannot double-award.

Seeded questions and points on each reset: `WINNER` (10), `TOTAL_RANGE` (5), `TOP_SCORER` (8), `TOTAL_WICKETS` (5).

## Users — `/api/v1/users`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/me/predictions` | access token | The caller's predictions with `pointsAwarded` (null until scored) |
| GET | `/me/notifications` | access token | The caller's notifications |

## AI — `/api/v1/matches/:matchId`

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/ask` | none | Body `{ question }` (1–500 characters). Rate limited to 20 per minute. Returns `{ answer, source }` |
| GET | `/ai-predictions` | none | Win-probability output from model `rule-v1` |

`/ask` behaviour: the answer is built from verified facts for recognised topics (score, run rate, required rate and target, overs and balls left, current bowler, last over, partnership, wickets, win probability). Any other question gets the current score summary. Source is `DETERMINISTIC` on the local provider. If a real provider is configured, its phrasing is used only when every number in it also appears in the verified facts; otherwise the deterministic answer is returned.

`/ai-predictions` response shape (live example):
```json
{
  "teamA": { "id": "…", "name": "India", "shortName": "IND", "prob": 0.06 },
  "teamB": { "id": "…", "name": "Australia", "shortName": "AUS", "prob": 0.94 },
  "projectedScore": 210,
  "projectedTeam": "…",
  "factors": ["Need 155 runs from 101 balls (required RR 9.21)", "…"],
  "confidence": 0.94,
  "modelVersion": "rule-v1",
  "computedAt": "2026-12-26T16:19:34.573Z",
  "explanation": null
}
```
`explanation` is filled when an AI provider writes it. Otherwise it is `null`.

## Chat — `/api/v1/matches/:matchId/chat`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/` | none | Public history of **APPROVED** messages only |
| POST | `/` | access token | Body `{ body }` (1–500 characters after trimming). 201 `{ message, moderation, held }` for APPROVED (broadcast) or FLAGGED (`held: true`, not broadcast). 422 `MODERATION_REJECTED` for REJECTED (not stored in public history, not broadcast) |

Limits: `CHAT_RATE_LIMIT_PER_10S` messages per user per match per 10 seconds (default 5), returning 429. Identical repeats return 409 `DUPLICATE_MESSAGE`.

Moderation thresholds: confidence ≥ 0.8 with a non-CLEAN label is REJECTED. Confidence 0.5–0.8 is FLAGGED and held for admin review. Anything else is APPROVED. Held messages are never banned automatically.

## Leaderboard — `/api/v1/leaderboard`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/` | none | Global ranking, top 100. Each row: `rank`, `userId`, `username`, `avatarUrl`, `points`, `correctCount`, `totalPredictions`, `matchesPlayed`, `accuracy` (percent). Cached briefly and invalidated after scoring and reset |

## Admin — `/api/v1/admin` (requires `ADMIN`)

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/matches` | `{ id, teamAId, teamBId, … }` (`id`, `teamAId`, `teamBId` required) | Create a match |
| PATCH | `/matches/:matchId` | any of `status`, `simulatorOn`, `venue`, `tossInfo`, `result`, `target`, `currentInnings` | Manual override. It bypasses the simulator and can leave the ball record out of step with the match row. Use the simulator controls for normal operation |
| POST | `/matches/:matchId/simulator/start` | none | Sets `simulatorOn` and `status: LIVE`, rebuilds state from the record, starts ticking. Returns the simulator status |
| POST | `/matches/:matchId/simulator/pause` | none | Pauses ticking; state is kept |
| POST | `/matches/:matchId/simulator/resume` | none | Resumes from the saved state |
| POST | `/matches/:matchId/simulator/stop` | none | Stops ticking and turns `simulatorOn` off |
| POST | `/matches/:matchId/simulator/reset` | none | Stops the simulator. Reverses this match's leaderboard entries and user point totals, then deletes the match's deliveries, events, commentary, wickets, partnerships, batter and bowler statistics, innings, predictions and results, questions, and chat. Re-seeds prediction questions and innings 1. Teams, players, and the match row are kept |
| GET | `/health` | none | `uptimeSec`, `connections` (active sockets), `aiInteractions`, `aiFailures`, `users`, `matches`, `memoryMb`, and `recentEvents` (latest 15 persisted match events: `matchId`, `seq`, `type`, `createdAt`) |
| GET | `/chat/flagged` | none | Messages held for review |
| POST | `/chat/:messageId/moderate` | `{ status: "APPROVED" \| "REJECTED" }` | Resolves a **held (FLAGGED)** message only. Any other status returns 409 `NOT_HELD`. APPROVED broadcasts `chat:message` to the match room once |
| GET | `/ai-usage` | none | AI interaction counts and latency, grouped by type and provider |

## Response timing

Ball events are broadcast before commentary is generated. AI commentary and innings summaries are produced afterwards, so a slow provider delays only the commentary item, not the score.
