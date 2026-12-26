import { Router, Request, Response, NextFunction } from "express";
import { authenticate } from "../../middleware/auth";
import { ok } from "../../middleware/error";
import { prisma } from "../../config/db";

const router = Router();

/** GET /api/v1/users/me/predictions — the caller's prediction history. */
router.get("/me/predictions", authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const predictions = await prisma.userPrediction.findMany({
      where: { userId: req.user!.id },
      include: {
        question: { include: { result: true, match: { include: { teamA: true, teamB: true } } } },
      },
      orderBy: { createdAt: "desc" },
    });
    ok(res, predictions);
  } catch (err) {
    next(err);
  }
});

/** GET /api/v1/users/me/notifications */
router.get("/me/notifications", authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    ok(res, notifications);
  } catch (err) {
    next(err);
  }
});

export default router;
