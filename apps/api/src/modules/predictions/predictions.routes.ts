import { Router, Request, Response, NextFunction } from "express";
import { predictionSubmitSchema } from "@krikbuzz/shared";
import { validateBody } from "../../middleware/validate";
import { authenticate } from "../../middleware/auth";
import { ok } from "../../middleware/error";
import * as svc from "./predictions.service";

const router = Router();

/** GET /api/v1/matches/:matchId/predictions */
router.get("/:matchId/predictions", async (req: Request, res: Response, next: NextFunction) => {
  try {
    ok(res, await svc.listQuestions(req.params.matchId));
  } catch (err) {
    next(err);
  }
});

/** POST /api/v1/matches/:matchId/predictions */
router.post("/:matchId/predictions", authenticate, validateBody(predictionSubmitSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const prediction = await svc.submitPrediction(req.user!.id, req.body.questionId, req.body.answer);
    ok(res, prediction, 201);
  } catch (err) {
    next(err);
  }
});

/** GET /api/v1/matches/:matchId/leaderboard */
router.get("/:matchId/leaderboard", async (req: Request, res: Response, next: NextFunction) => {
  try {
    ok(res, await svc.getMatchLeaderboard(req.params.matchId));
  } catch (err) {
    next(err);
  }
});

export default router;
