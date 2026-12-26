/**
 * Regression test: the simulator must resume mid-innings from persisted state after a restart.
 * Previously, the rebuilt state lacked players who had not yet batted or bowled, so the first
 * tick after a restart in innings 2 threw "Cannot read properties of undefined (reading 'runs')".
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "../../src/config/db";
import { tick, resetMatch, stopSimulatorFor, evictMatchStateForTests } from "../../src/modules/simulator/simulator";

const MATCH_ID = `resume-test-${Date.now().toString(36)}`;

beforeAll(async () => {
  const demo = await prisma.match.findUniqueOrThrow({ where: { id: "demo" } });
  await prisma.match.create({
    data: { id: MATCH_ID, teamAId: demo.teamAId, teamBId: demo.teamBId, oversLimit: 3, status: "LIVE" },
  });
  await resetMatch(MATCH_ID);
  stopSimulatorFor(MATCH_ID);
  await prisma.match.update({ where: { id: MATCH_ID }, data: { simulatorOn: false } });
});

afterAll(async () => {
  stopSimulatorFor(MATCH_ID);
  await prisma.match.delete({ where: { id: MATCH_ID } }).catch(() => undefined);
});

describe("simulator resume from persisted state", () => {
  it("continues mid-innings-2 after the in-memory state is lost, with no tick errors", async () => {
    // Play into innings 2 until the chasing side has a few deliveries recorded.
    for (let i = 0; i < 200; i++) {
      const m = await prisma.match.findUniqueOrThrow({ where: { id: MATCH_ID } });
      if (m.currentInnings === 2 && (await prisma.delivery.count({ where: { matchId: MATCH_ID, innings: { inningsNumber: 2 } } })) >= 3) break;
      await tick(MATCH_ID);
    }
    const before = await prisma.delivery.count({ where: { matchId: MATCH_ID } });
    expect((await prisma.match.findUniqueOrThrow({ where: { id: MATCH_ID } })).currentInnings).toBe(2);

    // Simulate a restart: drop the cached engine state, then keep ticking. Any error here fails the test.
    evictMatchStateForTests(MATCH_ID);
    for (let i = 0; i < 200; i++) {
      const m = await prisma.match.findUniqueOrThrow({ where: { id: MATCH_ID } });
      if (m.status === "COMPLETED") break;
      await tick(MATCH_ID);
    }
    const match = await prisma.match.findUniqueOrThrow({ where: { id: MATCH_ID } });
    expect(match.status).toBe("COMPLETED");

    const deliveries = await prisma.delivery.findMany({ where: { matchId: MATCH_ID }, orderBy: { seq: "asc" } });
    expect(deliveries.length).toBeGreaterThan(before);
    deliveries.forEach((d, i) => expect(d.seq).toBe(i + 1)); // contiguous and unique across the restart
  });
});
