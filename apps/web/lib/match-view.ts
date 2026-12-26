import type { MatchSummary, TeamRef } from "@/lib/types";

/**
 * View model for a match list entry. The list endpoint returns a compact score
 * (`battingTeamId` only) plus top-level `target`, so the batting team and the
 * required run rate are derived here from fields the API actually sends.
 */
export interface SummaryView {
  batting: TeamRef | null;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  target: number | null;
  requiredRunRate: number | null;
  ballsLeft: number | null;
}

export function summaryView(m: MatchSummary): SummaryView | null {
  const s = m.score;
  if (!s) return null;
  const batting = s.battingTeamId === m.teamA.id ? m.teamA : s.battingTeamId === m.teamB.id ? m.teamB : null;
  const totalBalls = m.oversLimit * 6;
  const ballsLeft = Math.max(0, totalBalls - s.legalBalls);
  const target = m.target ?? null;
  const requiredRunRate =
    target !== null && ballsLeft > 0 ? Math.round(((Math.max(0, target - s.runs) * 6) / ballsLeft) * 100) / 100 : null;
  return {
    batting,
    runs: s.runs,
    wickets: s.wickets,
    overs: s.overs,
    runRate: s.runRate,
    target,
    requiredRunRate,
    ballsLeft,
  };
}
