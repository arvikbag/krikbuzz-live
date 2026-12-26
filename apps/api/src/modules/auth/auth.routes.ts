import { Router, Request, Response, NextFunction } from "express";
import rateLimit from "express-rate-limit";
import { registerSchema, loginSchema } from "@krikbuzz/shared";
import { validateBody } from "../../middleware/validate";
import { authenticate } from "../../middleware/auth";
import { ok, ApiError } from "../../middleware/error";
import * as authService from "./auth.service";
import { env, isProd } from "../../config/env";

const router = Router();

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false });

const REFRESH_COOKIE = "kb_refresh";

function setRefreshCookie(res: Response, raw: string): void {
  res.cookie(REFRESH_COOKIE, raw, {
    httpOnly: true,
    secure: env.COOKIE_SECURE || isProd,
    sameSite: "lax",
    path: "/api/v1/auth",
    maxAge: env.JWT_REFRESH_TTL_DAYS * 24 * 3600 * 1000,
  });
}

function meta(req: Request) {
  return { userAgent: req.headers["user-agent"], ip: req.ip };
}

router.post("/register", authLimiter, validateBody(registerSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, username, password } = req.body;
    const result = await authService.register(email, username, password, meta(req));
    setRefreshCookie(res, result.refreshToken);
    ok(res, { user: result.user, accessToken: result.accessToken }, 201);
  } catch (err) {
    next(err);
  }
});

router.post("/login", authLimiter, validateBody(loginSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password } = req.body;
    const result = await authService.login(email, password, meta(req));
    setRefreshCookie(res, result.refreshToken);
    ok(res, { user: result.user, accessToken: result.accessToken });
  } catch (err) {
    next(err);
  }
});

router.post("/refresh", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const raw = req.cookies?.[REFRESH_COOKIE] ?? req.body?.refreshToken;
    if (!raw) throw new ApiError(401, "MISSING_REFRESH_TOKEN", "Refresh token cookie missing");
    const result = await authService.refresh(raw, meta(req));
    setRefreshCookie(res, result.refreshToken);
    ok(res, { user: result.user, accessToken: result.accessToken });
  } catch (err) {
    next(err);
  }
});

router.post("/logout", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const raw = req.cookies?.[REFRESH_COOKIE];
    if (raw) await authService.logout(raw);
    res.clearCookie(REFRESH_COOKIE, { path: "/api/v1/auth" });
    ok(res, { loggedOut: true });
  } catch (err) {
    next(err);
  }
});

router.get("/me", authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const profile = await authService.getProfile(req.user!.id);
    ok(res, profile);
  } catch (err) {
    next(err);
  }
});

export default router;
