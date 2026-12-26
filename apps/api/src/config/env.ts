import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_ACCESS_SECRET: z.string().min(16, "JWT_ACCESS_SECRET must be at least 16 chars"),
  JWT_REFRESH_SECRET: z.string().min(16, "JWT_REFRESH_SECRET must be at least 16 chars"),
  JWT_ACCESS_TTL: z.string().default("15m"),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().default(30),
  COOKIE_SECURE: z
    .string()
    .default("false")
    .transform((v) => v === "true"),
  REDIS_URL: z.string().optional().default(""),
  SIMULATOR_ENABLED: z
    .string()
    .default("true")
    .transform((v) => v === "true"),
  BALL_INTERVAL_MS: z.coerce.number().min(500).default(2500),
  SIMULATOR_SEED: z.coerce.number().default(42),
  MATCH_RESTART_DELAY_MS: z.coerce.number().default(90000),
  AI_PROVIDER: z.enum(["local", "gemini", "groq", "openrouter", "bedrock"]).default("local"),
  GEMINI_API_KEY: z.string().optional().default(""),
  GROQ_API_KEY: z.string().optional().default(""),
  OPENROUTER_API_KEY: z.string().optional().default(""),
  BEDROCK_REGION: z.string().optional().default(""),
  AI_TIMEOUT_MS: z.coerce.number().default(8000),
  CHAT_RATE_LIMIT_PER_10S: z.coerce.number().default(5),
  CHAT_MAX_LENGTH: z.coerce.number().default(500),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error("Invalid environment:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";
