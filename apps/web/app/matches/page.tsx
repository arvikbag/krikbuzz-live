"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMatches } from "@/lib/queries";
import { useLiveMatchList } from "@/lib/live-matches";
import { Tabs, Skeleton, ErrorState, EmptyState, Button } from "@/components/ui";
import { MatchCard } from "@/components/match/match-card";
import type { MatchSummary } from "@/lib/types";

type Filter = "live" | "upcoming" | "results";

export default function MatchesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <MatchesList />
    </Suspense>
  );
}

function MatchesList() {
  const params = useSearchParams();
  const q = (params.get("q") ?? "").trim().toLowerCase();
  const matches = useMatches();
  const [filter, setFilter] = useState<Filter>("live");

  const all = matches.data ?? [];
  useLiveMatchList(all.filter((m) => m.status === "LIVE").map((m) => m.id));

  const filtered = useMemo(() => {
    const byStatus = (m: MatchSummary) =>
      filter === "live" ? m.status === "LIVE" : filter === "upcoming" ? m.status === "UPCOMING" : m.status === "COMPLETED";
    return all.filter((m) => {
      if (!byStatus(m)) return false;
      if (!q) return true;
      return [m.teamA.name, m.teamB.name, m.teamA.shortName, m.teamB.shortName, m.venue ?? ""].some((v) => v.toLowerCase().includes(q));
    });
  }, [all, filter, q]);

  const counts = {
    live: all.filter((m) => m.status === "LIVE").length,
    upcoming: all.filter((m) => m.status === "UPCOMING").length,
    results: all.filter((m) => m.status === "COMPLETED").length,
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">Matches</h1>
        <p className="mt-1 text-sm text-slate-400">
          {q ? <>Showing results for “{q}”.</> : "Live scores update automatically."}
        </p>
      </div>

      <Tabs
        value={filter}
        onChange={setFilter}
        items={[
          { value: "live", label: `Live (${counts.live})` },
          { value: "upcoming", label: `Upcoming (${counts.upcoming})` },
          { value: "results", label: `Results (${counts.results})` },
        ]}
      />

      {matches.isLoading && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}
      {matches.isError && <ErrorState message="Matches could not be loaded." onRetry={() => matches.refetch()} />}
      {!matches.isLoading && !matches.isError && filtered.length === 0 && (
        <EmptyState
          title={q ? "No matches found" : `No ${filter} matches`}
          description={q ? "Try a different team or venue." : "Check back soon."}
          action={q ? <Button variant="secondary" size="sm" onClick={() => window.history.replaceState(null, "", "/matches")}>Clear search</Button> : undefined}
        />
      )}
      <div
        className={
          filtered.length === 1
            ? "grid max-w-2xl grid-cols-1 gap-4"
            : filtered.length === 2
              ? "grid grid-cols-1 gap-4 md:grid-cols-2"
              : "grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
        }
      >
        {filtered.map((m) => (
          <MatchCard key={m.id} m={m} />
        ))}
      </div>
    </div>
  );
}
