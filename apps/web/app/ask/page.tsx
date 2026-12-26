"use client";

import { useMatches, useMatch } from "@/lib/queries";
import { AskPanel } from "@/components/ask/ask-panel";
import { Skeleton, ErrorState } from "@/components/ui";

export default function AskPage() {
  const matches = useMatches();
  const matchId = (matches.data ?? []).find((m) => m.status === "LIVE")?.id ?? "demo";
  const detail = useMatch(matchId);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">Ask the Match</h1>
        <p className="mt-1 text-sm text-slate-400">Ask about the current scorecard, players and situation. Answers are grounded in the stored match data.</p>
      </div>
      {detail.isError && <ErrorState message="Match context could not be loaded." onRetry={() => detail.refetch()} />}
      {detail.isLoading || !detail.data ? (
        <Skeleton className="h-[560px] w-full" />
      ) : (
        <AskPanel
          matchId={matchId}
          matchLabel={`${detail.data.teamA.shortName} v ${detail.data.teamB.shortName} (${detail.data.status.toLowerCase()})`}
        />
      )}
    </div>
  );
}
