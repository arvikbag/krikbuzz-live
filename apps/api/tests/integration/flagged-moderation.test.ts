/**
 * FLAGGED chat path. The local classifier never returns medium confidence, so the AI provider is
 * replaced with a stub that does. The test checks that:
 *  - a FLAGGED message is stored, returned as held, and NOT broadcast;
 *  - it is absent from public history;
 *  - an admin approval broadcasts chat:message exactly once;
 *  - a REJECTED message cannot be approved afterwards (409, no broadcast).
 * Requires PostgreSQL and the seeded database.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import request from "supertest";

const broadcast = vi.hoisted(() => vi.fn());

vi.mock("../../src/modules/websocket/socket", async (orig) => {
  const actual = await orig<typeof import("../../src/modules/websocket/socket")>();
  return { ...actual, broadcastToMatch: broadcast };
});

vi.mock("../../src/modules/ai/providers", async (orig) => {
  const actual = await orig<typeof import("../../src/modules/ai/providers")>();
  const stub = {
    name: "stub-moderator",
    generateCommentary: async () => null,
    answerQuestion: async () => null,
    explainPrediction: async () => null,
    moderate: async (text: string) => {
      if (text.includes("stubflag")) return { category: "HARASSMENT", confidence: 0.6 };
      if (text.includes("stubreject")) return { category: "THREAT", confidence: 0.95 };
      return { category: "CLEAN", confidence: 0.99 };
    },
  };
  return { ...actual, getProvider: () => stub };
});

import { createApp } from "../../src/app";
import { prisma } from "../../src/config/db";

const app = createApp();
const suffix = `${Date.now().toString(36)}`;
const email = `flag-${suffix}@example.com`;
const password = "FlagTest123!";
const MATCH = "demo";
let token = "";
let adminToken = "";
let heldId = "";
let rejectedId = "";

beforeAll(async () => {
  await prisma.$connect();
  const reg = await request(app).post("/api/v1/auth/register").send({ email, username: `flag_${suffix}`, password });
  expect(reg.status).toBe(201);
  token = reg.body.data.accessToken;
  const adm = await request(app).post("/api/v1/auth/login").send({ email: "admin@krikbuzz.live", password: "Admin123!" });
  adminToken = adm.body.data.accessToken;
});

afterAll(async () => {
  await prisma.chatMessage.deleteMany({ where: { id: { in: [heldId, rejectedId].filter(Boolean) } } });
  await prisma.user.deleteMany({ where: { email } });
  await prisma.$disconnect();
});

describe("FLAGGED chat moderation", () => {
  it("holds a FLAGGED message: 201 with held=true, no broadcast", async () => {
    broadcast.mockClear();
    const res = await request(app)
      .post(`/api/v1/matches/${MATCH}/chat`)
      .set("authorization", `Bearer ${token}`)
      .send({ body: `stubflag held message ${suffix}` });
    expect(res.status).toBe(201);
    expect(res.body.data.held).toBe(true);
    expect(res.body.data.moderation.status).toBe("FLAGGED");
    heldId = res.body.data.message.id;
    expect(broadcast.mock.calls.filter((c) => c[1] === "chat:message")).toHaveLength(0);
  });

  it("keeps the held message out of public history", async () => {
    const res = await request(app).get(`/api/v1/matches/${MATCH}/chat`);
    const ids = (res.body.data.items as { id: string }[]).map((m) => m.id);
    expect(ids).not.toContain(heldId);
  });

  it("lists the held message in the admin queue", async () => {
    const res = await request(app).get("/api/v1/admin/chat/flagged").set("authorization", `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    const ids = (res.body.data as { id: string }[]).map((m) => m.id);
    expect(ids).toContain(heldId);
  });

  it("admin approval broadcasts chat:message exactly once and publishes the message", async () => {
    broadcast.mockClear();
    const res = await request(app)
      .post(`/api/v1/admin/chat/${heldId}/moderate`)
      .set("authorization", `Bearer ${adminToken}`)
      .send({ status: "APPROVED" });
    expect(res.status).toBe(200);
    const msgCalls = broadcast.mock.calls.filter((c) => c[1] === "chat:message");
    expect(msgCalls).toHaveLength(1);
    expect(msgCalls[0][0]).toBe(MATCH);
    expect(msgCalls[0][2]).toMatchObject({ id: heldId, status: "APPROVED" });

    const history = await request(app).get(`/api/v1/matches/${MATCH}/chat`);
    expect((history.body.data.items as { id: string }[]).map((m) => m.id)).toContain(heldId);
  });

  it("a second approval of the same message is refused and does not broadcast again", async () => {
    broadcast.mockClear();
    const res = await request(app)
      .post(`/api/v1/admin/chat/${heldId}/moderate`)
      .set("authorization", `Bearer ${adminToken}`)
      .send({ status: "APPROVED" });
    expect(res.status).toBe(409);
    expect(broadcast.mock.calls.filter((c) => c[1] === "chat:message")).toHaveLength(0);
  });

  it("a REJECTED message is never published and cannot be approved", async () => {
    broadcast.mockClear();
    const send = await request(app)
      .post(`/api/v1/matches/${MATCH}/chat`)
      .set("authorization", `Bearer ${token}`)
      .send({ body: `stubreject threat ${suffix}` });
    expect(send.status).toBe(422);
    expect(broadcast.mock.calls.filter((c) => c[1] === "chat:message")).toHaveLength(0);

    const row = await prisma.chatMessage.findFirst({ where: { matchId: MATCH, body: { contains: `stubreject threat ${suffix}` } } });
    expect(row?.status).toBe("REJECTED");
    rejectedId = row?.id ?? "";

    const approve = await request(app)
      .post(`/api/v1/admin/chat/${rejectedId}/moderate`)
      .set("authorization", `Bearer ${adminToken}`)
      .send({ status: "APPROVED" });
    expect(approve.status).toBe(409);
    expect(broadcast.mock.calls.filter((c) => c[1] === "chat:message")).toHaveLength(0);
  });
});
