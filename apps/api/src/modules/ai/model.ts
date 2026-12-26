import type { WinPrediction } from "@krikbuzz/shared";

/**
 * Transparent rule-based win-probability model (v1).
 * The LLM never fabricates percentages — it may only explain these.
 * Inputs: current score, wickets in hand, overs left, required RR,
 * recent scoring form, batting depth.
 */
export const MODEL_VERSION = "rule-v1";

export interface ModelInput {
  runs: number;
  wickets: number;
  legalBalls: number;
  oversLimit: number;
  target: number | null;
  recentRuns: number; // runs in last 18 legal balls
  recentBalls: number;
  teamA: { id: string; name: string; shortName: string };
  teamB: { id: string; name: string; shortName: string };
  battingTeamId: string;
  innings: number;
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

export function computeWinPrediction(input: ModelInput): WinPrediction {
  const ballsLeft = input.oversLimit * 6 - input.legalBalls;
  const wicketsLeft = 10 - input.wickets;
  const currentRR = input.legalBalls > 0 ? input.runs / (input.legalBalls / 6) : 0;
  const recentRR = input.recentBalls > 0 ? input.recentRuns / (input.recentBalls / 6) : currentRR;
  const blendedRR = input.legalBalls > 12 ? 0.6 * recentRR + 0.4 * currentRR : currentRR;

  const factors: string[] = [];
  let battingScore = 0;

  if (input.innings === 1 || !input.target) {
    // First innings: project the total, compare against a par T20 score (~165).
    const projected = Math.round(input.runs + blendedRR * (ballsLeft / 6));
    const par = 165;
    battingScore = (projected - par) / 40 + (wicketsLeft - 5) * 0.08;
    factors.push(`Projected first-innings total: ${projected} (par ~${par})`);
    factors.push(`Current run rate ${currentRR.toFixed(2)}, recent form ${recentRR.toFixed(2)}`);
    factors.push(`${wicketsLeft} wickets in hand with ${Math.floor(ballsLeft / 6)}.${ballsLeft % 6} overs left`);
    const prob = sigmoid(battingScore);
    const battingIsA = input.battingTeamId === input.teamA.id;
    const aProb = battingIsA ? prob : 1 - prob;
    return {
      teamA: { ...input.teamA, prob: round2(aProb) },
      teamB: { ...input.teamB, prob: round2(1 - aProb) },
      projectedScore: projected,
      projectedTeam: input.battingTeamId,
      factors,
      confidence: clamp01(0.5 + Math.abs(prob - 0.5)),
      modelVersion: MODEL_VERSION,
      computedAt: new Date().toISOString(),
    };
  }

  // Chase: required RR vs blended RR, wickets in hand, balls left.
  const runsNeeded = input.target - input.runs;
  const requiredRR = ballsLeft > 0 ? runsNeeded / (ballsLeft / 6) : Infinity;
  battingScore =
    (blendedRR - requiredRR) * 0.55 + (wicketsLeft - 4) * 0.22 + (ballsLeft / 6 - 5) * 0.06;
  factors.push(`Need ${runsNeeded} runs from ${ballsLeft} balls (required RR ${requiredRR.toFixed(2)})`);
  factors.push(`Recent scoring form ${recentRR.toFixed(2)} vs required ${requiredRR.toFixed(2)}`);
  factors.push(`${wicketsLeft} wickets in hand`);
  const prob = sigmoid(battingScore);
  const battingIsA = input.battingTeamId === input.teamA.id;
  const aProb = battingIsA ? prob : 1 - prob;
  const projected = Math.round(input.runs + blendedRR * (ballsLeft / 6));
  return {
    teamA: { ...input.teamA, prob: round2(aProb) },
    teamB: { ...input.teamB, prob: round2(1 - aProb) },
    projectedScore: projected,
    projectedTeam: input.battingTeamId,
    factors,
    confidence: clamp01(0.55 + Math.abs(prob - 0.5) * 0.9),
    modelVersion: MODEL_VERSION,
    computedAt: new Date().toISOString(),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}
