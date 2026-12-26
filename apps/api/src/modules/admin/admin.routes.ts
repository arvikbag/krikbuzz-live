import { Router, Request, Response, NextFunction } from "express";
import { authenticate, requireRole } from "../../middleware/auth";
import { ok, ApiError } from "../../middleware/error";
import { prisma } from "../../config/db";
import { connectionCount, broadcastToMatch } from "../websocket/socket";
import { startSimulatorFor, stopSimulatorFor, resetMatch, simulatorStatus, rebuildState } from "../simulator/simulator";
import { moderateAsAdmin } from "../chat/chat.service";

const router = Router();
router.use(authenticate, requireRole("ADMIN"));

/** POST /api/v1/admin/matches — create a match. */
router.post("/matches", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id, teamAId, teamBId, format = "T20", oversLimit = 20, venue, startsAt } = req.body;
    if (!id || !teamAId || !teamBId) throw new ApiError(400, "VALIDATION_ERROR", "id, teamAId and teamBId are required");
    const match = await prisma.match.create({
      data: { id, teamAId, teamBId, format, oversLimit, venue, startsAt: startsAt ? new Date(startsAt) : undefined },
    });
    ok(res, match, 201);
  } catch (err) {
    next(err);
  }
});

/** PATCH /api/v1/admin/matches/:matchId */
router.patch("/matches/:matchId", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const allowed = ["status", "simulatorOn", "venue", "tossInfo", "result", "target", "currentInnings"];
    const data: Record<string, unknown> = {};
    for (const k of allowed) if (req.body[k] !== undefined) data[k] = req.body[k];
    const match = await prisma.match.update({ where: { id: req.params.matchId }, data });
    ok(res, match);
  } catch (err) {
    next(err);
  }
});

router.post("/matches/:matchId/simulator/start", async (req: Request, res: Response, next: NextFunction) => {
  try {
    await prisma.match.update({ where: { id: req.params.matchId }, data: { simulatorOn: true, status: "LIVE" } });
    await rebuildState(req.params.matchId);
    startSimulatorFor(req.params.matchId);
    ok(res, simulatorStatus(req.params.matchId));
  } catch (err) {
    next(err);
  }
});

router.post("/matches/:matchId/simulator/stop", async (req: Request, res: Response, next: NextFunction) => {
  try {
    stopSimulatorFor(req.params.matchId);
    await prisma.match.update({ where: { id: req.params.matchId }, data: { simulatorOn: false } });
    ok(res, simulatorStatus(req.params.matchId));
  } catch (err) {
    next(err);
  }
});

router.post("/matches/:matchId/simulator/pause", async (req: Request, res: Response, next: NextFunction) => {
  try {
    stopSimulatorFor(req.params.matchId);
    ok(res, { ...simulatorStatus(req.params.matchId), paused: true });
  } catch (err) {
    next(err);
  }
});

router.post("/matches/:matchId/simulator/resume", async (req: Request, res: Response, next: NextFunction) => {
  try {
    startSimulatorFor(req.params.matchId);
    ok(res, { ...simulatorStatus(req.params.matchId), paused: false });
  } catch (err) {
    next(err);
  }
});

router.post("/matches/:matchId/simulator/reset", async (req: Request, res: Response, next: NextFunction) => {
  try {
    await resetMatch(req.params.matchId);
    ok(res, simulatorStatus(req.params.matchId));
  } catch (err) {
    next(err);
  }
});

/** GET /api/v1/admin/health — system health + connections + AI usage. */
router.get("/health", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [aiCount, aiFailures, userCount, matchCount, recent] = await Promise.all([
      prisma.aIInteraction.count(),
      prisma.aIInteraction.count({ where: { success: false } }),
      prisma.user.count(),
      prisma.match.count(),
      prisma.matchEvent.findMany({ orderBy: { createdAt: "desc" }, take: 15, select: { matchId: true, seq: true, type: true, createdAt: true } }),
    ]);
    ok(res, {
      recentEvents: recent.map((e) => ({ matchId: e.matchId, seq: e.seq, type: e.type, createdAt: e.createdAt })),
      uptimeSec: Math.round(process.uptime()),
      connections: connectionCount(),
      aiInteractions: aiCount,
      aiFailures,
      users: userCount,
      matches: matchCount,
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    });
  } catch (err) {
    next(err);
  }
});

/** GET /api/v1/admin/chat/flagged — moderation queue. */
router.get("/chat/flagged", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const messages = await prisma.chatMessage.findMany({
      where: { status: "FLAGGED" },
      include: { user: { select: { id: true, username: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    ok(res, messages);
  } catch (err) {
    next(err);
  }
});

/** POST /api/v1/admin/chat/:messageId/moderate */
router.post("/chat/:messageId/moderate", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status } = req.body;
    if (!["APPROVED", "REJECTED"].includes(status)) throw new ApiError(400, "VALIDATION_ERROR", "status must be APPROVED or REJECTED");
    const updated = await moderateAsAdmin(req.params.messageId, status);
    broadcastToMatch(updated.matchId, "chat:moderation", { messageId: updated.id, status });
    // A message approved after review is now public, so it is broadcast like any approved message.
    if (status === "APPROVED") broadcastToMatch(updated.matchId, "chat:message", updated);
    ok(res, updated);
  } catch (err) {
    next(err);
  }
});

/** GET /api/v1/admin/ai-usage */
router.get("/ai-usage", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const usage = await prisma.aIInteraction.groupBy({
      by: ["type", "provider"],
      _count: { _all: true },
      _avg: { latencyMs: true },
    });
    ok(res, usage);
  } catch (err) {
    next(err);
  }
});

export default router;
