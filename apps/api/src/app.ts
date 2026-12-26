import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import { env } from "./config/env";
import { logger } from "./config/logger";
import { prisma } from "./config/db";
import { errorHandler, notFound, ok } from "./middleware/error";
import authRoutes from "./modules/auth/auth.routes";
import matchesRoutes from "./modules/matches/matches.routes";
import predictionsRoutes from "./modules/predictions/predictions.routes";
import leaderboardRoutes from "./modules/leaderboard/leaderboard.routes";
import chatRoutes from "./modules/chat/chat.routes";
import aiRoutes from "./modules/ai/ai.routes";
import usersRoutes from "./modules/users/users.routes";
import adminRoutes from "./modules/admin/admin.routes";

export function createApp(): express.Express {
  const app = express();

  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(",").map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: "256kb" }));
  app.use(cookieParser());
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === "/health" } }));

  // Health / readiness
  app.get("/health", (_req, res) => ok(res, { status: "ok", uptime: process.uptime() }));
  app.get("/ready", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      ok(res, { status: "ready" });
    } catch {
      res.status(503).json({ success: false, data: null, error: { code: "NOT_READY", message: "Database unavailable" } });
    }
  });

  const api = express.Router();
  api.use("/auth", authRoutes);
  api.use("/matches", matchesRoutes);
  api.use("/matches", predictionsRoutes);
  api.use("/matches", chatRoutes);
  api.use("/matches", aiRoutes);
  api.use("/users", usersRoutes);
  api.use("/leaderboard", leaderboardRoutes);
  api.use("/admin", adminRoutes);
  app.use("/api/v1", api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
