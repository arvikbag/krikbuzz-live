"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { MatchSnapshot } from "@krikbuzz/shared";
import { getSocket } from "./socket";
import type { MatchSummary } from "./types";

/**
 * Keeps the match list's scores live: joins each match room and patches the cached
 * list when a snapshot arrives. The server remains the source of truth.
 */
export function useLiveMatchList(matchIds: string[]) {
  const queryClient = useQueryClient();
  const key = matchIds.join(",");

  useEffect(() => {
    if (!matchIds.length) return;
    const socket = getSocket();
    const ids = new Set(matchIds);

    const patch = (snap: MatchSnapshot) => {
      if (!ids.has(snap.matchId)) return;
      queryClient.setQueryData<MatchSummary[]>(["matches"], (prev) =>
        prev?.map((m) =>
          m.id === snap.matchId
            ? {
                ...m,
                status: snap.status as MatchSummary["status"],
                target: snap.score.target ?? m.target,
                score: {
                  runs: snap.score.runs,
                  wickets: snap.score.wickets,
                  overs: snap.score.overs,
                  legalBalls: snap.score.legalBalls,
                  runRate: snap.score.runRate,
                  battingTeamId: snap.score.battingTeam.id,
                },
              }
            : m
        )
      );
    };

    socket.on("score:updated", patch);
    socket.on("match:snapshot", patch);
    const join = () => matchIds.forEach((id) => socket.emit("match:join", { matchId: id }));
    if (socket.connected) join();
    socket.on("connect", join);
    if (!socket.connected) socket.connect();

    return () => {
      socket.off("score:updated", patch);
      socket.off("match:snapshot", patch);
      socket.off("connect", join);
      matchIds.forEach((id) => socket.emit("match:leave", { matchId: id }));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, queryClient]);
}
