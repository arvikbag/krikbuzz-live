import { Router, Request, Response, NextFunction } from "express";
import rateLimit from "express-rate-limit";
import { askSchema } from "@krikbuzz/shared";
import { validateBody } from "../../middleware/validate";
import { authenticate } from "../../middleware/auth";
import { ok } from "../../middleware/error";
import * as aiService from "./ai.service";

const router = Router();

const askLimiter = rateLimit({ windowMs: 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false });

/** POST /api/v1/matches/:matchId/ask — Ask the Match assistant. */
router.post("/:matchId/ask", askLimiter, validateBody(askSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await aiService.answerQuestion(req.params.matchId, req.body.question, req.user?.id);
    ok(res, result);
  } catch (err) {
    next(err);
  }
});

/** GET /api/v1/matches/:matchId/ai-predictions — win probability model. */
router.get("/:matchId/ai-predictions", async (req: Request, res: Response, next: NextFunction) => {
  try {
    ok(res, await aiService.getAIPrediction(req.params.matchId));
  } catch (err) {
    next(err);
  }
});

export default router;
