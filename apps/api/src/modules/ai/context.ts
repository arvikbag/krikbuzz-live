import { prisma } from "../../config/db";
import { oversString, runRate } from "../cricket/engine";
import type { MatchContext } from "./providers";

/** Build the verified match context the LLM is allowed to talk about. */
export async function buildContext(matchId: string): Promise<MatchContext & {
  raw: {
    runs: number;
    wickets: number;
    legalBalls: number;
    oversLimit: number;
    battingTeamId: string;
    bowlingTeamId: string;
    topScorer: { name: string; runs: number } | null;
    lastOverSummary: string;
    partnershipRuns: number;
    partnershipBalls: number;
    partnershipBatters: string;
  };
}> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: { teamA: true, teamB: true },
  });
  if (!match) throw new Error("Match not found");

  const innings = await prisma.innings.findFirst({
    where: { matchId, inningsNumber: match.currentInnings },
    include: { battingTeam: true, bowlingTeam: true },
  });
  if (!innings) throw new Error("Innings not started");

  const [striker, nonStriker, bowler, recent, partnership, topBatter, lastOver] = await Promise.all([
    innings.strikerId ? prisma.batterStatistics.findUnique({ where: { matchId_playerId: { matchId, playerId: innings.strikerId } }, include: { player: true } }) : null,
    innings.nonStrikerId ? prisma.batterStatistics.findUnique({ where: { matchId_playerId: { matchId, playerId: innings.nonStrikerId } }, include: { player: true } }) : null,
    innings.bowlerId ? prisma.bowlerStatistics.findUnique({ where: { matchId_playerId: { matchId, playerId: innings.bowlerId } }, include: { player: true } }) : null,
    prisma.delivery.findMany({ where: { matchId }, orderBy: { seq: "desc" }, take: 6 }),
    prisma.partnership.findFirst({ where: { matchId, inningsId: innings.id }, orderBy: { wicketNumber: "desc" } }),
    prisma.batterStatistics.findFirst({
      where: { matchId, player: { teamId: innings.battingTeamId } },
      include: { player: true },
      orderBy: { runs: "desc" },
    }),
    prisma.delivery.findMany({ where: { matchId, inningsId: innings.id }, orderBy: { seq: "desc" }, take: 12 }),
  ]);

  const ballText = (d: (typeof recent)[number]) => {
    if (d.isWicket) return "W";
    if (d.extraType === "WIDE") return "WD";
    if (d.extraType === "NO_BALL") return "NB";
    if (d.extraType) return `${d.extraRuns}(${d.extraType})`;
    return String(d.totalRuns);
  };

  const lastOverBalls = lastOver.filter((d) => d.overNumber === (recent[0]?.overNumber ?? 1));
  const lastOverSummary = lastOverBalls.map(ballText).join(" ") || "—";

  const p1 = partnership ? await prisma.player.findUnique({ where: { id: partnership.batter1Id } }) : null;
  const p2 = partnership ? await prisma.player.findUnique({ where: { id: partnership.batter2Id } }) : null;

  const rr = runRate(innings.runs, innings.legalBalls);
  const ballsLeft = match.oversLimit * 6 - innings.legalBalls;
  const requiredRR =
    match.currentInnings === 2 && match.target && ballsLeft > 0
      ? (match.target - innings.runs) / (ballsLeft / 6)
      : null;

  return {
    matchId,
    battingTeam: innings.battingTeam.name,
    bowlingTeam: innings.bowlingTeam.name,
    score: `${innings.runs}/${innings.wickets}`,
    overs: oversString(innings.legalBalls),
    runRate: rr,
    target: match.target,
    requiredRunRate: requiredRR,
    striker: striker?.player.name ?? "—",
    strikerRuns: striker?.runs ?? 0,
    strikerBalls: striker?.balls ?? 0,
    nonStriker: nonStriker?.player.name ?? "—",
    nonStrikerRuns: nonStriker?.runs ?? 0,
    bowler: bowler?.player.name ?? "—",
    bowlerFigures: bowler ? `${oversString(bowler.balls)}-${bowler.wickets}` : "—",
    partnership: partnership ? `${partnership.runs} off ${partnership.balls} balls` : "0 off 0 balls",
    lastBall: recent[0] ? ballText(recent[0]) : "—",
    recentBalls: [...recent].reverse().map(ballText).join(" "),
    innings: match.currentInnings,
    status: match.status,
    result: match.result,
    raw: {
      runs: innings.runs,
      wickets: innings.wickets,
      legalBalls: innings.legalBalls,
      oversLimit: match.oversLimit,
      battingTeamId: innings.battingTeamId,
      bowlingTeamId: innings.bowlingTeamId,
      topScorer: topBatter ? { name: topBatter.player.name, runs: topBatter.runs } : null,
      lastOverSummary,
      partnershipRuns: partnership?.runs ?? 0,
      partnershipBalls: partnership?.balls ?? 0,
      partnershipBatters: `${p1?.name ?? "—"} & ${p2?.name ?? "—"}`,
    },
  };
}
