"use client";

import { useGlobalLeaderboard } from "@/lib/queries";
import { useAppStore } from "@/lib/store";
import { Card, CardHeader, Skeleton, ErrorState, EmptyState } from "@/components/ui";

export default function LeaderboardPage() {
  const board = useGlobalLeaderboard();
  const user = useAppStore((s) => s.user);
  const rows = board.data ?? [];
  const mine = user ? rows.find((r) => r.userId === user.id) : undefined;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">Global leaderboard</h1>
        <p className="mt-1 text-sm text-slate-400">
          Ranked by points, then correct predictions, then username. Updated when predictions are scored.
        </p>
      </div>

      {user && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="My rank" value={mine ? `#${mine.rank}` : "Unranked"} />
          <Stat label="My points" value={String(mine?.points ?? 0)} />
          <Stat label="Correct" value={String(mine?.correctCount ?? 0)} />
          <Stat label="Accuracy" value={mine ? `${mine.accuracy}%` : "—"} />
        </div>
      )}

      <Card>
        <CardHeader title="Top predictors" subtitle={`${rows.length} ranked users`} />
        <div className="px-4 py-3">
          {board.isLoading && <Skeleton className="h-64 w-full" />}
          {board.isError && <ErrorState message="Leaderboard could not be loaded." onRetry={() => board.refetch()} />}
          {board.data && rows.length === 0 && <EmptyState title="No scores yet" description="Points appear once a match's predictions are scored." />}
          {rows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2 text-left font-medium">Rank</th>
                    <th className="py-2 text-left font-medium">User</th>
                    <th className="py-2 text-right font-medium">Points</th>
                    <th className="py-2 text-right font-medium">Correct</th>
                    <th className="py-2 text-right font-medium">Predictions</th>
                    <th className="py-2 text-right font-medium">Accuracy</th>
                    <th className="py-2 text-right font-medium">Matches</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.userId} className={`border-t border-night-700 ${user?.id === r.userId ? "bg-live/5" : ""}`}>
                      <td className="py-2.5 font-mono text-slate-400">#{r.rank}</td>
                      <td className="py-2.5">
                        <span className="flex items-center gap-2">
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-night-600 text-[11px] font-bold text-slate-200">
                            {r.username.slice(0, 2).toUpperCase()}
                          </span>
                          <span className="font-semibold text-slate-100">{r.username}</span>
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-mono font-bold text-live">{r.points}</td>
                      <td className="py-2.5 text-right font-mono text-slate-300">{r.correctCount}</td>
                      <td className="py-2.5 text-right font-mono text-slate-300">{r.totalPredictions}</td>
                      <td className="py-2.5 text-right font-mono text-slate-300">{r.accuracy}%</td>
                      <td className="py-2.5 text-right font-mono text-slate-300">{r.matchesPlayed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-night-700 bg-night-800 p-4">
      <p className="font-mono text-xl font-bold text-white">{value}</p>
      <p className="mt-1 text-[11px] uppercase tracking-wider text-slate-500">{label}</p>
    </div>
  );
}
