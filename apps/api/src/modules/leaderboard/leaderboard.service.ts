import { prisma } from "../../config/db";

let cache: { at: number; data: unknown } | null = null;
const CACHE_TTL_MS = 10_000;

/**
 * Global leaderboard with deterministic tie-breaking:
 * points desc → correctCount desc → username asc.
 * Short in-memory cache for read efficiency (invalidated on scoring).
 */
export async function getGlobalLeaderboard() {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.data;
  const entries = await prisma.leaderboardEntry.findMany({
    include: { user: { select: { id: true, username: true, avatarUrl: true } } },
    orderBy: [{ points: "desc" }, { correctCount: "desc" }, { user: { username: "asc" } }],
    take: 100,
  });
  const data = entries.map((e, i) => ({
    rank: i + 1,
    userId: e.user.id,
    username: e.user.username,
    avatarUrl: e.user.avatarUrl,
    points: e.points,
    correctCount: e.correctCount,
    totalPredictions: e.totalPredictions,
    matchesPlayed: e.matchesPlayed,
    accuracy: e.totalPredictions > 0 ? Math.round((e.correctCount / e.totalPredictions) * 100) : 0,
  }));
  cache = { at: Date.now(), data };
  return data;
}

export function invalidateLeaderboardCache(): void {
  cache = null;
}
