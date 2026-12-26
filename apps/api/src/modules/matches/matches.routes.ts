import { Router, Request, Response, NextFunction } from "express";
import { ok } from "../../middleware/error";
import * as svc from "./matches.service";

const router = Router();

router.get("/", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    ok(res, await svc.listMatches());
  } catch (err) {
    next(err);
  }
});

router.get("/:matchId", async (req: Request, res: Response, next: NextFunction) => {
  try {
    ok(res, await svc.getMatchDetail(req.params.matchId));
  } catch (err) {
    next(err);
  }
});

router.get("/:matchId/scorecard", async (req: Request, res: Response, next: NextFunction) => {
  try {
    ok(res, await svc.getScorecard(req.params.matchId));
  } catch (err) {
    next(err);
  }
});

router.get("/:matchId/commentary", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    ok(res, await svc.getCommentary(req.params.matchId, page));
  } catch (err) {
    next(err);
  }
});

router.get("/:matchId/events", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const afterSeq = parseInt(req.query.afterSeq as string) || 0;
    ok(res, await svc.getEvents(req.params.matchId, afterSeq));
  } catch (err) {
    next(err);
  }
});

router.get("/:matchId/stats", async (req: Request, res: Response, next: NextFunction) => {
  try {
    ok(res, await svc.getStats(req.params.matchId));
  } catch (err) {
    next(err);
  }
});

router.get("/:matchId/snapshot", async (req: Request, res: Response, next: NextFunction) => {
  try {
    ok(res, await svc.buildSnapshot(req.params.matchId));
  } catch (err) {
    next(err);
  }
});

export default router;
