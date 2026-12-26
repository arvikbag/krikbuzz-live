import { createServer } from "http";
import { createApp } from "./app";
import { initSocket } from "./modules/websocket/socket";
import { initSimulator } from "./modules/simulator/simulator";
import { prisma } from "./config/db";
import { env } from "./config/env";
import { logger } from "./config/logger";

async function main(): Promise<void> {
  const app = createApp();
  const server = createServer(app);
  initSocket(server);

  await prisma.$connect();
  logger.info("Database connected");

  if (env.SIMULATOR_ENABLED) await initSimulator();

  server.listen(env.PORT, "0.0.0.0", () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, "Krikbuzz Live API listening");
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, "Graceful shutdown started");
    server.close(async () => {
      await prisma.$disconnect();
      logger.info("Shutdown complete");
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((err) => {
  logger.fatal({ err }, "Failed to start server");
  process.exit(1);
});
