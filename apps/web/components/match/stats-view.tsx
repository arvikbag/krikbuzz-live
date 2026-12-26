"use client";

import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend, BarChart, Bar } from "recharts";
import type { ScorecardInnings, StatsPayload } from "@/lib/types";
import { Card, CardHeader, Skeleton, EmptyState } from "@/components/ui";
import { fmt2 } from "@/lib/utils";

const tooltipStyle = { background: "#0f1d33", border: "1px solid #1f3554", borderRadius: 12, fontSize: 12, color: "#e6edf7" };

export function StatsView({
  stats,
  scorecard,
  loading,
}: {
  stats?: StatsPayload;
  scorecard?: ScorecardInnings[];
  loading: boolean;
}) {
  if (loading) return <Skeleton className="h-96 w-full" />;
  if (!stats) return <EmptyState title="Statistics unavailable" description="Statistics are derived from stored deliveries and appear after the first ball." />;

  const nameOf = new Map<string, string>();
  scorecard?.forEach((inn) => {
    inn.batters.forEach((b) => nameOf.set(b.player.id, b.player.name));
    inn.bowlers.forEach((b) => nameOf.set(b.player.id, b.player.name));
  });
  const current = scorecard?.find((i) => i.inningsNumber === stats.currentInnings);
  const batting = (current?.batters ?? []).filter((b) => b.balls > 0).map((b) => ({ name: b.player.name, runs: b.runs, sr: Number(fmt2(b.strikeRate)) }));
  const bowling = (current?.bowlers ?? []).filter((b) => b.balls > 0).map((b) => ({ name: b.player.name, econ: Number(fmt2(b.economy)), wkts: b.wickets }));
  const hasChase = stats.currentInnings === 2 && stats.target !== null;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="lg:col-span-2">
        <CardHeader
          title="Run rate by over"
          subtitle={hasChase ? "Cumulative run rate vs required run rate (from stored deliveries)" : "Cumulative run rate from stored deliveries"}
        />
        <div className="h-72 px-2 py-4">
          {stats.perOver.length === 0 ? (
            <p className="px-4 text-sm text-slate-400">Complete an over to see the run-rate graph.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={stats.perOver} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#16283f" strokeDasharray="3 3" />
                <XAxis dataKey="over" stroke="#64748b" tick={{ fontSize: 11 }} label={{ value: "Over", position: "insideBottom", offset: -2, fill: "#64748b", fontSize: 11 }} />
                <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => fmt2(v)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="runRate" name="Run rate" stroke="#22e07a" strokeWidth={2} dot={false} />
                {hasChase && <Line type="monotone" dataKey="requiredRunRate" name="Required RR" stroke="#ffb020" strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls />}
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Projection" subtitle="Simple run-rate projection of the current innings" />
        <div className="grid grid-cols-2 gap-3 p-4">
          <Metric label="Projected total" value={String(stats.projectedScore)} />
          <Metric label="Current run rate" value={fmt2(stats.runRate)} />
          <Metric label="Required run rate" value={fmt2(stats.requiredRunRate)} />
          <Metric label="Overs remaining" value={stats.oversRemaining} />
        </div>
      </Card>

      <Card>
        <CardHeader title="Partnerships" subtitle="Current innings" />
        <div className="px-4 py-3">
          {stats.partnerships.length === 0 ? (
            <p className="text-sm text-slate-400">No partnerships recorded yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {stats.partnerships.map((p) => (
                <li key={p.id} className="flex items-center justify-between rounded-xl bg-night-900 px-3 py-2">
                  <span className="text-slate-200">
                    {nameOf.get(p.batter1Id) ?? "—"} & {nameOf.get(p.batter2Id) ?? "—"}
                    <span className="ml-2 text-xs text-slate-500">wkt {p.wicketNumber}</span>
                  </span>
                  <span className="font-mono text-white">
                    {p.runs} <span className="text-xs text-slate-400">({p.balls}b)</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Fall of wickets" />
        <div className="px-4 py-3">
          {stats.fallOfWickets.length === 0 ? (
            <p className="text-sm text-slate-400">No wickets yet.</p>
          ) : (
            <ol className="space-y-2 text-sm">
              {stats.fallOfWickets.map((w, i) => (
                <li key={`${w.batterOutId}-${i}`} className="flex justify-between rounded-xl bg-night-900 px-3 py-2">
                  <span className="text-slate-200">{nameOf.get(w.batterOutId) ?? "Batter"}</span>
                  <span className="font-mono text-slate-300">
                    {i + 1}-{w.score} <span className="text-xs text-slate-500">({w.over} ov)</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Batting comparison" subtitle="Runs by batter (current innings)" />
        <div className="h-64 px-2 py-4">
          {batting.length === 0 ? (
            <p className="px-4 text-sm text-slate-400">No batting data yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={batting} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#16283f" strokeDasharray="3 3" />
                <XAxis dataKey="name" stroke="#64748b" tick={{ fontSize: 10 }} interval={0} />
                <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="runs" name="Runs" fill="#38bdf8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Bowling comparison" subtitle="Economy rate (current innings)" />
        <div className="h-64 px-2 py-4">
          {bowling.length === 0 ? (
            <p className="px-4 text-sm text-slate-400">No bowling data yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bowling} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#16283f" strokeDasharray="3 3" />
                <XAxis dataKey="name" stroke="#64748b" tick={{ fontSize: 10 }} interval={0} />
                <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="econ" name="Economy" fill="#ffb020" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-night-900 p-3">
      <p className="font-mono text-xl font-bold tabular-nums text-white">{value}</p>
      <p className="mt-0.5 text-[11px] uppercase tracking-wider text-slate-500">{label}</p>
    </div>
  );
}
