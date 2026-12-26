/**
 * WebSocket integration tests against the running API server.
 *
 * The simulator is owned by the API process (one ticker per match), so these
 * tests connect to a live API on API_URL (default http://127.0.0.1:4000).
 * Start it first: `npm run dev` in apps/api (or `npx tsx src/server.ts`).
 */
import { describe, it, expect, afterAll } from "vitest";
import { io as clientIo, Socket } from "socket.io-client";

const API_URL = process.env.API_URL ?? "http://127.0.0.1:4000";
const open: Socket[] = [];

afterAll(() => {
  open.forEach((s) => s.disconnect());
});

function connect(): Socket {
  const s = clientIo(API_URL, { transports: ["websocket"], forceNew: true, reconnection: false });
  open.push(s);
  return s;
}

function once<T>(socket: Socket, event: string, trigger: () => void, ms = 15000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} timeout`)), ms);
    socket.once(event, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
    trigger();
  });
}

describe("websocket match rooms", () => {
  it("joins a match and receives an authoritative snapshot", async () => {
    const socket = connect();
    await new Promise<void>((r) => socket.once("connect", () => r()));
    const snapshot = await once<Record<string, unknown>>(socket, "match:snapshot", () =>
      socket.emit("match:join", { matchId: "demo", lastSeq: 0 })
    );
    expect(snapshot.matchId).toBe("demo");
    expect(snapshot.score).toBeTruthy();
    socket.disconnect();
  });

  it("streams ball events with strictly increasing sequence numbers", async () => {
    const socket = connect();
    await new Promise<void>((r) => socket.once("connect", () => r()));
    const seqs: number[] = [];
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("ball timeout")), 20000);
      socket.on("ball:new", (payload: { seq: number }) => {
        seqs.push(payload.seq);
        if (seqs.length >= 3) {
          clearTimeout(timer);
          resolve();
        }
      });
      socket.emit("match:join", { matchId: "demo", lastSeq: 0 });
    });
    for (let i = 1; i < seqs.length; i++) expect(seqs[i]).toBeGreaterThan(seqs[i - 1]);
    socket.disconnect();
  });

  it("replays missed events after reconnect using lastSeq", async () => {
    const s1 = connect();
    await new Promise<void>((r) => s1.once("connect", () => r()));
    const snap = await once<{ seq: number }>(s1, "match:snapshot", () =>
      s1.emit("match:join", { matchId: "demo", lastSeq: 0 })
    );
    const firstSeq = snap.seq;
    s1.disconnect();

    await new Promise((r) => setTimeout(r, 3500));
    const s2 = connect();
    await new Promise<void>((r) => s2.once("connect", () => r()));
    const replay = await once<{ events: { seq: number }[]; toSeq: number }>(s2, "match:replay", () =>
      s2.emit("match:join", { matchId: "demo", lastSeq: firstSeq })
    );
    expect(replay.events.length).toBeGreaterThan(0);
    // Replayed events are contiguous, ordered, and start right after lastSeq.
    expect(replay.events[0].seq).toBe(firstSeq + 1);
    replay.events.forEach((e, i) => expect(e.seq).toBe(firstSeq + 1 + i));
    expect(replay.toSeq).toBeGreaterThan(firstSeq);
    s2.disconnect();
  });

  it("rejects chat from unauthenticated sockets", async () => {
    const socket = connect();
    await new Promise<void>((r) => socket.once("connect", () => r()));
    const ack = await new Promise<{ ok: boolean; error?: string }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("ack timeout")), 5000);
      socket.emit("chat:send", { matchId: "demo", body: "hello" }, (r: { ok: boolean; error?: string }) => {
        clearTimeout(timer);
        resolve(r);
      });
    });
    expect(ack.ok).toBe(false);
    socket.disconnect();
  });
});
