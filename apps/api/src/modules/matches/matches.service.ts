import { prisma } from "../../config/db";
import { ApiError } from "../../middleware/error";
import { oversString, runRate, requiredRunRate, projectedScore } from "../cricket/engine";
import type { MatchSnapshot, BallEventPayload } from "@krikbuzz/shared";

export async function getMatchOrThrow(matchId: string) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: { teamA: true, teamB: true },
  });
  if (!match) throw new ApiError(404, "NOT_FOUND", "Match not found");
  return match;
}

export async function listMatches() {
  const matches = await prisma.match.findMany({
    include: { teamA: true, teamB: true, innings: { orderBy: { inningsNumber: "asc" } } },
    orderBy: [{ status: "asc" }, { startsAt: "asc" }],
  });
  return matches.map((m) => {
    const current = m.innings[m.currentInnings - 1];
    return {
      id: m.id,
      format: m.format,
      oversLimit: m.oversLimit,
      status: m.status,
      venue: m.venue,
      startsAt: m.startsAt,
      tossInfo: m.tossInfo,
      result: m.result,
      target: m.target,
      currentInnings: m.currentInnings,
      teamA: m.teamA,
      teamB: m.teamB,
      score: current
        ? {
            runs: current.runs,
            wickets: current.wickets,
            overs: oversString(current.legalBalls),
            legalBalls: current.legalBalls,
            runRate: runRate(current.runs, current.legalBalls),
            battingTeamId: current.battingTeamId,
          }
        : null,
    };
  });
}

export async function getMatchDetail(matchId: string) {
  const m = await getMatchOrThrow(matchId);
  const innings = await prisma.innings.findMany({
    where: { matchId },
    include: { battingTeam: true, bowlingTeam: true },
    orderBy: { inningsNumber: "asc" },
  });
  return { ...m, innings };
}

async function playerName(playerId: string | null): Promise<string> {
  if (!playerId) return "—";
  const p = await prisma.player.findUnique({ where: { id: playerId } });
  return p?.name ?? "—";
}

export function toBallPayload(
  d: {
    id: string;
    matchId: string;
    seq: number;
    overNumber: number;
    ballNumber: number;
    strikerId: string;
    nonStrikerId: string;
    bowlerId: string;
    runsOffBat: number;
    extraType: string | null;
    extraRuns: number;
    totalRuns: number;
    isWicket: boolean;
    wicketType: string | null;
    bowlerCredited: boolean;
    isLegal: boolean;
    createdAt: Date;
  },
  inningsNumber: number,
  score: MatchSnapshot["score"],
  names: Map<string, string>
): BallEventPayload {
  return {
    matchId: d.matchId,
    eventId: d.id,
    seq: d.seq,
    innings: inningsNumber,
    over: d.overNumber,
    ball: d.ballNumber,
    striker: { id: d.strikerId, name: names.get(d.strikerId) ?? "—" },
    nonStriker: { id: d.nonStrikerId, name: names.get(d.nonStrikerId) ?? "—" },
    bowler: { id: d.bowlerId, name: names.get(d.bowlerId) ?? "—" },
    runsOffBat: d.runsOffBat,
    extraType: (d.extraType as BallEventPayload["extraType"]) ?? null,
    extraRuns: d.extraRuns,
    totalRuns: d.totalRuns,
    isWicket: d.isWicket,
    wicketType: d.wicketType,
    bowlerCredited: d.bowlerCredited,
    isLegal: d.isLegal,
    score,
    timestamp: d.createdAt.toISOString(),
  };
}

/** Authoritative snapshot — the single source of truth for score state. */
export async function buildSnapshot(matchId: string): Promise<MatchSnapshot> {
  const match = await getMatchOrThrow(matchId);
  const innings = await prisma.innings.findFirst({
    where: { matchId, inningsNumber: match.currentInnings },
    include: { battingTeam: true, bowlingTeam: true },
  });
  if (!innings) {
    throw new ApiError(404, "NOT_FOUND", "Innings not started");
  }

  const [strikerStats, nonStrikerStats, bowlerStats, recent, partnership, lastDelivery] = await Promise.all([
    innings.strikerId
      ? prisma.batterStatistics.findUnique({ where: { matchId_playerId: { matchId, playerId: innings.strikerId } } })
      : null,
    innings.nonStrikerId
      ? prisma.batterStatistics.findUnique({ where: { matchId_playerId: { matchId, playerId: innings.nonStrikerId } } })
      : null,
    innings.bowlerId
      ? prisma.bowlerStatistics.findUnique({ where: { matchId_playerId: { matchId, playerId: innings.bowlerId } } })
      : null,
    prisma.delivery.findMany({ where: { matchId }, orderBy: { seq: "desc" }, take: 12 }),
    prisma.partnership.findFirst({
      where: { matchId, inningsId: innings.id },
      orderBy: { wicketNumber: "desc" },
    }),
    prisma.delivery.findFirst({ where: { matchId }, orderBy: { seq: "desc" } }),
  ]);

  const score: MatchSnapshot["score"] = {
    battingTeam: { id: innings.battingTeam.id, name: innings.battingTeam.name, shortName: innings.battingTeam.shortName },
    bowlingTeam: { id: innings.bowlingTeam.id, name: innings.bowlingTeam.name, shortName: innings.bowlingTeam.shortName },
    runs: innings.runs,
    wickets: innings.wickets,
    overs: oversString(innings.legalBalls),
    legalBalls: innings.legalBalls,
    runRate: runRate(innings.runs, innings.legalBalls),
    target: match.target,
    requiredRunRate:
      match.currentInnings === 2 && match.target
        ? requiredRunRate(match.target, innings.runs, innings.legalBalls, match.oversLimit)
        : null,
    innings: match.currentInnings,
    status: match.status,
  };

  const names = new Map<string, string>();
  const ids = new Set<string>();
  recent.forEach((d) => {
    ids.add(d.strikerId);
    ids.add(d.nonStrikerId);
    ids.add(d.bowlerId);
  });
  if (innings.strikerId) ids.add(innings.strikerId);
  if (innings.nonStrikerId) ids.add(innings.nonStrikerId);
  if (innings.bowlerId) ids.add(innings.bowlerId);
  const players = await prisma.player.findMany({ where: { id: { in: [...ids] } } });
  players.forEach((p) => names.set(p.id, p.name));

  const sr = (s: { runs: number; balls: number } | null) => (s && s.balls > 0 ? (s.runs / s.balls) * 100 : 0);

  return {
    matchId,
    seq: lastDelivery?.seq ?? 0,
    status: match.status,
    score,
    striker: {
      id: innings.strikerId ?? "",
      name: await playerName(innings.strikerId),
      runs: strikerStats?.runs ?? 0,
      balls: strikerStats?.balls ?? 0,
      fours: strikerStats?.fours ?? 0,
      sixes: strikerStats?.sixes ?? 0,
      strikeRate: sr(strikerStats),
    },
    nonStriker: {
      id: innings.nonStrikerId ?? "",
      name: await playerName(innings.nonStrikerId),
      runs: nonStrikerStats?.runs ?? 0,
      balls: nonStrikerStats?.balls ?? 0,
      fours: nonStrikerStats?.fours ?? 0,
      sixes: nonStrikerStats?.sixes ?? 0,
      strikeRate: sr(nonStrikerStats),
    },
    bowler: {
      id: innings.bowlerId ?? "",
      name: await playerName(innings.bowlerId),
      overs: oversString(bowlerStats?.balls ?? 0),
      runs: bowlerStats?.runs ?? 0,
      wickets: bowlerStats?.wickets ?? 0,
      economy: bowlerStats && bowlerStats.balls > 0 ? bowlerStats.runs / (bowlerStats.balls / 6) : 0,
      maidens: bowlerStats?.maidens ?? 0,
    },
    recentBalls: recent
      .reverse()
      .map((d) => toBallPayload(d, match.currentInnings, score, names)),
    partnership: partnership
      ? { runs: partnership.runs, balls: partnership.balls, wicketNumber: partnership.wicketNumber }
      : { runs: 0, balls: 0, wicketNumber: 1 },
    result: match.result,
    timestamp: new Date().toISOString(),
  };
}

export async function getScorecard(matchId: string) {
  await getMatchOrThrow(matchId);
  const innings = await prisma.innings.findMany({
    where: { matchId },
    include: { battingTeam: true, bowlingTeam: true },
    orderBy: { inningsNumber: "asc" },
  });
  const result = [];
  for (const inn of innings) {
    const [batters, bowlers, wickets, partnerships] = await Promise.all([
      prisma.batterStatistics.findMany({
        where: { matchId, player: { teamId: inn.battingTeamId } },
        include: { player: true },
        orderBy: { player: { battingOrder: "asc" } },
      }),
      prisma.bowlerStatistics.findMany({
        where: { matchId, player: { teamId: inn.bowlingTeamId } },
        include: { player: true },
      }),
      prisma.wicket.findMany({ where: { matchId, inningsId: inn.id }, orderBy: { overNumber: "asc" } }),
      prisma.partnership.findMany({ where: { matchId, inningsId: inn.id }, orderBy: { wicketNumber: "asc" } }),
    ]);
    result.push({
      inningsNumber: inn.inningsNumber,
      battingTeam: inn.battingTeam,
      bowlingTeam: inn.bowlingTeam,
      runs: inn.runs,
      wickets: inn.wickets,
      overs: oversString(inn.legalBalls),
      completed: inn.completed,
      batters: batters.map((b) => ({
        player: b.player,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        out: b.out,
        dismissal: b.dismissal,
        strikeRate: b.balls > 0 ? (b.runs / b.balls) * 100 : 0,
      })),
      bowlers: bowlers.map((b) => ({
        player: b.player,
        overs: oversString(b.balls),
        balls: b.balls,
        runs: b.runs,
        wickets: b.wickets,
        maidens: b.maidens,
        economy: b.balls > 0 ? b.runs / (b.balls / 6) : 0,
      })),
      fallOfWickets: wickets,
      partnerships,
    });
  }
  return result;
}

export async function getCommentary(matchId: string, page = 1, pageSize = 30) {
  await getMatchOrThrow(matchId);
  const [items, total] = await Promise.all([
    prisma.commentary.findMany({
      where: { matchId },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.commentary.count({ where: { matchId } }),
  ]);
  return { items, total, page, pageSize };
}

/**
 * Replay source of truth: full ball payloads rebuilt from persisted deliveries.
 * Each event's score is recomputed deterministically from the innings history,
 * so replayed events are identical to the originally broadcast ones.
 */
export async function getEvents(matchId: string, afterSeq = 0, limit = 500) {
  const match = await getMatchOrThrow(matchId);
  const [innings, deliveries] = await Promise.all([
    prisma.innings.findMany({ where: { matchId }, include: { battingTeam: true, bowlingTeam: true } }),
    prisma.delivery.findMany({ where: { matchId }, orderBy: { seq: "asc" } }),
  ]);
  const inningsById = new Map(innings.map((i) => [i.id, i]));
  const playerIds = new Set<string>();
  deliveries.forEach((d) => {
    playerIds.add(d.strikerId);
    playerIds.add(d.nonStrikerId);
    playerIds.add(d.bowlerId);
  });
  const players = await prisma.player.findMany({ where: { id: { in: [...playerIds] } } });
  const names = new Map(players.map((p) => [p.id, p.name]));

  const running = new Map<string, { runs: number; wickets: number; legalBalls: number }>();
  const out: BallEventPayload[] = [];
  let truncated = false;
  for (const d of deliveries) {
    const inn = inningsById.get(d.inningsId);
    if (!inn) continue;
    const r = running.get(d.inningsId) ?? { runs: 0, wickets: 0, legalBalls: 0 };
    r.runs += d.totalRuns;
    if (d.isWicket) r.wickets += 1;
    if (d.isLegal) r.legalBalls += 1;
    running.set(d.inningsId, r);
    if (d.seq <= afterSeq) continue;
    if (out.length >= limit) {
      truncated = true;
      break;
    }
    const inningsNumber = inn.inningsNumber;
    const score: MatchSnapshot["score"] = {
      battingTeam: { id: inn.battingTeam.id, name: inn.battingTeam.name, shortName: inn.battingTeam.shortName },
      bowlingTeam: { id: inn.bowlingTeam.id, name: inn.bowlingTeam.name, shortName: inn.bowlingTeam.shortName },
      runs: r.runs,
      wickets: r.wickets,
      overs: oversString(r.legalBalls),
      legalBalls: r.legalBalls,
      runRate: runRate(r.runs, r.legalBalls),
      target: inningsNumber === 2 ? match.target : null,
      requiredRunRate:
        inningsNumber === 2 && match.target
          ? requiredRunRate(match.target, r.runs, r.legalBalls, match.oversLimit)
          : null,
      innings: inningsNumber,
      status: match.status,
    };
    out.push(toBallPayload(d, inningsNumber, score, names));
  }
  return { events: out, truncated };
}

export async function getStats(matchId: string) {
  const match = await getMatchOrThrow(matchId);
  const innings = await prisma.innings.findFirst({
    where: { matchId, inningsNumber: match.currentInnings },
    include: { battingTeam: true, bowlingTeam: true },
  });
  if (!innings) throw new ApiError(404, "NOT_FOUND", "Innings not started");

  const deliveries = await prisma.delivery.findMany({
    where: { matchId, inningsId: innings.id },
    orderBy: { seq: "asc" },
  });

  // Run rate per over + cumulative runs
  const perOver: Array<{ over: number; runs: number; cumulative: number; runRate: number; requiredRunRate: number | null }> = [];
  let cumulative = 0;
  const byOver = new Map<number, number>();
  deliveries.forEach((d) => byOver.set(d.overNumber, (byOver.get(d.overNumber) ?? 0) + d.totalRuns));
  const maxOver = Math.max(0, ...byOver.keys());
  // Chase series: required run rate at the end of each over, from the stored target.
  const target = match.currentInnings === 2 ? match.target : null;
  for (let o = 1; o <= maxOver; o++) {
    const runs = byOver.get(o) ?? 0;
    cumulative += runs;
    perOver.push({
      over: o,
      runs,
      cumulative,
      runRate: cumulative / o,
      requiredRunRate: target ? requiredRunRate(target, cumulative, o * 6, match.oversLimit) : null,
    });
  }

  const wickets = await prisma.wicket.findMany({ where: { matchId, inningsId: innings.id }, orderBy: { overNumber: "asc" } });
  const partnerships = await prisma.partnership.findMany({
    where: { matchId, inningsId: innings.id },
    orderBy: { wicketNumber: "asc" },
  });

  // Recent form: runs in last 18 legal balls
  const legal = deliveries.filter((d) => d.isLegal).slice(-18);
  const recentRuns = legal.reduce((a, d) => a + d.totalRuns, 0);

  return {
    currentInnings: match.currentInnings,
    perOver,
    fallOfWickets: wickets.map((w) => ({ over: w.overNumber, score: w.scoreAtFall, batterOutId: w.batterOutId, type: w.type })),
    partnerships,
    projectedScore: projectedScore(innings.runs, innings.legalBalls, match.oversLimit),
    recentForm: { runs: recentRuns, balls: legal.length, runRate: legal.length ? recentRuns / (legal.length / 6) : 0 },
    runRate: runRate(innings.runs, innings.legalBalls),
    requiredRunRate:
      match.currentInnings === 2 && match.target
        ? requiredRunRate(match.target, innings.runs, innings.legalBalls, match.oversLimit)
        : null,
    target: match.target,
    oversRemaining: oversString(match.oversLimit * 6 - innings.legalBalls),
  };
}
