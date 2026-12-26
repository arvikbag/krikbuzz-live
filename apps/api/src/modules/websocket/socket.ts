import { Server as HttpServer } from "http";
import { Server, Socket } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import jwt from "jsonwebtoken";
import { env } from "../../config/env";
import { logger } from "../../config/logger";
import { createRedisClient } from "../../config/redis";
import { buildSnapshot, getEvents } from "../matches/matches.service";
import { sendMessage } from "../chat/chat.service";
import { submitPrediction } from "../predictions/predictions.service";
import { prisma } from "../../config/db";

let io: Server | null = null;

export function getIO(): Server | null {
  return io;
}

export function broadcastToMatch(matchId: string, event: string, payload: unknown): void {
  io?.to(`match:${matchId}`).emit(event, payload);
}

export function connectionCount(): number {
  return io ? io.sockets.sockets.size : 0;
}

const REPLAY_LIMIT = 500;

async function handleJoin(socket: Socket, matchId: string, lastSeq: number | undefined, ack?: (r: unknown) => void) {
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match) {
    ack?.({ ok: false, error: "Match not found" });
    return;
  }
  await socket.join(`match:${matchId}`);
  const snapshot = await buildSnapshot(matchId);

  if (typeof lastSeq === "number" && lastSeq >= 0 && lastSeq < snapshot.seq) {
    const { events, truncated } = await getEvents(matchId, lastSeq, REPLAY_LIMIT);
    if (truncated) {
      // Too much history to replay: the authoritative snapshot below resets the client.
      logger.warn({ matchId, lastSeq }, "Replay truncated; client will resync from snapshot");
    } else if (events.length > 0) {
      // Replay missed events in order, then send the authoritative snapshot.
      socket.emit("match:replay", { matchId, events, fromSeq: lastSeq, toSeq: snapshot.seq });
    }
  }
  socket.emit("match:snapshot", snapshot);
  ack?.({ ok: true, seq: snapshot.seq });
}

export function initSocket(server: HttpServer): Server {
  io = new Server(server, {
    cors: { origin: env.CORS_ORIGIN, credentials: true },
    pingInterval: 25000,
    pingTimeout: 60000,
    transports: ["websocket", "polling"],
  });

  if (env.REDIS_URL) {
    const pub = createRedisClient();
    const sub = createRedisClient();
    if (pub && sub) {
      io.adapter(createAdapter(pub, sub));
      logger.info("Socket.IO Redis adapter enabled");
    }
  }

  io.use((socket, next) => {
    // Optional auth: guests may watch; authenticated users may chat/predict.
    const token = (socket.handshake.auth as { token?: string })?.token;
    if (token) {
      try {
        const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as { sub: string; username: string; role: string };
        socket.data.user = { id: payload.sub, username: payload.username, role: payload.role };
      } catch {
        // invalid token → treat as guest
      }
    }
    next();
  });

  io.on("connection", (socket) => {
    socket.emit("connection:status", { connected: true, serverTime: new Date().toISOString(), clients: io!.sockets.sockets.size });

    socket.on("match:join", (data: { matchId: string; lastSeq?: number }, ack?: (r: unknown) => void) => {
      handleJoin(socket, data.matchId, data.lastSeq, ack).catch((err) => {
        logger.error({ err }, "match:join failed");
        ack?.({ ok: false, error: "Join failed" });
      });
    });

    socket.on("match:sync", (data: { matchId: string; lastSeq?: number }, ack?: (r: unknown) => void) => {
      handleJoin(socket, data.matchId, data.lastSeq, ack).catch((err) => {
        logger.error({ err }, "match:sync failed");
        ack?.({ ok: false, error: "Sync failed" });
      });
    });

    socket.on("match:leave", (data: { matchId: string }) => {
      socket.leave(`match:${data.matchId}`);
    });

    socket.on("chat:send", async (data: { matchId: string; body: string }, ack?: (r: unknown) => void) => {
      try {
        if (!socket.data.user) {
          ack?.({ ok: false, error: "Authentication required to chat" });
          return;
        }
        const body = (data.body ?? "").trim().slice(0, env.CHAT_MAX_LENGTH);
        if (!body) {
          ack?.({ ok: false, error: "Message is empty" });
          return;
        }
        const { message, moderation } = await sendMessage(socket.data.user.id, data.matchId, body);
        if (moderation.status === "REJECTED") {
          socket.emit("chat:moderation", { messageId: message.id, status: "REJECTED", note: moderation.note });
          ack?.({ ok: false, error: "Message held by moderation", moderation });
          return;
        }
        if (moderation.status === "FLAGGED") {
          // Uncertain classification: held for admin review, never broadcast, never auto-banned.
          socket.emit("chat:moderation", { messageId: message.id, status: "FLAGGED", note: "held for review" });
          ack?.({ ok: true, held: true, message, moderation });
          return;
        }
        // Only approved messages reach the room.
        io!.to(`match:${data.matchId}`).emit("chat:message", message);
        ack?.({ ok: true, message, moderation });
      } catch (err) {
        logger.warn({ err }, "chat:send failed");
        ack?.({ ok: false, error: err instanceof Error ? err.message : "Chat failed" });
      }
    });

    socket.on("prediction:submit", async (data: { questionId: string; answer: string }, ack?: (r: unknown) => void) => {
      try {
        if (!socket.data.user) {
          ack?.({ ok: false, error: "Authentication required" });
          return;
        }
        const prediction = await submitPrediction(socket.data.user.id, data.questionId, data.answer);
        ack?.({ ok: true, prediction });
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : "Prediction failed" });
      }
    });

    socket.on("disconnect", () => {
      // Client keeps lastSeq in localStorage and replays on reconnect.
    });
  });

  return io;
}
