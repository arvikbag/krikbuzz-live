import { Rng } from "./rng";
import {
  ApplyResult,
  BatterState,
  BowlerState,
  DeliveryRecord,
  EngineEvent,
  InningsState,
  MatchEngineState,
  Outcome,
  WicketType,
} from "./types";

/* ── Outcome generation (weighted, realistic T20 distribution) ────────── */
const OUTCOME_TABLE: Array<{ weight: number; make: (rng: Rng) => Outcome }> = [
  { weight: 0.30, make: () => ({ kind: "RUNS", runs: 0 }) },
  { weight: 0.36, make: () => ({ kind: "RUNS", runs: 1 }) },
  { weight: 0.09, make: () => ({ kind: "RUNS", runs: 2 }) },
  { weight: 0.01, make: () => ({ kind: "RUNS", runs: 3 }) },
  { weight: 0.12, make: () => ({ kind: "RUNS", runs: 4 }) },
  { weight: 0.06, make: () => ({ kind: "RUNS", runs: 6 }) },
  { weight: 0.035, make: (rng) => wicketOutcome(rng) },
  { weight: 0.02, make: (rng) => ({ kind: "WIDE", extraRuns: rng() < 0.15 ? 1 : 0 }) },
  { weight: 0.015, make: (rng) => ({ kind: "NO_BALL", runsOffBat: rng() < 0.3 ? 1 : 0 }) },
  { weight: 0.01, make: (rng) => ({ kind: rng() < 0.5 ? "BYE" : "LEG_BYE", runs: 1 }) },
];

function wicketOutcome(rng: Rng): Outcome {
  const r = rng();
  let wicketType: WicketType;
  if (r < 0.45) wicketType = "CAUGHT";
  else if (r < 0.75) wicketType = "BOWLED";
  else if (r < 0.85) wicketType = "LBW";
  else if (r < 0.93) wicketType = "RUN_OUT";
  else if (r < 0.98) wicketType = "STUMPED";
  else wicketType = "HIT_WICKET";
  return { kind: "WICKET", wicketType, bowlerCredited: wicketType !== "RUN_OUT" };
}

export function generateOutcome(rng: Rng): Outcome {
  let r = rng();
  for (const row of OUTCOME_TABLE) {
    if (r < row.weight) return row.make(rng);
    r -= row.weight;
  }
  return { kind: "RUNS", runs: 1 };
}

/* ── State construction ───────────────────────────────────────────────── */
export interface CreateMatchConfig {
  matchId: string;
  oversLimit: number;
  teamAId: string;
  teamBId: string;
  battingFirstTeamId: string;
  battingOrder: Record<string, string[]>;
  bowlingOrder: Record<string, string[]>;
  openingBowlerId: string;
}

function freshBatter(playerId: string): BatterState {
  return { playerId, runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
}

function freshBowler(playerId: string): BowlerState {
  return { playerId, balls: 0, runs: 0, wickets: 0, maidens: 0 };
}

export function createMatchState(cfg: CreateMatchConfig): MatchEngineState {
  const bowlingTeamId = cfg.battingFirstTeamId === cfg.teamAId ? cfg.teamBId : cfg.teamAId;
  const order = cfg.battingOrder[cfg.battingFirstTeamId];
  const innings: InningsState = {
    number: 1,
    battingTeamId: cfg.battingFirstTeamId,
    bowlingTeamId,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    strikerId: order[0],
    nonStrikerId: order[1],
    bowlerId: cfg.openingBowlerId,
    batters: Object.fromEntries(order.map((id) => [id, freshBatter(id)])),
    bowlers: Object.fromEntries(cfg.bowlingOrder[bowlingTeamId].map((id) => [id, freshBowler(id)])),
    partnership: { batter1Id: order[0], batter2Id: order[1], runs: 0, balls: 0, wicketNumber: 1 },
    completed: false,
    overBowlerRuns: 0,
    prevOverBowlerId: null,
  };
  return {
    matchId: cfg.matchId,
    oversLimit: cfg.oversLimit,
    ballsPerOver: 6,
    maxBallsPerBowler: Math.ceil(cfg.oversLimit / 5) * 6,
    innings: [innings],
    currentInnings: 1,
    target: null,
    status: "LIVE",
    result: null,
    seq: 0,
    battingOrder: cfg.battingOrder,
    bowlingOrder: cfg.bowlingOrder,
    nextBatterIdx: { [cfg.battingFirstTeamId]: 2, [bowlingTeamId]: 0 },
  };
}

export function currentInnings(state: MatchEngineState): InningsState {
  return state.innings[state.currentInnings - 1];
}

/* ── Helpers ──────────────────────────────────────────────────────────── */
export function oversString(legalBalls: number, ballsPerOver = 6): string {
  return `${Math.floor(legalBalls / ballsPerOver)}.${legalBalls % ballsPerOver}`;
}

export function runRate(runs: number, legalBalls: number): number {
  if (legalBalls === 0) return 0;
  return runs / (legalBalls / 6);
}

export function requiredRunRate(target: number, runs: number, legalBalls: number, oversLimit: number): number | null {
  const ballsLeft = oversLimit * 6 - legalBalls;
  if (ballsLeft <= 0) return null;
  return (target - runs) / (ballsLeft / 6);
}

export function projectedScore(runs: number, legalBalls: number, oversLimit: number): number {
  const ballsLeft = oversLimit * 6 - legalBalls;
  if (ballsLeft <= 0) return runs;
  return Math.round(runs + runRate(runs, legalBalls) * (ballsLeft / 6));
}

function swapStrike(inn: InningsState): void {
  const tmp = inn.strikerId;
  inn.strikerId = inn.nonStrikerId;
  inn.nonStrikerId = tmp;
}

function pickNextBowler(state: MatchEngineState, inn: InningsState, rng: Rng): string {
  const pool = state.bowlingOrder[inn.bowlingTeamId];
  const eligible = pool.filter((id) => {
    const b = inn.bowlers[id];
    return b && b.balls < state.maxBallsPerBowler && id !== inn.prevOverBowlerId;
  });
  if (eligible.length === 0) return inn.bowlerId; // fallback (should not happen with 11 players)
  return eligible[Math.floor(rng() * eligible.length)];
}

function startNextInnings(state: MatchEngineState, rng: Rng): void {
  const prev = currentInnings(state);
  const battingTeamId = prev.bowlingTeamId;
  const bowlingTeamId = prev.battingTeamId;
  const order = state.battingOrder[battingTeamId];
  const bowlers = state.bowlingOrder[bowlingTeamId];
  const inn: InningsState = {
    number: 2,
    battingTeamId,
    bowlingTeamId,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    strikerId: order[0],
    nonStrikerId: order[1],
    bowlerId: bowlers[0],
    batters: Object.fromEntries(order.map((id) => [id, freshBatter(id)])),
    bowlers: Object.fromEntries(bowlers.map((id) => [id, freshBowler(id)])),
    partnership: { batter1Id: order[0], batter2Id: order[1], runs: 0, balls: 0, wicketNumber: 1 },
    completed: false,
    overBowlerRuns: 0,
    prevOverBowlerId: null,
  };
  state.innings.push(inn);
  state.currentInnings = 2;
  state.target = prev.runs + 1;
  state.nextBatterIdx[battingTeamId] = 2;
  void rng;
}

function dismissalText(wicketType: WicketType, bowlerName: string | null): string {
  switch (wicketType) {
    case "BOWLED":
      return `b ${bowlerName ?? "bowler"}`;
    case "CAUGHT":
      return `c fielder b ${bowlerName ?? "bowler"}`;
    case "LBW":
      return `lbw b ${bowlerName ?? "bowler"}`;
    case "STUMPED":
      return `st b ${bowlerName ?? "bowler"}`;
    case "HIT_WICKET":
      return "hit wicket";
    case "RUN_OUT":
      return "run out";
  }
}

/* ── Core: apply one delivery ───────────────────────────────────────────
 * Centralised scoring rules. The frontend NEVER computes scores — it only
 * renders what this engine + the persisted Delivery rows say.
 */
export function applyDelivery(state: MatchEngineState, outcome: Outcome, rng: Rng = Math.random): ApplyResult {
  const next: MatchEngineState = structuredClone(state);
  const inn = currentInnings(next);
  const events: EngineEvent[] = [];

  const overNumber = Math.floor(inn.legalBalls / next.ballsPerOver) + 1;
  const ballNumber = (inn.legalBalls % next.ballsPerOver) + 1;

  const striker = inn.batters[inn.strikerId];
  const bowler = inn.bowlers[inn.bowlerId];

  const delivery: DeliveryRecord = {
    seq: next.seq + 1,
    innings: inn.number,
    overNumber,
    ballNumber,
    strikerId: inn.strikerId,
    nonStrikerId: inn.nonStrikerId,
    bowlerId: inn.bowlerId,
    runsOffBat: 0,
    extraType: null,
    extraRuns: 0,
    totalRuns: 0,
    isWicket: false,
    wicketType: null,
    bowlerCredited: false,
    isLegal: true,
    batterOutId: null,
  };

  let legal = true;
  let bowlerCharged = 0; // runs charged to bowler (excludes byes/leg-byes)
  let facedBall = true;

  switch (outcome.kind) {
    case "RUNS": {
      delivery.runsOffBat = outcome.runs;
      delivery.totalRuns = outcome.runs;
      striker.runs += outcome.runs;
      if (outcome.runs === 4) striker.fours += 1;
      if (outcome.runs === 6) striker.sixes += 1;
      bowlerCharged = outcome.runs;
      if (outcome.runs % 2 === 1) swapStrike(inn);
      break;
    }
    case "WIDE": {
      legal = false;
      facedBall = false;
      const extra = 1 + (outcome.extraRuns ?? 0);
      delivery.extraType = "WIDE";
      delivery.extraRuns = extra;
      delivery.totalRuns = extra;
      bowlerCharged = extra;
      if (extra % 2 === 1) swapStrike(inn);
      break;
    }
    case "NO_BALL": {
      legal = false;
      facedBall = false; // a no-ball does not count as a ball faced
      const bat = outcome.runsOffBat ?? 0;
      delivery.extraType = "NO_BALL";
      delivery.extraRuns = 1;
      delivery.runsOffBat = bat;
      delivery.totalRuns = 1 + bat;
      striker.runs += bat;
      if (bat === 4) striker.fours += 1;
      if (bat === 6) striker.sixes += 1;
      bowlerCharged = 1 + bat;
      if (bat % 2 === 1) swapStrike(inn);
      break;
    }
    case "BYE":
    case "LEG_BYE": {
      delivery.extraType = outcome.kind;
      delivery.extraRuns = outcome.runs;
      delivery.totalRuns = outcome.runs;
      bowlerCharged = 0; // byes are not charged to the bowler
      if (outcome.runs % 2 === 1) swapStrike(inn);
      break;
    }
    case "WICKET": {
      delivery.isWicket = true;
      delivery.wicketType = outcome.wicketType;
      delivery.bowlerCredited = outcome.bowlerCredited;
      delivery.runsOffBat = outcome.runsOffBat ?? 0;
      delivery.totalRuns = outcome.runsOffBat ?? 0;
      striker.runs += outcome.runsOffBat ?? 0;
      bowlerCharged = outcome.runsOffBat ?? 0;
      if (outcome.bowlerCredited) bowler.wickets += 1;

      // Run-outs can dismiss the non-striker; all other dismissals take the striker.
      const outId = outcome.wicketType === "RUN_OUT" && rng() < 0.5 ? inn.nonStrikerId : inn.strikerId;
      const outBatter = inn.batters[outId];
      outBatter.out = true;
      outBatter.dismissal = dismissalText(outcome.wicketType, null);
      delivery.batterOutId = outId;
      inn.wickets += 1;
      events.push("WICKET");

      // Close partnership, bring in the next batter (if any remain).
      if (inn.wickets < 10) {
        const order = next.battingOrder[inn.battingTeamId];
        const nextIdx = next.nextBatterIdx[inn.battingTeamId];
        const newBatterId = order[nextIdx];
        next.nextBatterIdx[inn.battingTeamId] = nextIdx + 1;
        if (outId === inn.strikerId) inn.strikerId = newBatterId;
        else inn.nonStrikerId = newBatterId;
        inn.partnership = {
          batter1Id: inn.strikerId,
          batter2Id: inn.nonStrikerId,
          runs: 0,
          balls: 0,
          wicketNumber: inn.wickets + 1,
        };
      }
      break;
    }
  }

  // Bookkeeping
  delivery.isLegal = legal;
  inn.runs += delivery.totalRuns;
  inn.partnership.runs += delivery.totalRuns;
  if (facedBall) striker.balls += 1;
  if (legal) {
    inn.legalBalls += 1;
    bowler.balls += 1;
    inn.partnership.balls += 1;
  }
  bowler.runs += bowlerCharged;
  inn.overBowlerRuns += bowlerCharged;
  next.seq += 1;

  // Chase completion (innings 2) ends the match immediately.
  if (next.currentInnings === 2 && next.target !== null && inn.runs >= next.target) {
    inn.completed = true;
    next.status = "COMPLETED";
    const wicketsLeft = 10 - inn.wickets;
    next.result = `${teamName(next, inn.battingTeamId)} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? "" : "s"}`;
    events.push("CHASE_COMPLETE", "MATCH_COMPLETE");
    return { state: next, delivery, events };
  }

  // Over completion
  const overDone = legal && inn.legalBalls % next.ballsPerOver === 0;
  if (overDone) {
    events.push("OVER_COMPLETE");
    if (inn.overBowlerRuns === 0) bowler.maidens += 1;
    inn.prevOverBowlerId = inn.bowlerId;
    inn.overBowlerRuns = 0;
    swapStrike(inn); // change of ends
    inn.bowlerId = pickNextBowler(next, inn, rng);
  }

  // Innings completion
  const allOut = inn.wickets >= 10;
  const oversDone = inn.legalBalls >= next.oversLimit * next.ballsPerOver;
  if (allOut || oversDone) {
    inn.completed = true;
    events.push("INNINGS_COMPLETE");
    if (next.currentInnings === 1) {
      next.status = "INNINGS_BREAK";
      startNextInnings(next, rng);
      // The break is brief in the simulator; status returns to LIVE on next ball.
    } else {
      next.status = "COMPLETED";
      if (inn.runs === next.target! - 1) {
        next.result = "Match tied";
      } else {
        const margin = next.target! - 1 - inn.runs;
        next.result = `${teamName(next, inn.bowlingTeamId)} won by ${margin} run${margin === 1 ? "" : "s"}`;
      }
      events.push("MATCH_COMPLETE");
    }
  }

  return { state: next, delivery, events };
}

function teamName(state: MatchEngineState, teamId: string): string {
  // Engine is ID-only; the service layer rewrites the result with real names.
  return teamId === state.innings[0].battingTeamId ? "Team 1" : "Team 2";
}
