# Database reference

PostgreSQL 17 in production (docker-compose uses `postgres:17`). Local development was verified on PostgreSQL 18.1.
Schema: `apps/api/prisma/schema.prisma`. Migrations: `apps/api/prisma/migrations/`. Current migration: `20261226152509_init`.

## Commands

```bash
cd apps/api
npx prisma migrate deploy   # apply migrations (production; also run by the API Docker CMD)
npx prisma migrate dev      # create and apply a new migration in development
npx prisma db seed          # idempotent seed (teams, players, demo match, admin and demo users)
```

## Models

| Model | Purpose | Key constraints |
|---|---|---|
| `User` | Accounts. `role` is `USER` or `ADMIN`. Holds `points` total | `email` and `username` unique. Index on `points` |
| `RefreshToken` | Hashed refresh tokens with `revokedAt` and `expiresAt` | Index on `userId`. Raw tokens are never stored |
| `Team`, `Player` | Squads. `Player` has `battingOrder` and `bowlingOrder` | Index on `(teamId, battingOrder)` |
| `Match` | Fixture: teams, status, venue, toss, result, `simulatorOn`, `currentInnings`, `target` | Index on `status` |
| `Innings` | One row per innings with runs, wickets, `legalBalls`, current striker, non-striker, and bowler | `(matchId, inningsNumber)` unique |
| `Delivery` | Every ball: over, ball, batters, bowler, runs, extras, wicket | `(matchId, seq)` unique. Index `(matchId, inningsId, seq)` |
| `BatterStatistics`, `BowlerStatistics` | Per-player per-match totals | `(matchId, playerId)` unique |
| `Partnership` | Partnership runs and balls | Index `(matchId, inningsId)` |
| `Wicket` | Dismissals: `type` (`WicketType`), batter out, bowler (null for run-out), score at fall | Index `(matchId, inningsId)` |
| `Commentary` | Commentary per delivery (`source`: `AI`, `FALLBACK`) | `deliveryId` unique |
| `PredictionQuestion` | Questions per match: `type`, options, `points`, `status` | |
| `UserPrediction` | A user's answer. `pointsAwarded` is null until scored | `(userId, questionId)` unique |
| `PredictionResult` | The correct answer recorded once per question | Scoring is idempotent |
| `LeaderboardEntry` | Per-user totals: `points`, `correctCount`, `totalPredictions`, `matchesPlayed` | |
| `ChatMessage` | Chat with `status` (`APPROVED`, `FLAGGED`, `REJECTED`) and `moderationNote` | Index `(matchId, createdAt)` |
| `AIInteraction` | Audit of every AI call: type, provider, latency, success | Used by the admin AI usage view |
| `MatchEvent` | Persisted event log with `seq` and `type` (`BALL` and others) | `(matchId, seq)` index. Used for replay and admin recent events |
| `Notification` | Per-user notifications | |

## Integrity rules enforced in code

- **One delivery per seq.** The simulator writes a delivery, its events, and the innings state in one transaction. Broadcasts happen only after commit.
- **Predictions:** locked by question status and time. One answer per user per question (unique constraint plus a pre-check that returns 409). Answers must match an option (400).
- **Scoring is idempotent.** A question is scored once, and points are awarded only where `pointsAwarded IS NULL`. Re-running scoring cannot double-award.
- **Totals stay consistent.** Scoring updates `LeaderboardEntry` and `User.points` together.
- **Reset is safe and reversible.** `resetMatch` first reverses this match's leaderboard entries and user point totals, then deletes the match's rows in one transaction. Teams, players, and the match row are kept. Covered by `reset-consistency.test.ts`.

## Verification

- The migration was applied to a fresh local database (`migrate dev --name init`), and the seed ran successfully. Admin reset was exercised through the API and the integration tests.
- `migrate deploy` against a managed database (Neon, Supabase, Railway) was **not** run here.

## Backups

No backup or restore procedure has been tested. Use your provider's point-in-time recovery for production and rehearse a restore before launch.
