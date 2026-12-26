import { describe, it, expect } from "vitest";
import { mulberry32 } from "../../src/modules/cricket/rng";
import { createMatchState, applyDelivery, generateOutcome, oversString, runRate } from "../../src/modules/cricket/engine";
import type { MatchEngineState, Outcome } from "../../src/modules/cricket/types";

const A = Array.from({ length: 11 }, (_, i) => `a${i + 1}`);
const B = Array.from({ length: 11 }, (_, i) => `b${i + 1}`);

function freshState(oversLimit = 20): MatchEngineState {
  return createMatchState({
    matchId: "test",
    oversLimit,
    teamAId: "teamA",
    teamBId: "teamB",
    battingFirstTeamId: "teamA",
    battingOrder: { teamA: A, teamB: B },
    bowlingOrder: { teamA: A, teamB: B },
    openingBowlerId: B[0],
  });
}

const runs = (n: number): Outcome => ({ kind: "RUNS", runs: n });

describe("cricket engine — scoring rules", () => {
  it("wide does not count as a legal delivery and charges the bowler", () => {
    const s = freshState();
    const { state, delivery } = applyDelivery(s, { kind: "WIDE" }, mulberry32(1));
    expect(delivery.isLegal).toBe(false);
    expect(delivery.totalRuns).toBe(1);
    expect(state.innings[0].legalBalls).toBe(0);
    expect(state.innings[0].runs).toBe(1);
    expect(state.innings[0].bowlers[B[0]].runs).toBe(1);
    expect(state.innings[0].batters[A[0]].balls).toBe(0); // not faced
  });

  it("no-ball does not count as legal and is not a ball faced", () => {
    const s = freshState();
    const { state, delivery } = applyDelivery(s, { kind: "NO_BALL", runsOffBat: 2 }, mulberry32(1));
    expect(delivery.isLegal).toBe(false);
    expect(delivery.totalRuns).toBe(3);
    expect(state.innings[0].legalBalls).toBe(0);
    expect(state.innings[0].batters[A[0]].balls).toBe(0);
    expect(state.innings[0].batters[A[0]].runs).toBe(2);
    expect(state.innings[0].bowlers[B[0]].runs).toBe(3);
  });

  it("bye is legal, counts as a ball faced, and is not charged to the bowler", () => {
    const s = freshState();
    const { state, delivery } = applyDelivery(s, { kind: "BYE", runs: 2 }, mulberry32(1));
    expect(delivery.isLegal).toBe(true);
    expect(state.innings[0].legalBalls).toBe(1);
    expect(state.innings[0].batters[A[0]].balls).toBe(1);
    expect(state.innings[0].bowlers[B[0]].runs).toBe(0);
    expect(state.innings[0].runs).toBe(2);
  });

  it("strike rotates on odd runs", () => {
    let s = freshState();
    const r1 = applyDelivery(s, runs(1), mulberry32(1));
    expect(r1.state.innings[0].strikerId).toBe(A[1]);
    const r2 = applyDelivery(r1.state, runs(2), mulberry32(1));
    expect(r2.state.innings[0].strikerId).toBe(A[1]); // even runs — no swap
  });

  it("wicket credits the bowler for bowled, but not for run out", () => {
    const s = freshState();
    const bowled = applyDelivery(s, { kind: "WICKET", wicketType: "BOWLED", bowlerCredited: true }, mulberry32(1));
    expect(bowled.state.innings[0].bowlers[B[0]].wickets).toBe(1);
    expect(bowled.state.innings[0].wickets).toBe(1);
    expect(bowled.state.innings[0].strikerId).toBe(A[2]); // next batter in
    expect(bowled.events).toContain("WICKET");

    const runOut = applyDelivery(s, { kind: "WICKET", wicketType: "RUN_OUT", bowlerCredited: false }, mulberry32(1));
    expect(runOut.state.innings[0].bowlers[B[0]].wickets).toBe(0);
    expect(runOut.state.innings[0].wickets).toBe(1);
  });

  it("over completes after 6 legal balls, strike swaps, bowler changes, maiden recorded", () => {
    let s = freshState();
    const rng = mulberry32(7);
    for (let i = 0; i < 6; i++) {
      const r = applyDelivery(s, runs(0), rng);
      s = r.state;
      if (i < 5) expect(r.events).not.toContain("OVER_COMPLETE");
    }
    expect(s.innings[0].legalBalls).toBe(6);
    expect(oversString(s.innings[0].legalBalls)).toBe("1.0");
    expect(s.innings[0].bowlers[B[0]].maidens).toBe(1);
    expect(s.innings[0].bowlerId).not.toBe(B[0]); // bowler changed
    expect(s.innings[0].strikerId).toBe(A[1]); // end-of-over change: non-striker takes strike
  });

  it("sequence numbers are monotonically increasing", () => {
    let s = freshState();
    const rng = mulberry32(3);
    const seqs: number[] = [];
    for (let i = 0; i < 20; i++) {
      const r = applyDelivery(s, generateOutcome(rng), rng);
      seqs.push(r.delivery.seq);
      s = r.state;
    }
    expect(seqs).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it("innings transitions after 10 wickets and sets the target", () => {
    let s = freshState(1); // 1-over match for a fast test
    const rng = mulberry32(11);
    // Force 10 wickets quickly
    for (let i = 0; i < 10; i++) {
      const r = applyDelivery(s, { kind: "WICKET", wicketType: "BOWLED", bowlerCredited: true }, rng);
      s = r.state;
    }
    expect(s.currentInnings).toBe(2);
    expect(s.target).toBe(s.innings[0].runs + 1);
    expect(s.innings[1].battingTeamId).toBe("teamB");
  });

  it("chase completion ends the match with a result", () => {
    let s = freshState(1);
    const rng = mulberry32(5);
    // Innings 1: score 6 runs in the over
    let r = applyDelivery(s, runs(6), rng);
    s = r.state;
    for (let i = 0; i < 5; i++) {
      r = applyDelivery(s, runs(0), rng);
      s = r.state;
    }
    expect(s.currentInnings).toBe(2);
    expect(s.target).toBe(7);
    // Innings 2: reach the target
    r = applyDelivery(s, runs(6), rng);
    s = r.state;
    r = applyDelivery(s, runs(1), rng);
    s = r.state;
    expect(s.status).toBe("COMPLETED");
    expect(r.events).toContain("MATCH_COMPLETE");
    expect(s.result).toContain("won by");
  });

  it("seeded RNG produces reproducible outcome sequences", () => {
    const run = () => {
      const rng = mulberry32(42);
      return Array.from({ length: 50 }, () => JSON.stringify(generateOutcome(rng)));
    };
    expect(run()).toEqual(run());
  });

  it("run rate helper", () => {
    expect(runRate(60, 36)).toBeCloseTo(10);
    expect(runRate(0, 0)).toBe(0);
  });
});
