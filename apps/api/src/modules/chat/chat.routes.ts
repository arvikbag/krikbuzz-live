import { Router, Request, Response, NextFunction } from "express";
import { broadcastToMatch } from "../websocket/socket";
import { chatSendSchema } from "@krikbuzz/shared";
import { validateBody } from "../../middleware/validate";
import { authenticate } from "../../middleware/auth";
import { ok } from "../../middleware/error";
import * as svc from "./chat.service";

const router = Router();

/** GET /api/v1/matches/:matchId/chat */
router.get("/:matchId/chat", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    ok(res, await svc.getHistory(req.params.matchId, page));
  } catch (err) {
    next(err);
  }
});

/** POST /api/v1/matches/:matchId/chat (REST fallback; primary path is the socket) */
router.post("/:matchId/chat", authenticate, validateBody(chatSendSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { message, moderation } = await svc.sendMessage(req.user!.id, req.params.matchId, req.body.body);
    // Same rule as the socket path: only approved messages are broadcast; flagged ones await review.
    if (moderation.status === "REJECTED") {
      res.status(422).json({ success: false, data: { moderation }, error: { code: "MODERATION_REJECTED", message: "Message held by moderation" } });
      return;
    }
    if (moderation.status === "APPROVED") broadcastToMatch(req.params.matchId, "chat:message", message);
    ok(res, { message, moderation, held: moderation.status === "FLAGGED" }, 201);
  } catch (err) {
    next(err);
  }
});

export default router;
