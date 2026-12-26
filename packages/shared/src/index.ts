import { z } from "zod";

/* ── Shared API envelope ─────────────────────────────────────────────── */
export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  error: { code: string; message: string } | null;
}

/* ── Shared validation schemas (used by API + web forms) ─────────────── */
export const registerSchema = z.object({
  email: z.string().email("Invalid email address"),
  username: z.string().min(3).max(24).regex(/^[a-zA-Z0-9_]+$/, "Letters, numbers and _ only"),
  password: z.string().min(8).max(128),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const chatSendSchema = z.object({
  body: z.string().trim().min(1).max(500),
});
export type ChatSendInput = z.infer<typeof chatSendSchema>;

export const predictionSubmitSchema = z.object({
  questionId: z.string().min(1),
  answer: z.string().trim().min(1).max(200),
});
export type PredictionSubmitInput = z.infer<typeof predictionSubmitSchema>;

export const askSchema = z.object({
  question: z.string().trim().min(1).max(500),
});
export type AskInput = z.infer<typeof askSchema>;

/* ── Real-time event contracts (see docs/WEBSOCKET.md) ───────────────── */
export interface BallEventPayload {
  matchId: string;
  eventId: string;
  seq: number;
  innings: number;
  over: number;
  ball: number;
  striker: { id: string; name: string };
  nonStriker: { id: string; name: string };
  bowler: { id: string; name: string };
  runsOffBat: number;
  extraType: "WIDE" | "NO_BALL" | "BYE" | "LEG_BYE" | null;
  extraRuns: number;
  totalRuns: number;
  isWicket: boolean;
  wicketType: string | null;
  bowlerCredited: boolean;
  isLegal: boolean;
  score: ScoreSnapshot;
  timestamp: string;
}

export interface ScoreSnapshot {
  battingTeam: { id: string; name: string; shortName: string };
  bowlingTeam: { id: string; name: string; shortName: string };
  runs: number;
  wickets: number;
  overs: string; // e.g. "18.3"
  legalBalls: number;
  runRate: number;
  target: number | null;
  requiredRunRate: number | null;
  innings: number;
  status: string;
}

export interface MatchSnapshot {
  matchId: string;
  seq: number;
  status: string;
  score: ScoreSnapshot;
  striker: { id: string; name: string; runs: number; balls: number; fours: number; sixes: number; strikeRate: number };
  nonStriker: { id: string; name: string; runs: number; balls: number; fours: number; sixes: number; strikeRate: number };
  bowler: { id: string; name: string; overs: string; runs: number; wickets: number; economy: number; maidens: number };
  recentBalls: BallEventPayload[];
  partnership: { runs: number; balls: number; wicketNumber: number };
  result: string | null;
  timestamp: string;
}

export interface WinPrediction {
  teamA: { id: string; name: string; shortName: string; prob: number };
  teamB: { id: string; name: string; shortName: string; prob: number };
  projectedScore: number;
  projectedTeam: string;
  factors: string[];
  confidence: number; // 0..1
  modelVersion: string;
  computedAt: string;
}
