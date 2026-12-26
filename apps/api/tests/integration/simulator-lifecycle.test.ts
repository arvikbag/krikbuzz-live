/**
 * Drives the real simulator persistence path (tick → transaction → innings
 * transition → match completion) on a short 2-over match, without wall-clock
 * waiting. Verifies: contiguous unique sequence numbers, innings-2 creation,
 * target set, persisted result, and idempotent prediction scoring.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "../../src/config/db";
import { tick, resetMatch, stopSimulatorFor } from "../../src/modules/simulator/simulator";

const MATCH_ID = `sim-test-${Date.now().toString(36)}`;

beforeAll(async () => {
  const demo = await prisma.match.findUniqueOrThrow({ where: { id: "demo" } });
  await prisma.match.create({
    data: {
      id: MATCH_ID,
      teamAId: demo.teamAId,
      teamBId: demo.teamBId,
      oversLimit: 2,
      status: "LIVE",
    },
  });
  await resetMatch(MATCH_ID);
  stopSimulatorFor(MATCH_ID); // drive ticks manually
  await prisma.match.update({ where: { id: MATCH_ID }, data: { simulatorOn: false } });
});

afterAll(async () => {
  stopSimulatorFor(MATCH_ID);
  await prisma.match.delete({ where: { id: MATCH_ID } }).catch(() => undefined);
});

describe("simulator lifecycle (persistence path)", () => {
  it("plays a full 2-over match to completion with contiguous sequences", async () => {
    for (let i = 0; i < 400; i++) {
      const m = await prisma.match.findUniqueOrThrow({ where: { id: MATCH_ID } });
      if (m.status === "COMPLETED") break;
      await tick(MATCH_ID);
    }
    const match = await prisma.match.findUniqueOrThrow({ where: { id: MATCH_ID } });
    expect(match.status).toBe("COMPLETED");
    expect(match.result).toBeTruthy();
    expect(match.currentInnings).toBe(2);
    expect(match.target).toBeGreaterThan(0);

    const innings = await prisma.innings.findMany({ where: { matchId: MATCH_ID }, orderBy: { inningsNumber: "asc" } });
    expect(innings.length).toBe(2);
    expect(innings[0].completed).toBe(true);
    expect(innings[0].legalBalls).toBe(12);
    expect(innings[1].completed).toBe(true);

    const deliveries = await prisma.delivery.findMany({ where: { matchId: MATCH_ID }, orderBy: { seq: "asc" } });
    const seqs = deliveries.map((d) => d.seq);
    expect(new Set(seqs).size).toBe(seqs.length); // unique
    seqs.forEach((s, i) => expect(s).toBe(i + 1)); // contiguous from 1

    // Innings-1 deliveries are attributed to innings 1 (the bug fixed here).
    const inn1Legal = deliveries.filter((d) => d.inningsId === innings[0].id && d.isLegal).length;
    expect(inn1Legal).toBe(12);

    // Per-innings totals match the stored deliveries exactly (score accuracy).
    for (const inn of innings) {
      const rows = deliveries.filter((d) => d.inningsId === inn.id);
      expect(rows.reduce((a, d) => a + d.totalRuns, 0)).toBe(inn.runs);
      expect(rows.filter((d) => d.isWicket).length).toBe(inn.wickets);
      expect(rows.filter((d) => d.isLegal).length).toBe(inn.legalBalls);
    }
  });

  it("scores predictions exactly once (idempotent)", async () => {
    const { scoreMatch } = await import("../../src/modules/predictions/predictions.service");
    const first = await scoreMatch(MATCH_ID);
    const second = await scoreMatch(MATCH_ID);
    expect(second.scored).toBe(0);
    expect(second.pointsAwarded).toBe(0);
    expect(first.scored).toBeGreaterThanOrEqual(0);
  });
});
