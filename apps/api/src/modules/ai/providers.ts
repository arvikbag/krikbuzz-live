import { env } from "../../config/env";
import { logger } from "../../config/logger";

/**
 * AI provider abstraction. The system must remain functional when no
 * provider is configured or a provider fails — every provider call is
 * wrapped with a timeout and falls back to the deterministic local
 * provider, which only ever describes facts supplied in the context.
 */
export interface MatchContext {
  matchId: string;
  battingTeam: string;
  bowlingTeam: string;
  score: string; // e.g. "185/4"
  overs: string; // e.g. "18.3"
  runRate: number;
  target: number | null;
  requiredRunRate: number | null;
  striker: string;
  strikerRuns: number;
  strikerBalls: number;
  nonStriker: string;
  nonStrikerRuns: number;
  bowler: string;
  bowlerFigures: string;
  partnership: string;
  lastBall: string;
  recentBalls: string;
  innings: number;
  status: string;
  result: string | null;
}

export interface ModerationVerdict {
  category: "CLEAN" | "HARASSMENT" | "HATE" | "THREAT" | "SPAM" | "ABUSE";
  confidence: number; // 0..1
}

export interface AIProvider {
  name: string;
  generateCommentary(ctx: MatchContext, deliverySummary: string): Promise<string | null>;
  answerQuestion(ctx: MatchContext, question: string, facts: string): Promise<string | null>;
  explainPrediction(ctx: MatchContext, predictionSummary: string): Promise<string | null>;
  moderate(text: string): Promise<ModerationVerdict | null>;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/* ── Deterministic local fallback ───────────────────────────────────────
 * Template-based, but every value comes from the verified context —
 * it never invents scores, names, wickets or statistics.
 */
export class LocalFallbackProvider implements AIProvider {
  name = "local-fallback";

  async generateCommentary(ctx: MatchContext, deliverySummary: string): Promise<string> {
    const parts = [
      `${deliverySummary} ${ctx.battingTeam} are ${ctx.score} after ${ctx.overs} overs at a run rate of ${ctx.runRate.toFixed(2)}.`,
    ];
    if (ctx.target) {
      const needed = ctx.target - parseInt(ctx.score.split("/")[0], 10);
      parts.push(`${ctx.battingTeam} need ${needed} more run${needed === 1 ? "" : "s"} to win.`);
    }
    parts.push(`${ctx.striker} is on ${ctx.strikerRuns} from ${ctx.strikerBalls} balls.`);
    return parts.join(" ");
  }

  async answerQuestion(_ctx: MatchContext, _question: string, facts: string): Promise<string> {
    return facts;
  }

  async explainPrediction(_ctx: MatchContext, predictionSummary: string): Promise<string> {
    return predictionSummary;
  }

  async moderate(text: string): Promise<ModerationVerdict> {
    return moderateLocally(text);
  }
}

/* ── Local moderation classifier (keyword-based, conservative) ────────── */
const CATEGORIES: Array<{ category: ModerationVerdict["category"]; words: string[] }> = [
  { category: "THREAT", words: ["kill you", "kill him", "kill her", "i will kill", "bomb", "shoot you", "stab"] },
  { category: "HATE", words: ["hate you", "hate all", "inferior race", "racial slur"] },
  { category: "HARASSMENT", words: ["you are useless", "shut up", "idiot", "stupid", "loser", "trash"] },
  { category: "ABUSE", words: ["damn", "hell", "crap", "bloody", "sucks"] },
  { category: "SPAM", words: ["free money", "click here", "win prize", "crypto giveaway", "http://", "https://"] },
];

export function moderateLocally(text: string): ModerationVerdict {
  const lower = text.toLowerCase();
  for (const { category, words } of CATEGORIES) {
    if (words.some((w) => lower.includes(w))) {
      return { category, confidence: 0.85 };
    }
  }
  // Repeated-character spam heuristic
  if (/(.)\1{7,}/.test(text)) return { category: "SPAM", confidence: 0.7 };
  return { category: "CLEAN", confidence: 0.95 };
}

/* ── Gemini ───────────────────────────────────────────────────────────── */
class GeminiProvider implements AIProvider {
  name = "gemini";
  constructor(private apiKey: string) {}

  private async call(prompt: string): Promise<string | null> {
    try {
      const res = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${this.apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { maxOutputTokens: 300, temperature: 0.4 },
          }),
        },
        env.AI_TIMEOUT_MS
      );
      if (!res.ok) return null;
      const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      return json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? null;
    } catch (err) {
      logger.warn({ err }, "Gemini call failed");
      return null;
    }
  }

  async generateCommentary(ctx: MatchContext, deliverySummary: string): Promise<string | null> {
    return this.call(
      `You are a cricket commentator. Describe ONLY this verified delivery, in one or two sentences. Never invent scores, names or statistics.\nDelivery: ${deliverySummary}\nContext: ${JSON.stringify(ctx)}`
    );
  }
  async answerQuestion(ctx: MatchContext, question: string, facts: string): Promise<string | null> {
    return this.call(
      `Answer the cricket question using ONLY these verified facts. Do not add any numbers not in the facts.\nQuestion: ${question}\nFacts: ${facts}\nContext: ${JSON.stringify(ctx)}`
    );
  }
  async explainPrediction(ctx: MatchContext, predictionSummary: string): Promise<string | null> {
    return this.call(`Explain this cricket win-probability estimate briefly, using only the supplied numbers.\n${predictionSummary}\nContext: ${JSON.stringify(ctx)}`);
  }
  async moderate(text: string): Promise<ModerationVerdict | null> {
    const out = await this.call(`Classify this chat message as one of CLEAN, HARASSMENT, HATE, THREAT, SPAM, ABUSE. Reply with only the category and a confidence 0-1, e.g. "SPAM 0.9".\nMessage: ${text}`);
    if (!out) return null;
    const m = out.match(/(CLEAN|HARASSMENT|HATE|THREAT|SPAM|ABUSE)\s+(0?\.\d+|1(\.0)?)/i);
    if (!m) return null;
    return { category: m[1].toUpperCase() as ModerationVerdict["category"], confidence: parseFloat(m[2]) };
  }
}

/* ── OpenAI-compatible (Groq / OpenRouter) ────────────────────────────── */
class OpenAICompatibleProvider implements AIProvider {
  constructor(
    public name: string,
    private baseUrl: string,
    private apiKey: string,
    private model: string
  ) {}

  private async call(system: string, user: string): Promise<string | null> {
    try {
      const res = await fetchWithTimeout(
        `${this.baseUrl}/chat/completions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` },
          body: JSON.stringify({
            model: this.model,
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
            max_tokens: 300,
            temperature: 0.4,
          }),
        },
        env.AI_TIMEOUT_MS
      );
      if (!res.ok) return null;
      const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      return json.choices?.[0]?.message?.content?.trim() ?? null;
    } catch (err) {
      logger.warn({ err }, `${this.name} call failed`);
      return null;
    }
  }

  async generateCommentary(ctx: MatchContext, deliverySummary: string): Promise<string | null> {
    return this.call(
      "You are a cricket commentator. Describe ONLY the verified delivery. Never invent scores, names or statistics.",
      `Delivery: ${deliverySummary}\nContext: ${JSON.stringify(ctx)}`
    );
  }
  async answerQuestion(ctx: MatchContext, question: string, facts: string): Promise<string | null> {
    return this.call(
      "Answer using ONLY the verified facts. Do not add numbers not in the facts.",
      `Question: ${question}\nFacts: ${facts}\nContext: ${JSON.stringify(ctx)}`
    );
  }
  async explainPrediction(ctx: MatchContext, predictionSummary: string): Promise<string | null> {
    return this.call("Explain this win-probability estimate briefly using only the supplied numbers.", `${predictionSummary}\nContext: ${JSON.stringify(ctx)}`);
  }
  async moderate(text: string): Promise<ModerationVerdict | null> {
    const out = await this.call("Classify as one of CLEAN, HARASSMENT, HATE, THREAT, SPAM, ABUSE. Reply only with the category and confidence 0-1.", text);
    if (!out) return null;
    const m = out.match(/(CLEAN|HARASSMENT|HATE|THREAT|SPAM|ABUSE)\s+(0?\.\d+|1(\.0)?)/i);
    if (!m) return null;
    return { category: m[1].toUpperCase() as ModerationVerdict["category"], confidence: parseFloat(m[2]) };
  }
}

/**
 * Bedrock requires the AWS SDK + credentials; it is intentionally a stub
 * that always returns null so the fallback chain handles it gracefully.
 * Configure via AWS SDK in production (see docs/DEPLOYMENT.md).
 */
class BedrockStubProvider implements AIProvider {
  name = "bedrock";
  async generateCommentary() { return null; }
  async answerQuestion() { return null; }
  async explainPrediction() { return null; }
  async moderate() { return null; }
}

export const localProvider = new LocalFallbackProvider();

export function getProvider(): AIProvider {
  switch (env.AI_PROVIDER) {
    case "gemini":
      return env.GEMINI_API_KEY ? new GeminiProvider(env.GEMINI_API_KEY) : localProvider;
    case "groq":
      return env.GROQ_API_KEY
        ? new OpenAICompatibleProvider("groq", "https://api.groq.com/openai/v1", env.GROQ_API_KEY, "llama-3.3-70b-versatile")
        : localProvider;
    case "openrouter":
      return env.OPENROUTER_API_KEY
        ? new OpenAICompatibleProvider("openrouter", "https://openrouter.ai/api/v1", env.OPENROUTER_API_KEY, "meta-llama/llama-3.3-70b-instruct")
        : localProvider;
    case "bedrock":
      return new BedrockStubProvider();
    default:
      return localProvider;
  }
}
