/**
 * Regression test: resetting a match must reverse the leaderboard and user totals that its
 * predictions contributed, so totals match the records after reset.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "../../src/config/db";
import { tick, resetMatch, stopSimulatorFor } from "../../src/modules/simulator/simulator";

const MATCH_ID = `reset-test-${Date.now().toString(36)}`;
const USERS = [`rst-a-${Date.now().toString(36)}`, `rst-b-${Date.now().toString(36)}`];

async function totals() {
  const rows = await prisma.leaderboardEntry.findMany({ where: { userId: { in: userIds } }, orderBy: { userId: "asc" } });
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, orderBy: { id: "asc" } });
  return rows.map((r, i) => ({ lb: r.points, correct: r.correctCount, preds: r.totalPredictions, user: users[i].points }));
}

let userIds: string[] = [];

beforeAll(async () => {
  const demo = await prisma.match.findUniqueOrThrow({ where: { id: "demo" } });
  await prisma.match.create({
    data: { id: MATCH_ID, teamAId: demo.teamAId, teamBId: demo.teamBId, oversLimit: 2, status: "LIVE" },
  });
  await resetMatch(MATCH_ID);
  stopSimulatorFor(MATCH_ID);
  await prisma.match.update({ where: { id: MATCH_ID }, data: { simulatorOn: false } });
  for (const username of USERS) {
    const u = await prisma.user.create({ data: { email: `${username}@example.com`, username, passwordHash: "x" } });
    await prisma.leaderboardEntry.create({ data: { userId: u.id } });
    userIds.push(u.id);
  }
});

afterAll(async () => {
  stopSimulatorFor(MATCH_ID);
  await prisma.match.delete({ where: { id: MATCH_ID } }).catch(() => undefined);
  await prisma.user.deleteMany({ where: { id: { in: userIds } } }).catch(() => undefined);
});

describe("match reset keeps totals consistent", () => {
  it("reverses leaderboard and user points from the match's predictions", async () => {
    const q = await prisma.predictionQuestion.findFirstOrThrow({ where: { matchId: MATCH_ID, type: "WINNER" } });
    // Two users pick opposite answers, so exactly one is correct once the match completes.
    await prisma.userPrediction.create({ data: { userId: userIds[0], questionId: q.id, matchId: MATCH_ID, answer: q.options[0] } });
    await prisma.userPrediction.create({ data: { userId: userIds[1], questionId: q.id, matchId: MATCH_ID, answer: q.options[1] } });
    await prisma.leaderboardEntry.updateMany({ where: { userId: { in: userIds } }, data: { totalPredictions: 1 } });
    const before = await totals();

    for (let i = 0; i < 400; i++) {
      const m = await prisma.match.findUniqueOrThrow({ where: { id: MATCH_ID } });
      if (m.status === "COMPLETED") break;
      await tick(MATCH_ID);
    }
    const scored = await totals();
    // Points were awarded to exactly the correct predictor.
    expect(scored.reduce((a, t) => a + t.lb, 0)).toBe(q.points);
    expect(before.every((t) => t.lb === 0)).toBe(true);

    await resetMatch(MATCH_ID);
    const after = await totals();
    expect(after.every((t) => t.lb === 0 && t.correct === 0 && t.preds === 0 && t.user === 0)).toBe(true);
    expect(await prisma.userPrediction.count({ where: { matchId: MATCH_ID } })).toBe(0);
  });
});
