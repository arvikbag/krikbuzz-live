import { prisma } from "../../config/db";
import { logger } from "../../config/logger";
import { ApiError } from "../../middleware/error";
import { buildContext } from "./context";
import { getProvider, localProvider } from "./providers";
import { computeWinPrediction, MODEL_VERSION } from "./model";
import { getStats } from "../matches/matches.service";

/* ── Ball commentary (async — never blocks the live score update) ─────── */
export function deliverySummaryText(d: {
  strikerName: string;
  bowlerName: string;
  runsOffBat: number;
  extraType: string | null;
  extraRuns: number;
  totalRuns: number;
  isWicket: boolean;
  wicketType: string | null;
  overNumber: number;
  ballNumber: number;
}): string {
  const ball = `${d.overNumber}.${d.ballNumber}`;
  if (d.isWicket) return `WICKET on ${ball}: ${d.strikerName} is out (${d.wicketType}) off ${d.bowlerName}.`;
  if (d.extraType === "WIDE") return `Wide ball on ${ball} from ${d.bowlerName}, ${d.extraRuns} run${d.extraRuns === 1 ? "" : "s"} including penalty.`;
  if (d.extraType === "NO_BALL") return `No-ball on ${ball} from ${d.bowlerName}; ${d.strikerName} takes ${d.runsOffBat} run${d.runsOffBat === 1 ? "" : "s"} off it.`;
  if (d.extraType) return `${d.extraType === "BYE" ? "Bye" : "Leg bye"} on ${ball}: ${d.extraRuns} run${d.extraRuns === 1 ? "" : "s"}.`;
  if (d.runsOffBat === 6) return `SIX! ${d.strikerName} launches ${d.bowlerName} over the boundary on ${ball}.`;
  if (d.runsOffBat === 4) return `FOUR! ${d.strikerName} finds the boundary off ${d.bowlerName} on ${ball}.`;
  if (d.runsOffBat === 0) return `Dot ball on ${ball}: ${d.bowlerName} keeps it tight to ${d.strikerName}.`;
  return `${d.strikerName} takes ${d.runsOffBat} run${d.runsOffBat === 1 ? "" : "s"} off ${d.bowlerName} on ${ball}.`;
}

export async function generateCommentaryForDelivery(
  matchId: string,
  deliveryId: string,
  summary: string
): Promise<void> {
  const started = Date.now();
  const provider = getProvider();
  let text: string | null = null;
  // Only a real provider output is labelled "AI". The local provider is a deterministic template.
  let source = provider.name === "local-fallback" ? "FALLBACK" : "AI";
  try {
    const ctx = await buildContext(matchId);
    text = await provider.generateCommentary(ctx, summary);
    if (!text) {
      text = await localProvider.generateCommentary(ctx, summary);
      source = "FALLBACK";
    }
  } catch (err) {
    logger.warn({ err }, "Commentary generation failed, using fallback");
    try {
      const ctx = await buildContext(matchId);
      text = await localProvider.generateCommentary(ctx, summary);
      source = "FALLBACK";
    } catch {
      text = summary;
      source = "FALLBACK";
    }
  }
  await prisma.commentary.upsert({
    where: { deliveryId },
    update: { text, source },
    create: { matchId, deliveryId, text, source },
  });
  await prisma.aIInteraction.create({
    data: {
      matchId,
      type: "COMMENTARY",
      provider: source === "AI" ? provider.name : "local-fallback",
      latencyMs: Date.now() - started,
      success: true,
    },
  });
}

/* ── Ask the Match ──────────────────────────────────────────────────────
 * Deterministic facts are computed from the DB. The LLM may only rephrase
 * them; any number it introduces that is not in the facts is rejected and
 * the deterministic answer is returned instead.
 */
export async function answerQuestion(matchId: string, question: string, userId?: string): Promise<{ answer: string; source: string }> {
  const started = Date.now();
  const ctx = await buildContext(matchId);
  const q = question.toLowerCase();
  const r = ctx.raw;
  const oversLeft = `${Math.floor((r.oversLimit * 6 - r.legalBalls) / 6)}.${(r.oversLimit * 6 - r.legalBalls) % 6}`;

  let facts: string;
  if (q.includes("score") || q.includes("how many runs") && !q.includes("need")) {
    facts = `${ctx.battingTeam} are ${ctx.score} after ${ctx.overs} overs in innings ${ctx.innings}. The current run rate is ${ctx.runRate.toFixed(2)}.`;
  } else if (q.includes("batting") || q.includes("on strike") || q.includes("who is batting")) {
    facts = `${ctx.striker} is on strike with ${ctx.strikerRuns} runs from ${ctx.strikerBalls} balls. ${ctx.nonStriker} is at the non-striker's end with ${ctx.nonStrikerRuns} runs.`;
  } else if (q.includes("top scorer") || q.includes("most runs") || q.includes("highest")) {
    facts = r.topScorer
      ? `${r.topScorer.name} has scored the most runs for ${ctx.battingTeam} in this innings, with ${r.topScorer.runs} runs.`
      : "No batter has scored yet in this innings.";
  } else if (q.includes("need") || q.includes("to win") || q.includes("required")) {
    if (ctx.target) {
      const needed = ctx.target - r.runs;
      facts = `${ctx.battingTeam} need ${needed} run${needed === 1 ? "" : "s"} to win from ${r.oversLimit * 6 - r.legalBalls} balls. The required run rate is ${ctx.requiredRunRate?.toFixed(2) ?? "—"}.`;
    } else {
      facts = "This is the first innings, so there is no target yet.";
    }
  } else if (q.includes("run rate")) {
    facts = `The current run rate is ${ctx.runRate.toFixed(2)} runs per over.`;
  } else if (q.includes("overs remaining") || q.includes("overs left") || q.includes("balls left")) {
    facts = `${oversLeft} overs remain in this innings (${r.oversLimit * 6 - r.legalBalls} balls).`;
  } else if (q.includes("bowler") || q.includes("bowling")) {
    facts = `${ctx.bowler} is bowling, with figures of ${ctx.bowlerFigures}.`;
  } else if (q.includes("last over") || q.includes("recent")) {
    facts = `The recent deliveries were: ${ctx.recentBalls}. The last over summary is ${r.lastOverSummary}.`;
  } else if (q.includes("partnership")) {
    facts = `The current partnership between ${r.partnershipBatters} is ${r.partnershipRuns} runs off ${r.partnershipBalls} balls.`;
  } else if (q.includes("advantage") || q.includes("who is winning") || q.includes("win probability") || q.includes("favourite") || q.includes("favorite")) {
    const pred = await getAIPrediction(matchId);
    facts = `Based on the current match state (model ${pred.modelVersion}), ${pred.teamA.name} have a ${Math.round(pred.teamA.prob * 100)}% win probability and ${pred.teamB.name} ${Math.round(pred.teamB.prob * 100)}%. These are model estimates, not guaranteed outcomes. Key factors: ${pred.factors.join("; ")}.`;
  } else if (q.includes("wicket")) {
    facts = `${r.wickets} wicket${r.wickets === 1 ? "" : "s"} have fallen. ${10 - r.wickets} wickets remain in hand.`;
  } else {
    facts = `${ctx.battingTeam} are ${ctx.score} after ${ctx.overs} overs (run rate ${ctx.runRate.toFixed(2)}). ${ctx.striker} is on ${ctx.strikerRuns} from ${ctx.strikerBalls} balls, ${ctx.nonStriker} on ${ctx.nonStrikerRuns}. ${ctx.bowler} is bowling (${ctx.bowlerFigures}). Current partnership: ${ctx.partnership}.${ctx.target ? ` ${ctx.battingTeam} need ${ctx.target - r.runs} more to win.` : ""}`;
  }

  const provider = getProvider();
  let answer = facts;
  let source = "DETERMINISTIC";
  if (provider.name !== "local-fallback") {
    try {
      const phrased = await provider.answerQuestion(ctx, question, facts);
      if (phrased && numbersAreGrounded(phrased, facts)) {
        answer = phrased;
        source = provider.name;
      }
    } catch (err) {
      logger.warn({ err }, "Ask-the-match LLM phrasing failed; using deterministic answer");
    }
  }

  await prisma.aIInteraction.create({
    data: {
      userId,
      matchId,
      type: "ASK",
      provider: source,
      latencyMs: Date.now() - started,
      success: true,
    },
  });
  return { answer, source };
}

function numbersAreGrounded(answer: string, facts: string): boolean {
  const answerNums = new Set((answer.match(/\d+(\.\d+)?/g) ?? []).map(Number));
  const factNums = new Set((facts.match(/\d+(\.\d+)?/g) ?? []).map(Number));
  for (const n of answerNums) {
    if (!factNums.has(n)) return false;
  }
  return true;
}

/* ── AI match prediction (rule-based model + optional LLM explanation) ── */
export async function getAIPrediction(matchId: string) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: { teamA: true, teamB: true },
  });
  if (!match) throw new ApiError(404, "NOT_FOUND", "Match not found");
  const innings = await prisma.innings.findFirst({
    where: { matchId, inningsNumber: match.currentInnings },
  });
  if (!innings) {
    return {
      teamA: { id: match.teamA.id, name: match.teamA.name, shortName: match.teamA.shortName, prob: 0.5 },
      teamB: { id: match.teamB.id, name: match.teamB.name, shortName: match.teamB.shortName, prob: 0.5 },
      projectedScore: 165,
      projectedTeam: match.teamA.id,
      factors: [
        "Pre-match baseline — match has not started yet",
        "Equal 50/50 win probability until the toss and first ball",
      ],
      confidence: 0.5,
      modelVersion: MODEL_VERSION,
      computedAt: new Date().toISOString(),
      explanation: null,
    };
  }
  const stats = await getStats(matchId);

  const prediction = computeWinPrediction({
    runs: innings.runs,
    wickets: innings.wickets,
    legalBalls: innings.legalBalls,
    oversLimit: match.oversLimit,
    target: match.target,
    recentRuns: stats.recentForm.runs,
    recentBalls: stats.recentForm.balls,
    teamA: { id: match.teamA.id, name: match.teamA.name, shortName: match.teamA.shortName },
    teamB: { id: match.teamB.id, name: match.teamB.name, shortName: match.teamB.shortName },
    battingTeamId: innings.battingTeamId,
    innings: match.currentInnings,
  });

  // Optional LLM explanation (never alters the numbers).
  const provider = getProvider();
  let explanation: string | null = null;
  if (provider.name !== "local-fallback") {
    try {
      const ctx = await buildContext(matchId);
      explanation = await provider.explainPrediction(
        ctx,
        `${prediction.teamA.name} ${Math.round(prediction.teamA.prob * 100)}% vs ${prediction.teamB.name} ${Math.round(prediction.teamB.prob * 100)}%. Projected score ${prediction.projectedScore}. Factors: ${prediction.factors.join("; ")}`
      );
    } catch {
      explanation = null;
    }
  }

  return { ...prediction, explanation };
}

/* ── AI innings summary: exactly three data-grounded highlights ───────── */
export async function generateInningsSummary(matchId: string, inningsNumber: number): Promise<string[]> {
  const innings = await prisma.innings.findFirst({
    where: { matchId, inningsNumber },
    include: { battingTeam: true },
  });
  if (!innings) return [];
  const topBatter = await prisma.batterStatistics.findFirst({
    where: { matchId, player: { teamId: innings.battingTeamId } },
    include: { player: true },
    orderBy: { runs: "desc" },
  });
  const topBowler = await prisma.bowlerStatistics.findFirst({
    where: { matchId, player: { teamId: innings.bowlingTeamId } },
    include: { player: true },
    orderBy: { wickets: "desc" },
  });
  // Cricket overs notation: 2.3 means two overs and three balls.
  const overs = `${Math.floor(innings.legalBalls / 6)}.${innings.legalBalls % 6}`;
  const highlights = [
    `${innings.battingTeam.name} posted ${innings.runs}/${innings.wickets} in ${overs} overs.`,
    topBatter
      ? `${topBatter.player.name} top-scored with ${topBatter.runs} runs off ${topBatter.balls} balls.`
      : "No batting statistics have been recorded for this innings yet.",
    topBowler && topBowler.wickets > 0
      ? `${topBowler.player.name} was the pick of the bowlers with ${topBowler.wickets} wickets.`
      : "No bowler has taken a wicket yet.",
  ];
  await prisma.aIInteraction.create({ data: { matchId, type: "SUMMARY", provider: "local-fallback", success: true } });
  return highlights;
}
