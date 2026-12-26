import { describe, it, expect } from "vitest";
import { computeWinPrediction } from "../../src/modules/ai/model";
import { moderateLocally } from "../../src/modules/ai/providers";

const teamA = { id: "a", name: "India", shortName: "IND" };
const teamB = { id: "b", name: "Australia", shortName: "AUS" };

describe("win-probability model", () => {
  it("probabilities sum to 1", () => {
    const p = computeWinPrediction({
      runs: 100, wickets: 3, legalBalls: 60, oversLimit: 20, target: 181,
      recentRuns: 30, recentBalls: 18, teamA, teamB, battingTeamId: "b", innings: 2,
    });
    expect(p.teamA.prob + p.teamB.prob).toBeCloseTo(1, 5);
    expect(p.modelVersion).toBe("rule-v1");
    expect(p.factors.length).toBeGreaterThan(0);
  });

  it("chasing team needing a low required rate is favoured", () => {
    const p = computeWinPrediction({
      runs: 170, wickets: 2, legalBalls: 108, oversLimit: 20, target: 181,
      recentRuns: 36, recentBalls: 18, teamA, teamB, battingTeamId: "b", innings: 2,
    });
    expect(p.teamB.prob).toBeGreaterThan(0.6);
  });

  it("chasing team needing a high required rate is not favoured", () => {
    const p = computeWinPrediction({
      runs: 90, wickets: 6, legalBalls: 108, oversLimit: 20, target: 181,
      recentRuns: 12, recentBalls: 18, teamA, teamB, battingTeamId: "b", innings: 2,
    });
    expect(p.teamB.prob).toBeLessThan(0.4);
  });

  it("first innings produces a projected score", () => {
    const p = computeWinPrediction({
      runs: 80, wickets: 2, legalBalls: 48, oversLimit: 20, target: null,
      recentRuns: 24, recentBalls: 18, teamA, teamB, battingTeamId: "a", innings: 1,
    });
    expect(p.projectedScore).toBeGreaterThan(80);
    expect(p.projectedScore).toBeLessThan(260);
  });
});

describe("local moderation classifier", () => {
  it("passes clean messages", () => {
    expect(moderateLocally("What a shot from Kohli!").category).toBe("CLEAN");
    expect(moderateLocally("India need 12 off the last over").category).toBe("CLEAN");
  });

  it("flags spam", () => {
    expect(moderateLocally("Win free money click here").category).toBe("SPAM");
  });

  it("flags threats", () => {
    expect(moderateLocally("I will kill you").category).toBe("THREAT");
  });

  it("flags harassment", () => {
    expect(moderateLocally("you are useless, shut up").category).toBe("HARASSMENT");
  });
});
