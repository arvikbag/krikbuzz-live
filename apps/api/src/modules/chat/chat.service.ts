import { prisma } from "../../config/db";
import { ApiError } from "../../middleware/error";
import { env } from "../../config/env";
import { getProvider, localProvider } from "../ai/providers";
import { invalidateLeaderboardCache } from "../leaderboard/leaderboard.service";

/* In-memory rate limiting (per user+match). With Redis enabled this moves
 * to Redis INCR/EXPIRE — see ARCHITECTURE.md scaling notes. */
const windows = new Map<string, number[]>();
const recentBodies = new Map<string, { body: string; at: number }>();

function checkRateLimit(key: string): void {
  const now = Date.now();
  const hits = (windows.get(key) ?? []).filter((t) => now - t < 10_000);
  if (hits.length >= env.CHAT_RATE_LIMIT_PER_10S) {
    throw new ApiError(429, "RATE_LIMITED", "You are sending messages too quickly");
  }
  hits.push(now);
  windows.set(key, hits);
}

function checkDuplicate(key: string, body: string): void {
  const prev = recentBodies.get(key);
  if (prev && prev.body === body && Date.now() - prev.at < 30_000) {
    throw new ApiError(409, "DUPLICATE_MESSAGE", "Duplicate message ignored");
  }
  recentBodies.set(key, { body, at: Date.now() });
}

/**
 * Moderation policy (conservative — never auto-bans on uncertain AI):
 * - confidence >= 0.8 and category != CLEAN → REJECTED (never published, not broadcast)
 * - 0.5 <= confidence < 0.8 → FLAGGED (held for admin review, not broadcast)
 * - otherwise → APPROVED
 */
export async function moderateMessage(body: string): Promise<{ status: "APPROVED" | "FLAGGED" | "REJECTED"; note: string }> {
  const provider = getProvider();
  let verdict = await provider.moderate(body).catch(() => null);
  if (!verdict) verdict = await localProvider.moderate(body);
  if (verdict.category === "CLEAN") return { status: "APPROVED", note: "clean" };
  if (verdict.confidence >= 0.8) return { status: "REJECTED", note: `${verdict.category} (${verdict.confidence.toFixed(2)})` };
  if (verdict.confidence >= 0.5) return { status: "FLAGGED", note: `${verdict.category} (${verdict.confidence.toFixed(2)})` };
  return { status: "APPROVED", note: `${verdict.category} low-confidence` };
}

export async function sendMessage(userId: string, matchId: string, body: string) {
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match) throw new ApiError(404, "NOT_FOUND", "Match not found");

  const key = `${userId}:${matchId}`;
  checkRateLimit(key);
  checkDuplicate(key, body);

  const moderation = await moderateMessage(body);
  const message = await prisma.chatMessage.create({
    data: { matchId, userId, body, status: moderation.status, moderationNote: moderation.note },
    include: { user: { select: { id: true, username: true, avatarUrl: true } } },
  });
  return { message, moderation };
}

export async function getHistory(matchId: string, page = 1, pageSize = 50) {
  const [items, total] = await Promise.all([
    prisma.chatMessage.findMany({
      where: { matchId, status: "APPROVED" },
      include: { user: { select: { id: true, username: true, avatarUrl: true } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.chatMessage.count({ where: { matchId, status: "APPROVED" } }),
  ]);
  return { items: items.reverse(), total, page, pageSize };
}

export async function moderateAsAdmin(messageId: string, status: "APPROVED" | "REJECTED") {
  // Only held (FLAGGED) messages can be resolved. Approving a message that is already published
  // would broadcast it a second time, and REJECTED messages stay unpublished.
  const current = await prisma.chatMessage.findUnique({ where: { id: messageId }, select: { status: true } });
  if (!current) throw new ApiError(404, "NOT_FOUND", "Message not found");
  if (current.status !== "FLAGGED") {
    throw new ApiError(409, "NOT_HELD", `Only held messages can be moderated (current status: ${current.status})`);
  }
  const updated = await prisma.chatMessage.update({
    where: { id: messageId },
    data: { status, moderationNote: `admin:${status}` },
    include: { user: { select: { id: true, username: true, avatarUrl: true } } },
  });
  invalidateLeaderboardCache();
  return updated;
}
