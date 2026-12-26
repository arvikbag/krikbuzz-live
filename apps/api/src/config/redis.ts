import Redis from "ioredis";
import { env } from "./env";
import { logger } from "./logger";

/**
 * Redis is optional. When REDIS_URL is unset we run single-instance
 * (in-memory Socket.IO adapter + in-memory rate limits). When set, we
 * use Redis Pub/Sub for multi-instance scaling (see ARCHITECTURE.md).
 */
export const redisEnabled = Boolean(env.REDIS_URL);

export function createRedisClient(): Redis | null {
  if (!redisEnabled) return null;
  const client = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  client.on("error", (err) => logger.error({ err }, "Redis error"));
  return client;
}
