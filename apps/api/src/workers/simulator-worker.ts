/**
 * Standalone simulator worker.
 *
 * Default deployment runs the simulator in-process with the API server
 * (SIMULATOR_ENABLED=true) — no extra process needed.
 *
 * This worker exists for scaled deployments: run it as a separate process
 * with REDIS_URL set so ball events propagate to API instances through
 * the Socket.IO Redis adapter. Without Redis it still persists balls but
 * cannot broadcast to API instances — use in-process mode instead.
 */
import { createServer } from "http";
import { initSocket } from "../modules/websocket/socket";
import { initSimulator } from "../modules/simulator/simulator";
import { prisma } from "../config/db";
import { logger } from "../config/logger";
import { env } from "../config/env";

async function main(): Promise<void> {
  if (!env.REDIS_URL) {
    logger.warn("REDIS_URL not set — standalone worker cannot broadcast to API instances. Use in-process simulator instead.");
  }
  const server = createServer();
  initSocket(server);
  await prisma.$connect();
  await initSimulator();
  server.listen(0, "0.0.0.0", () => logger.info("Simulator worker running (socket adapter only)"));
}

main().catch((err) => {
  logger.fatal({ err }, "Simulator worker failed");
  process.exit(1);
});
