/**
 * API integration tests. Requires a running PostgreSQL + seeded DB:
 *   npm run pg:start (background) && npm run db:setup
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app";
import { prisma } from "../../src/config/db";

const app = createApp();
const suffix = Date.now().toString(36);
const email = `test-${suffix}@example.com`;
const password = "TestPass123!";

let accessToken = "";
let questionId = "";

beforeAll(async () => {
  await prisma.$connect();
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email } });
  await prisma.$disconnect();
});

describe("auth flow", () => {
  it("registers a new user", async () => {
    const res = await request(app)
      .post("/api/v1/auth/register")
      .send({ email, username: `tester_${suffix}`, password });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    accessToken = res.body.data.accessToken;
    expect(accessToken).toBeTruthy();
  });

  it("rejects duplicate registration", async () => {
    const res = await request(app)
      .post("/api/v1/auth/register")
      .send({ email, username: `tester_${suffix}`, password });
    expect(res.status).toBe(409);
  });

  it("rejects invalid input", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({ email: "not-an-email", username: "x", password: "short" });
    expect(res.status).toBe(400);
  });

  it("logs in", async () => {
    const res = await request(app).post("/api/v1/auth/login").send({ email, password });
    expect(res.status).toBe(200);
    accessToken = res.body.data.accessToken;
  });

  it("rejects wrong password", async () => {
    const res = await request(app).post("/api/v1/auth/login").send({ email, password: "WrongPass123!" });
    expect(res.status).toBe(401);
  });

  it("GET /me requires authentication", async () => {
    const res = await request(app).get("/api/v1/auth/me");
    expect(res.status).toBe(401);
  });

  it("GET /me returns the profile with a token", async () => {
    const res = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe(email);
    expect(res.body.data.role).toBe("USER");
  });

  it("refresh rotates the token", async () => {
    const login = await request(app).post("/api/v1/auth/login").send({ email, password });
    const cookie = login.headers["set-cookie"]?.[0] ?? "";
    const res = await request(app).post("/api/v1/auth/refresh").set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeTruthy();
  });
});

describe("matches + predictions", () => {
  it("lists matches including the demo match", async () => {
    const res = await request(app).get("/api/v1/matches");
    expect(res.status).toBe(200);
    const ids = res.body.data.map((m: { id: string }) => m.id);
    expect(ids).toContain("demo");
  });

  it("returns a snapshot for the demo match", async () => {
    const res = await request(app).get("/api/v1/matches/demo/snapshot");
    expect(res.status).toBe(200);
    expect(res.body.data.matchId).toBe("demo");
    expect(res.body.data.score).toBeTruthy();
  });

  it("lists prediction questions", async () => {
    const res = await request(app).get("/api/v1/matches/demo/predictions");
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    questionId = res.body.data[0].id;
  });

  it("requires auth to submit a prediction", async () => {
    const res = await request(app).post("/api/v1/matches/demo/predictions").send({ questionId, answer: "IND" });
    expect(res.status).toBe(401);
  });

  it("submits a prediction and prevents duplicates", async () => {
    const questions = await request(app).get("/api/v1/matches/demo/predictions");
    const q = questions.body.data.find((x: { type: string }) => x.type === "WINNER");
    const first = await request(app)
      .post("/api/v1/matches/demo/predictions")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ questionId: q.id, answer: "IND" });
    expect(first.status).toBe(201);
    const second = await request(app)
      .post("/api/v1/matches/demo/predictions")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ questionId: q.id, answer: "AUS" });
    expect(second.status).toBe(409);
  });

  it("rejects answers outside the configured options", async () => {
    const questions = await request(app).get("/api/v1/matches/demo/predictions");
    const q = questions.body.data.find((x: { type: string }) => x.type === "TOTAL_RANGE");
    const res = await request(app)
      .post("/api/v1/matches/demo/predictions")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ questionId: q.id, answer: "9999" });
    expect(res.status).toBe(400);
  });
});

describe("chat + AI", () => {
  it("accepts a clean chat message", async () => {
    const res = await request(app)
      .post("/api/v1/matches/demo/chat")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ body: "Great match so far!" });
    expect(res.status).toBe(201);
    expect(res.body.data.moderation.status).toBe("APPROVED");
  });

  it("rejects high-confidence spam with 422 and never publishes it", async () => {
    const res = await request(app)
      .post("/api/v1/matches/demo/chat")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ body: "Win free money click here now" });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("MODERATION_REJECTED");
    const history = await request(app).get("/api/v1/matches/demo/chat");
    const bodies = history.body.data.items.map((m: { body: string }) => m.body);
    expect(bodies).not.toContain("Win free money click here now");
  });

  it("answers Ask the Match with verified facts", async () => {
    const res = await request(app)
      .post("/api/v1/matches/demo/ask")
      .send({ question: "What is the current score?" });
    expect(res.status).toBe(200);
    expect(res.body.data.answer).toMatch(/\d/);
  });

  it("returns an AI prediction", async () => {
    const res = await request(app).get("/api/v1/matches/demo/ai-predictions");
    expect(res.status).toBe(200);
    expect(res.body.data.teamA.prob + res.body.data.teamB.prob).toBeCloseTo(1, 5);
  });
});

describe("leaderboard + admin guards", () => {
  it("returns the global leaderboard", async () => {
    const res = await request(app).get("/api/v1/leaderboard");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it("forbids non-admins from admin routes", async () => {
    const res = await request(app).get("/api/v1/admin/health").set("Authorization", `Bearer ${accessToken}`);
    expect(res.status).toBe(403);
  });
});
