"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { BallEventPayload, MatchSnapshot } from "@krikbuzz/shared";
import { getSocket } from "@/lib/socket";
import { useAppStore } from "@/lib/store";

/**
 * Real-time match state for one match room.
 *
 * Guarantees implemented here (server provides the sequence + replay):
 *  - Ordering: balls are applied strictly by seq. Anything <= lastSeq is a duplicate and ignored.
 *  - Gap detection: seq > lastSeq + 1 triggers match:sync with lastSeq, so missed balls are replayed.
 *  - Reconnection: on every (re)connect we re-join with the persisted lastSeq; the server replays
 *    missed balls, then sends an authoritative snapshot.
 *  - Persistence: lastSeq is stored per match in localStorage so a page refresh also resumes replay.
 *  - Staleness: if no event arrives for a while during a live match, the UI is flagged as stale.
 */

const STALE_AFTER_MS = 12_000;
const storageKey = (matchId: string) => `kbl:lastSeq:${matchId}`;

export interface MatchStreamState {
  snapshot: MatchSnapshot | null;
  balls: BallEventPayload[];
  lastSeq: number;
  stale: boolean;
  lastEventAt: number | null;
  replayedCount: number;
  duplicatesIgnored: number;
  connection: ReturnType<typeof useAppStore.getState>["connection"];
  sendAck: <T = unknown>(event: string, payload: unknown) => Promise<T>;
}

export function useMatchStream(matchId: string): MatchStreamState {
  const queryClient = useQueryClient();
  const setConnection = useAppStore((s) => s.setConnection);
  const connection = useAppStore((s) => s.connection);

  const [snapshot, setSnapshot] = useState<MatchSnapshot | null>(null);
  const [balls, setBalls] = useState<BallEventPayload[]>([]);
  const [lastEventAt, setLastEventAt] = useState<number | null>(null);
  const [stale, setStale] = useState(false);
  const [replayedCount, setReplayedCount] = useState(0);
  const [duplicatesIgnored, setDuplicatesIgnored] = useState(0);

  // Ledger: the ground truth for ordering/dedup. Refs avoid stale closures in socket handlers.
  const ledger = useRef<Map<number, BallEventPayload>>(new Map());
  const lastSeqRef = useRef<number>(0);
  const snapSeqRef = useRef<number>(0);

  const commit = useCallback(() => {
    const ordered = Array.from(ledger.current.values()).sort((a, b) => a.seq - b.seq);
    setBalls(ordered.slice(-300));
  }, []);

  const persistSeq = useCallback(
    (seq: number) => {
      try {
        window.localStorage.setItem(storageKey(matchId), String(seq));
      } catch {
        /* storage may be unavailable (private mode); replay then restarts from snapshot */
      }
    },
    [matchId]
  );

  const applyBall = useCallback(
    (ball: BallEventPayload): "applied" | "duplicate" | "gap" => {
      if (ball.seq <= lastSeqRef.current) return "duplicate";
      if (ball.seq > lastSeqRef.current + 1 && lastSeqRef.current > 0) return "gap";
      ledger.current.set(ball.seq, ball);
      lastSeqRef.current = ball.seq;
      persistSeq(ball.seq);
      return "applied";
    },
    [persistSeq]
  );

  useEffect(() => {
    const socket = getSocket();

    // Restore the last acknowledged sequence number so reconnect/refresh replays exactly the gap.
    let stored = 0;
    try {
      stored = Number(window.localStorage.getItem(storageKey(matchId))) || 0;
    } catch {
      stored = 0;
    }
    lastSeqRef.current = stored;
    ledger.current = new Map();
    setBalls([]);
    setSnapshot(null);

    const join = () => {
      socket.emit("match:join", { matchId, lastSeq: lastSeqRef.current }, () => undefined);
    };

    const onConnect = () => {
      setConnection("live");
      join();
    };
    const onDisconnect = () => setConnection(navigator.onLine ? "reconnecting" : "offline");
    const onConnectError = () => setConnection(navigator.onLine ? "reconnecting" : "offline");

    const onReplay = (data: { matchId: string; events: BallEventPayload[] }) => {
      if (data.matchId !== matchId) return;
      let applied = 0;
      let dupes = 0;
      for (const ev of [...data.events].sort((a, b) => a.seq - b.seq)) {
        const r = applyBall(ev);
        if (r === "applied") applied++;
        else if (r === "duplicate") dupes++;
      }
      if (applied) setReplayedCount((c) => c + applied);
      if (dupes) setDuplicatesIgnored((c) => c + dupes);
      setLastEventAt(Date.now());
      commit();
    };

    const onSnapshot = (snap: MatchSnapshot) => {
      if (snap.matchId !== matchId) return;
      snapSeqRef.current = snap.seq;
      if (snap.seq < lastSeqRef.current) {
        // The match was reset server-side and sequence numbers restarted. Drop the old run's
        // ledger and cursor, otherwise every new ball (seq <= old cursor) would be discarded.
        ledger.current.clear();
        lastSeqRef.current = snap.seq;
        persistSeq(snap.seq);
        snap.recentBalls.forEach((b) => ledger.current.set(b.seq, b));
        commit();
      } else if (snap.seq > lastSeqRef.current) {
        // Snapshot is authoritative: seed the ledger from its recent balls and move the cursor.
        // Older history is available through match:sync / the events endpoint.
        snap.recentBalls.forEach((b) => ledger.current.set(b.seq, b));
        lastSeqRef.current = snap.seq;
        persistSeq(snap.seq);
        commit();
      }
      setSnapshot(snap);
      setLastEventAt(Date.now());
    };

    const onBall = (ball: BallEventPayload) => {
      if (ball.matchId !== matchId) return;
      const r = applyBall(ball);
      if (r === "duplicate") {
        setDuplicatesIgnored((c) => c + 1);
        return;
      }
      if (r === "gap") {
        // Missed one or more balls: ask the server to replay from our last good sequence.
        socket.emit("match:sync", { matchId, lastSeq: lastSeqRef.current }, () => undefined);
        return;
      }
      setLastEventAt(Date.now());
      commit();
      queryClient.invalidateQueries({ queryKey: ["commentary", matchId] });
    };

    const onScore = (snap: MatchSnapshot) => {
      if (snap.matchId !== matchId) return;
      setSnapshot((prev) => (!prev || snap.seq >= prev.seq ? snap : prev));
      setLastEventAt(Date.now());
    };

    const onCommentary = (c: { matchId: string }) => {
      if (c.matchId === matchId) queryClient.invalidateQueries({ queryKey: ["commentary", matchId] });
    };

    const onInnings = (e: { matchId: string }) => {
      if (e.matchId !== matchId) return;
      queryClient.invalidateQueries({ queryKey: ["match", matchId] });
      queryClient.invalidateQueries({ queryKey: ["scorecard", matchId] });
    };

    const onCompleted = (e: { matchId: string }) => {
      if (e.matchId !== matchId) return;
      queryClient.invalidateQueries({ queryKey: ["match", matchId] });
      queryClient.invalidateQueries({ queryKey: ["matches"] });
      queryClient.invalidateQueries({ queryKey: ["predictions", matchId] });
      queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
    };

    const onPrediction = (p: { matchId?: string }) => {
      if (!p.matchId || p.matchId === matchId) queryClient.invalidateQueries({ queryKey: ["ai-predictions", matchId] });
    };

    const onChat = (m: { matchId: string }) => {
      if (m.matchId === matchId) queryClient.invalidateQueries({ queryKey: ["chat", matchId] });
    };

    const onStatus = (s: { connected: boolean }) => {
      if (s.connected) setConnection("live");
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    socket.on("match:replay", onReplay);
    socket.on("match:snapshot", onSnapshot);
    socket.on("ball:new", onBall);
    socket.on("score:updated", onScore);
    socket.on("commentary:new", onCommentary);
    socket.on("innings:completed", onInnings);
    socket.on("match:completed", onCompleted);
    socket.on("prediction:updated", onPrediction);
    socket.on("chat:message", onChat);
    socket.on("connection:status", onStatus);

    if (socket.connected) onConnect();
    else setConnection("connecting");
    socket.connect();

    const onOffline = () => setConnection("offline");
    const onOnline = () => {
      setConnection(socket.connected ? "live" : "reconnecting");
      if (socket.connected) join();
      else socket.connect();
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);

    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      socket.emit("match:leave", { matchId });
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
      socket.off("match:replay", onReplay);
      socket.off("match:snapshot", onSnapshot);
      socket.off("ball:new", onBall);
      socket.off("score:updated", onScore);
      socket.off("commentary:new", onCommentary);
      socket.off("innings:completed", onInnings);
      socket.off("match:completed", onCompleted);
      socket.off("prediction:updated", onPrediction);
      socket.off("chat:message", onChat);
      socket.off("connection:status", onStatus);
    };
    // lastEventAt/connection are read by the stale timer through closures refreshed on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, applyBall, commit, persistSeq, queryClient, setConnection]);

  // Stale detection reads the latest values on each tick without re-subscribing the socket.
  useEffect(() => {
    const check = () =>
      setStale(connection === "live" && lastEventAt !== null && Date.now() - lastEventAt > STALE_AFTER_MS);
    check();
    const t = window.setInterval(check, 2000);
    return () => window.clearInterval(t);
  }, [connection, lastEventAt]);

  const sendAck = useCallback(
    <T,>(event: string, payload: unknown) =>
      new Promise<T>((resolve, reject) => {
        const socket = getSocket();
        const timer = window.setTimeout(() => reject(new Error("Server did not acknowledge in time")), 8000);
        socket.emit(event, payload, (res: T & { ok?: boolean; error?: string }) => {
          window.clearTimeout(timer);
          if (res && typeof res === "object" && "ok" in res && res.ok === false) {
            reject(new Error(res.error ?? "Request rejected"));
          } else {
            resolve(res);
          }
        });
      }),
    []
  );

  return {
    snapshot,
    balls,
    lastSeq: lastSeqRef.current,
    stale,
    lastEventAt,
    replayedCount,
    duplicatesIgnored,
    connection,
    sendAck,
  };
}
