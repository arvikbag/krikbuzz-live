"use client";

import Link from "next/link";
import { useAppStore } from "@/lib/store";
import { useMyPredictions, useMatches } from "@/lib/queries";
import { Card, CardHeader, Skeleton, ErrorState, EmptyState, Badge } from "@/components/ui";
import { fmtDate } from "@/lib/utils";

export default function PredictionsPage() {
  const user = useAppStore((s) => s.user);
  const authReady = useAppStore((s) => s.authReady);
  const mine = useMyPredictions(!!user);
  const matches = useMatches();
  const upcoming = (matches.data ?? []).filter((m) => m.status !== "COMPLETED");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">Predictions</h1>
        <p className="mt-1 text-sm text-slate-400">Call the result before the ball is bowled. Points are awarded server-side once a question is settled.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {upcoming.map((m) => (
          <Link key={m.id} href={`/matches/${m.id}#predictions`} className="rounded-2xl border border-night-700 bg-night-800 p-4 hover:border-live/40">
            <p className="text-sm font-semibold text-slate-100">
              {m.teamA.name} vs {m.teamB.name}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {m.status === "LIVE" ? "Live now" : `Starts ${fmtDate(m.startsAt)} IST`} · Open predictions
            </p>
          </Link>
        ))}
        {matches.isLoading && <Skeleton className="h-24 w-full" />}
      </div>

      <Card>
        <CardHeader title="My prediction history" subtitle="Every answer you submitted and the points it earned" />
        <div className="px-4 py-4">
          {authReady && !user && (
            <EmptyState
              title="Sign in to track your predictions"
              description="Predictions are linked to your account so your history and points are saved."
              action={<Link href="/login" className="text-sm font-semibold text-live hover:underline">Sign in</Link>}
            />
          )}
          {user && mine.isLoading && <Skeleton className="h-40 w-full" />}
          {user && mine.isError && <ErrorState message="Your prediction history could not be loaded." onRetry={() => mine.refetch()} />}
          {user && mine.data && mine.data.length === 0 && <EmptyState title="No predictions yet" description="Open a match and lock in your first answer." />}
          {user && mine.data && mine.data.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2 text-left font-medium">Match</th>
                    <th className="py-2 text-left font-medium">Question</th>
                    <th className="py-2 text-left font-medium">My answer</th>
                    <th className="py-2 text-left font-medium">Status</th>
                    <th className="py-2 text-right font-medium">Points</th>
                  </tr>
                </thead>
                <tbody>
                  {mine.data.map((p) => (
                    <tr key={p.id} className="border-t border-night-700">
                      <td className="py-2.5 text-slate-300">
                        <Link href={`/matches/${p.question.match.id}#predictions`} className="hover:text-white">
                          {p.question.match.teamA.shortName} v {p.question.match.teamB.shortName}
                        </Link>
                      </td>
                      <td className="py-2.5 text-slate-300">{p.question.question}</td>
                      <td className="py-2.5 font-medium text-slate-100">{p.answer}</td>
                      <td className="py-2.5">
                        {p.question.result ? (
                          p.answer === p.question.result.correctAnswer ? <Badge tone="live">Correct</Badge> : <Badge tone="red">Missed</Badge>
                        ) : (
                          <Badge tone="sky">Pending</Badge>
                        )}
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold text-white">{p.pointsAwarded ?? "—"}</td>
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
