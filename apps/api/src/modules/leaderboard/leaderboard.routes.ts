import { Router, Request, Response, NextFunction } from "express";
import { ok } from "../../middleware/error";
import { getGlobalLeaderboard } from "./leaderboard.service";

const router = Router();

/** GET /api/v1/leaderboard */
router.get("/", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    ok(res, await getGlobalLeaderboard());
  } catch (err) {
    next(err);
  }
});

export default router;
