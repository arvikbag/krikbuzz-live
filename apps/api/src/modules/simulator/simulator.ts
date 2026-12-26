import { prisma } from "../../config/db";
import { env } from "../../config/env";
import { logger } from "../../config/logger";
import { mulberry32, Rng } from "../cricket/rng";
import { applyDelivery, generateOutcome, currentInnings, oversString, runRate } from "../cricket/engine";
import type { MatchEngineState, InningsState } from "../cricket/types";
import { buildSnapshot, toBallPayload } from "../matches/matches.service";
import { generateCommentaryForDelivery, deliverySummaryText, generateInningsSummary, getAIPrediction } from "../ai/ai.service";
import { scoreMatch } from "../predictions/predictions.service";
import { invalidateLeaderboardCache } from "../leaderboard/leaderboard.service";
import { broadcastToMatch } from "../websocket/socket";

/**
 * The simulator is a backend service — it never runs in the browser.
 * It keeps authoritative in-memory engine state per match, persists every
 * delivery transactionally, and broadcasts each ball over Socket.IO.
 * State is rebuilt from the database on boot (recovery-safe).
 */

const states = new Map<string, MatchEngineState>();
const timers = new Map<string, ReturnType<typeof setInterval>>();
const restartTimers = new Map<string, ReturnType<typeof setTimeout>>();
const rngs = new Map<string, Rng>();

function rngFor(matchId: string): Rng {
  if (!rngs.has(matchId)) rngs.set(matchId, mulberry32(env.SIMULATOR_SEED + hashCode(matchId)));
  return rngs.get(matchId)!;
}

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/* ── State rebuild from DB (boot / recovery) ──────────────────────────── */
export async function rebuildState(matchId: string): Promise<MatchEngineState | null> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: { teamA: true, teamB: true },
  });
  if (!match) return null;

  const playersA = await prisma.player.findMany({ where: { teamId: match.teamAId }, orderBy: { battingOrder: "asc" } });
  const playersB = await prisma.player.findMany({ where: { teamId: match.teamBId }, orderBy: { battingOrder: "asc" } });
  const battingOrder: Record<string, string[]> = {
    [match.teamAId]: playersA.map((p) => p.id),
    [match.teamBId]: playersB.map((p) => p.id),
  };
  const bowlingOrder: Record<string, string[]> = {
    [match.teamAId]: playersA.map((p) => p.id),
    [match.teamBId]: playersB.map((p) => p.id),
  };

  const inningsRows = await prisma.innings.findMany({ where: { matchId }, orderBy: { inningsNumber: "asc" } });
  if (inningsRows.length === 0) return null;

  const batterStats = await prisma.batterStatistics.findMany({ where: { matchId } });
  const bowlerStats = await prisma.bowlerStatistics.findMany({ where: { matchId } });
  const lastDelivery = await prisma.delivery.findFirst({ where: { matchId }, orderBy: { seq: "desc" } });
  const deliveries = await prisma.delivery.findMany({ where: { matchId }, orderBy: { seq: "asc" } });

  const innings: InningsState[] = inningsRows.map((row) => {
    // Seed every player in the batting/bowling order exactly as startNextInnings does, then overlay
    // persisted stats. Players who have not yet batted or bowled have no stats rows, so without this
    // seeding the next striker/bowler would be missing from the rebuilt state.
    const batters: InningsState["batters"] = {};
    for (const id of battingOrder[row.battingTeamId] ?? []) {
      batters[id] = { playerId: id, runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
    }
    for (const s of batterStats.filter((b) => battingOrder[row.battingTeamId]?.includes(b.playerId))) {
      batters[s.playerId] = { playerId: s.playerId, runs: s.runs, balls: s.balls, fours: s.fours, sixes: s.sixes, out: s.out, dismissal: s.dismissal ?? undefined };
    }
    const bowlers: InningsState["bowlers"] = {};
    for (const id of bowlingOrder[row.bowlingTeamId] ?? []) {
      bowlers[id] = { playerId: id, balls: 0, runs: 0, wickets: 0, maidens: 0 };
    }
    for (const s of bowlerStats.filter((b) => bowlingOrder[row.bowlingTeamId]?.includes(b.playerId))) {
      bowlers[s.playerId] = { playerId: s.playerId, balls: s.balls, runs: s.runs, wickets: s.wickets, maidens: s.maidens };
    }
    // Recompute current-over bowler runs + previous over bowler from deliveries.
    const innDeliveries = deliveries.filter((d) => d.inningsId === row.id);
    const currentOver = Math.floor(row.legalBalls / 6) + 1;
    const overDeliveries = innDeliveries.filter((d) => d.overNumber === currentOver);
    const overBowlerRuns = overDeliveries.reduce(
      (a, d) => a + (d.extraType === "BYE" || d.extraType === "LEG_BYE" ? 0 : d.totalRuns),
      0
    );
    const prevOverDeliveries = innDeliveries.filter((d) => d.overNumber === currentOver - 1);
    const prevOverBowlerId = prevOverDeliveries.length ? prevOverDeliveries[prevOverDeliveries.length - 1].bowlerId : null;
    return {
      number: row.inningsNumber,
      battingTeamId: row.battingTeamId,
      bowlingTeamId: row.bowlingTeamId,
      runs: row.runs,
      wickets: row.wickets,
      legalBalls: row.legalBalls,
      strikerId: row.strikerId ?? battingOrder[row.battingTeamId][0],
      nonStrikerId: row.nonStrikerId ?? battingOrder[row.battingTeamId][1],
      bowlerId: row.bowlerId ?? bowlingOrder[row.bowlingTeamId][0],
      batters,
      bowlers,
      partnership: { batter1Id: row.strikerId ?? "", batter2Id: row.nonStrikerId ?? "", runs: 0, balls: 0, wicketNumber: row.wickets + 1 },
      completed: row.completed,
      overBowlerRuns,
      prevOverBowlerId,
    };
  });

  const current = innings[match.currentInnings - 1];
  const partnershipRow = await prisma.partnership.findFirst({
    where: { matchId, inningsId: inningsRows[match.currentInnings - 1]?.id },
    orderBy: { wicketNumber: "desc" },
  });
  if (partnershipRow && current) {
    current.partnership = {
      batter1Id: partnershipRow.batter1Id,
      batter2Id: partnershipRow.batter2Id,
      runs: partnershipRow.runs,
      balls: partnershipRow.balls,
      wicketNumber: partnershipRow.wicketNumber,
    };
  }

  const state: MatchEngineState = {
    matchId,
    oversLimit: match.oversLimit,
    ballsPerOver: 6,
    maxBallsPerBowler: Math.ceil(match.oversLimit / 5) * 6,
    innings,
    currentInnings: match.currentInnings,
    target: match.target,
    status: match.status === "COMPLETED" ? "COMPLETED" : match.status === "UPCOMING" ? "LIVE" : "LIVE",
    result: match.result,
    seq: lastDelivery?.seq ?? 0,
    battingOrder,
    bowlingOrder,
    nextBatterIdx: {
      [match.teamAId]: 2 + (innings.find((i) => i.battingTeamId === match.teamAId)?.wickets ?? 0),
      [match.teamBId]: 2 + (innings.find((i) => i.battingTeamId === match.teamBId)?.wickets ?? 0),
    },
  };
  states.set(matchId, state);
  return state;
}

/* ── One ball ─────────────────────────────────────────────────────────── */
export async function tick(matchId: string): Promise<void> {
  let state = states.get(matchId);
  if (!state) state = (await rebuildState(matchId)) ?? undefined;
  if (!state || state.status === "COMPLETED") return;

  const rng = rngFor(matchId);
  const outcome = generateOutcome(rng);
  const { state: next, delivery, events } = applyDelivery(state, outcome, rng);

  // The delivery belongs to the innings that was in progress BEFORE this ball,
  // even when this ball ends that innings (currentInnings has already advanced).
  const inningsNo = state.currentInnings;
  const inn = next.innings[inningsNo - 1];
  const inningsRow = await prisma.innings.findFirst({
    where: { matchId, inningsNumber: inningsNo },
  });
  if (!inningsRow) {
    // Never advance in-memory state for a ball that was not persisted (no seq gaps).
    logger.error({ matchId, inningsNo }, "Innings row missing during tick; ball not applied");
    return;
  }

  const strikerBefore = state.innings[state.currentInnings - 1];
  const strikerStatsBefore = strikerBefore.batters[delivery.strikerId];
  const bowlerStatsBefore = strikerBefore.bowlers[delivery.bowlerId];

  // Persist atomically: delivery + stats + innings + wicket + partnership + event.
  const created = await prisma.$transaction(async (tx) => {
    const d = await tx.delivery.create({
      data: {
        matchId,
        inningsId: inningsRow.id,
        seq: delivery.seq,
        overNumber: delivery.overNumber,
        ballNumber: delivery.ballNumber,
        strikerId: delivery.strikerId,
        nonStrikerId: delivery.nonStrikerId,
        bowlerId: delivery.bowlerId,
        runsOffBat: delivery.runsOffBat,
        extraType: delivery.extraType,
        extraRuns: delivery.extraRuns,
        totalRuns: delivery.totalRuns,
        isWicket: delivery.isWicket,
        wicketType: delivery.wicketType,
        bowlerCredited: delivery.bowlerCredited,
        isLegal: delivery.isLegal,
      },
    });

    const strikerAfter = inn.batters[delivery.strikerId];
    await tx.batterStatistics.upsert({
      where: { matchId_playerId: { matchId, playerId: delivery.strikerId } },
      update: {
        runs: strikerAfter.runs,
        balls: strikerAfter.balls,
        fours: strikerAfter.fours,
        sixes: strikerAfter.sixes,
        out: strikerAfter.out,
        dismissal: strikerAfter.dismissal ?? null,
      },
      create: { matchId, playerId: delivery.strikerId, runs: strikerAfter.runs, balls: strikerAfter.balls, fours: strikerAfter.fours, sixes: strikerAfter.sixes, out: strikerAfter.out, dismissal: strikerAfter.dismissal ?? null },
    });
    void strikerStatsBefore;

    const bowlerAfter = inn.bowlers[delivery.bowlerId];
    await tx.bowlerStatistics.upsert({
      where: { matchId_playerId: { matchId, playerId: delivery.bowlerId } },
      update: { balls: bowlerAfter.balls, runs: bowlerAfter.runs, wickets: bowlerAfter.wickets, maidens: bowlerAfter.maidens },
      create: { matchId, playerId: delivery.bowlerId, balls: bowlerAfter.balls, runs: bowlerAfter.runs, wickets: bowlerAfter.wickets, maidens: bowlerAfter.maidens },
    });
    void bowlerStatsBefore;

    await tx.innings.update({
      where: { id: inningsRow.id },
      data: {
        runs: inn.runs,
        wickets: inn.wickets,
        legalBalls: inn.legalBalls,
        strikerId: inn.strikerId,
        nonStrikerId: inn.nonStrikerId,
        bowlerId: inn.bowlerId,
        completed: inn.completed,
        endedAt: inn.completed ? new Date() : null,
      },
    });

    if (delivery.isWicket && delivery.batterOutId) {
      await tx.wicket.create({
        data: {
          matchId,
          inningsId: inningsRow.id,
          deliveryId: d.id,
          batterOutId: delivery.batterOutId,
          bowlerId: delivery.bowlerCredited ? delivery.bowlerId : null,
          type: delivery.wicketType!,
          scoreAtFall: inn.runs,
          overNumber: delivery.overNumber,
        },
      });
    }

    // Partnership bookkeeping
    const openPartnership = await tx.partnership.findFirst({
      where: { matchId, inningsId: inningsRow.id },
      orderBy: { wicketNumber: "desc" },
    });
    if (delivery.isWicket && inn.wickets < 10) {
      if (openPartnership) {
        await tx.partnership.update({
          where: { id: openPartnership.id },
          data: { runs: inn.partnership.runs, balls: inn.partnership.balls },
        });
      }
      await tx.partnership.create({
        data: {
          matchId,
          inningsId: inningsRow.id,
          wicketNumber: inn.partnership.wicketNumber,
          batter1Id: inn.partnership.batter1Id,
          batter2Id: inn.partnership.batter2Id,
          runs: 0,
          balls: 0,
        },
      });
    } else if (openPartnership) {
      await tx.partnership.update({
        where: { id: openPartnership.id },
        data: { runs: inn.partnership.runs, balls: inn.partnership.balls },
      });
    }

    await tx.matchEvent.create({
      data: { matchId, seq: delivery.seq, type: delivery.isWicket ? "WICKET" : "BALL", payload: { deliveryId: d.id, seq: delivery.seq } },
    });

    return d;
  });

  // Commit engine state only after the ball is durably persisted.
  states.set(matchId, next);

  // Broadcast immediately — AI commentary must never delay the score.
  const snapshot = await buildSnapshot(matchId);
  const names = new Map<string, string>();
  const players = await prisma.player.findMany({
    where: { id: { in: [delivery.strikerId, delivery.nonStrikerId, delivery.bowlerId] } },
  });
  players.forEach((p) => names.set(p.id, p.name));
  const payload = toBallPayload(created, inn.number, snapshot.score, names);

  broadcastToMatch(matchId, "ball:new", payload);
  broadcastToMatch(matchId, "score:updated", snapshot);
  if (delivery.isWicket) broadcastToMatch(matchId, "wicket:fallen", payload);

  // Async AI commentary (fire-and-forget, persisted + broadcast when ready).
  const summary = deliverySummaryText({
    strikerName: names.get(delivery.strikerId) ?? "Batter",
    bowlerName: names.get(delivery.bowlerId) ?? "Bowler",
    runsOffBat: delivery.runsOffBat,
    extraType: delivery.extraType,
    extraRuns: delivery.extraRuns,
    totalRuns: delivery.totalRuns,
    isWicket: delivery.isWicket,
    wicketType: delivery.wicketType,
    overNumber: delivery.overNumber,
    ballNumber: delivery.ballNumber,
  });
  generateCommentaryForDelivery(matchId, created.id, summary)
    .then(async () => {
      const commentary = await prisma.commentary.findUnique({ where: { deliveryId: created.id } });
      if (commentary) broadcastToMatch(matchId, "commentary:new", { ...commentary, seq: delivery.seq });
    })
    .catch((err) => logger.warn({ err }, "Commentary pipeline failed"));

  // Prediction model refresh (cheap, rule-based).
  getAIPrediction(matchId)
    .then((pred) => broadcastToMatch(matchId, "prediction:updated", pred))
    .catch(() => undefined);

  // Innings / match lifecycle
  if (events.includes("INNINGS_COMPLETE") && next.currentInnings === 2 && next.status !== "COMPLETED") {
    await handleInningsTransition(matchId, next);
  }
  if (events.includes("MATCH_COMPLETE")) {
    await handleMatchComplete(matchId, next);
  }
}

async function handleInningsTransition(matchId: string, state: MatchEngineState): Promise<void> {
  const inn2 = state.innings[1];
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match || !inn2) return;
  await prisma.$transaction(async (tx) => {
    await tx.match.update({
      where: { id: matchId },
      data: { currentInnings: 2, target: state.target, status: "LIVE" },
    });
    const existing = await tx.innings.findFirst({ where: { matchId, inningsNumber: 2 } });
    if (!existing) {
      await tx.innings.create({
        data: {
          matchId,
          inningsNumber: 2,
          battingTeamId: inn2.battingTeamId,
          bowlingTeamId: inn2.bowlingTeamId,
          strikerId: inn2.strikerId,
          nonStrikerId: inn2.nonStrikerId,
          bowlerId: inn2.bowlerId,
        },
      });
      const innRow = await tx.innings.findFirstOrThrow({ where: { matchId, inningsNumber: 2 } });
      await tx.partnership.create({
        data: {
          matchId,
          inningsId: innRow.id,
          wicketNumber: 1,
          batter1Id: inn2.partnership.batter1Id,
          batter2Id: inn2.partnership.batter2Id,
        },
      });
    }
  });
  broadcastToMatch(matchId, "innings:completed", { matchId, innings: 1, target: state.target });
  const highlights = await generateInningsSummary(matchId, 1).catch(() => []);
  broadcastToMatch(matchId, "commentary:new", { matchId, text: highlights.join(" "), source: "SUMMARY", highlights });
  logger.info({ matchId, target: state.target }, "Innings break — chase set");
}

async function handleMatchComplete(matchId: string, state: MatchEngineState): Promise<void> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: { teamA: true, teamB: true },
  });
  if (!match) return;
  // Localise the engine's placeholder result with real team names.
  const result = (state.result ?? "Match completed")
    .replace("Team 1", match.teamA.name)
    .replace("Team 2", match.teamB.name);
  await prisma.match.update({ where: { id: matchId }, data: { status: "COMPLETED", result } });
  broadcastToMatch(matchId, "match:completed", { matchId, result, score: state.innings[state.currentInnings - 1] });

  // Score predictions (idempotent) + refresh leaderboard.
  try {
    const { scored, pointsAwarded } = await scoreMatch(matchId);
    invalidateLeaderboardCache();
    broadcastToMatch(matchId, "leaderboard:updated", { matchId, scored, pointsAwarded });
    logger.info({ matchId, scored, pointsAwarded }, "Predictions scored");
  } catch (err) {
    logger.error({ err, matchId }, "Prediction scoring failed");
  }

  // Schedule the next demo match lifecycle.
  if (match.simulatorOn) {
    const t = setTimeout(() => {
      resetMatch(matchId).catch((err) => logger.error({ err, matchId }, "Auto-reset failed"));
    }, env.MATCH_RESTART_DELAY_MS);
    restartTimers.set(matchId, t);
  }
}

/* ── Lifecycle controls ───────────────────────────────────────────────── */
export function startSimulatorFor(matchId: string): void {
  if (timers.has(matchId)) return;
  const timer = setInterval(() => {
    tick(matchId).catch((err) => logger.error({ err, matchId }, "Simulator tick failed"));
  }, env.BALL_INTERVAL_MS);
  timers.set(matchId, timer);
  logger.info({ matchId, intervalMs: env.BALL_INTERVAL_MS }, "Simulator started");
}

export function stopSimulatorFor(matchId: string): void {
  const timer = timers.get(matchId);
  if (timer) {
    clearInterval(timer);
    timers.delete(matchId);
  }
  const restart = restartTimers.get(matchId);
  if (restart) {
    clearTimeout(restart);
    restartTimers.delete(matchId);
  }
  logger.info({ matchId }, "Simulator stopped");
}

export function isSimulatorRunning(matchId: string): boolean {
  return timers.has(matchId);
}

export async function initSimulator(): Promise<void> {
  if (!env.SIMULATOR_ENABLED) {
    logger.info("Simulator disabled via SIMULATOR_ENABLED=false");
    return;
  }
  const matches = await prisma.match.findMany({ where: { simulatorOn: true, status: { in: ["LIVE", "COMPLETED"] } } });
  for (const m of matches) {
    if (m.status === "COMPLETED") {
      // A finished match with the simulator on must not stay finished. The restart timer lives in
      // process memory and is lost on restart, so schedule it again here.
      if (!restartTimers.has(m.id)) {
        const t = setTimeout(() => {
          restartTimers.delete(m.id);
          resetMatch(m.id).catch((err) => logger.error({ err, matchId: m.id }, "Auto-reset failed"));
        }, env.MATCH_RESTART_DELAY_MS);
        restartTimers.set(m.id, t);
      }
      continue;
    }
    await rebuildState(m.id);
    startSimulatorFor(m.id);
  }
  logger.info({ matches: matches.map((m) => ({ id: m.id, status: m.status })) }, "Simulator initialised");
}

/** Safe reset: clears match-scoped data in one transaction and re-initialises. */
export async function resetMatch(matchId: string): Promise<void> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: { teamA: true, teamB: true },
  });
  if (!match) throw new Error("Match not found");

  stopSimulatorFor(matchId);
  states.delete(matchId);

  await prisma.$transaction(async (tx) => {
    // Reverse every leaderboard and user total contributed by this match's predictions, so the
    // totals stay consistent with the prediction records that are about to be deleted.
    const predictions = await tx.userPrediction.findMany({ where: { matchId }, select: { userId: true, pointsAwarded: true } });
    for (const p of predictions) {
      const pts = p.pointsAwarded ?? 0;
      await tx.leaderboardEntry.updateMany({
        where: { userId: p.userId },
        data: {
          totalPredictions: { decrement: 1 },
          ...(pts > 0 ? { points: { decrement: pts }, correctCount: { decrement: 1 } } : {}),
        },
      });
      if (pts > 0) await tx.user.update({ where: { id: p.userId }, data: { points: { decrement: pts } } });
    }
    await tx.delivery.deleteMany({ where: { matchId } });
    await tx.matchEvent.deleteMany({ where: { matchId } });
    await tx.commentary.deleteMany({ where: { matchId } });
    await tx.wicket.deleteMany({ where: { matchId } });
    await tx.partnership.deleteMany({ where: { matchId } });
    await tx.batterStatistics.deleteMany({ where: { matchId } });
    await tx.bowlerStatistics.deleteMany({ where: { matchId } });
    await tx.innings.deleteMany({ where: { matchId } });
    await tx.userPrediction.deleteMany({ where: { matchId } });
    await tx.predictionResult.deleteMany({ where: { question: { matchId } } });
    await tx.predictionQuestion.deleteMany({ where: { matchId } });
    await tx.chatMessage.deleteMany({ where: { matchId } });
    await tx.match.update({
      where: { id: matchId },
      data: { status: "LIVE", currentInnings: 1, target: null, result: null, simulatorOn: true },
    });
  });

  invalidateLeaderboardCache();

  // Re-seed innings 1 + stats + partnership + questions.
  const batters = await prisma.player.findMany({ where: { teamId: match.teamAId }, orderBy: { battingOrder: "asc" } });
  const bowlers = await prisma.player.findMany({ where: { teamId: match.teamBId }, orderBy: { battingOrder: "asc" } });
  const inn = await prisma.innings.create({
    data: {
      matchId,
      inningsNumber: 1,
      battingTeamId: match.teamAId,
      bowlingTeamId: match.teamBId,
      strikerId: batters[0].id,
      nonStrikerId: batters[1].id,
      bowlerId: bowlers[0].id,
    },
  });
  for (const p of batters) await prisma.batterStatistics.create({ data: { matchId, playerId: p.id } });
  for (const p of bowlers) await prisma.bowlerStatistics.create({ data: { matchId, playerId: p.id } });
  await prisma.partnership.create({
    data: { matchId, inningsId: inn.id, wicketNumber: 1, batter1Id: batters[0].id, batter2Id: batters[1].id },
  });

  const questions = [
    { type: "WINNER" as const, question: "Who will win the match?", options: [match.teamA.shortName, match.teamB.shortName], points: 10 },
    { type: "TOTAL_RANGE" as const, question: "First innings total?", options: ["Under 140", "140-159", "160-179", "180-199", "200+"], points: 5 },
    { type: "TOP_SCORER" as const, question: "Top scorer of the match?", options: ["Rohit Sharma", "Virat Kohli", "Travis Head", "Glenn Maxwell", "Other"], points: 8 },
    { type: "TOTAL_WICKETS" as const, question: "Total wickets in the match?", options: ["Under 10", "10-13", "14-16", "17+"], points: 5 },
  ];
  for (const q of questions) {
    await prisma.predictionQuestion.create({ data: { ...q, matchId, options: q.options } });
  }

  await rebuildState(matchId);
  startSimulatorFor(matchId);
  broadcastToMatch(matchId, "match:snapshot", await buildSnapshot(matchId));
  logger.info({ matchId }, "Match reset complete");
}

export function simulatorStatus(matchId: string): { running: boolean; seq: number; status: string } {
  const state = states.get(matchId);
  return { running: isSimulatorRunning(matchId), seq: state?.seq ?? 0, status: state?.status ?? "UNKNOWN" };
}

export { oversString, runRate };

/**
 * Test hook: drop the in-memory engine state so the next tick must rebuild it from the database,
 * exactly as after a process restart. Not used by application code.
 */
export function evictMatchStateForTests(matchId: string): void {
  states.delete(matchId);
}
