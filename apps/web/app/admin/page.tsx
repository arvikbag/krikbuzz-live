"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Square, Pause, RotateCcw, ShieldAlert } from "lucide-react";
import { apiGet, apiPost, ApiClientError } from "@/lib/api";
import { useAppStore } from "@/lib/store";
import { useMatch } from "@/lib/queries";
import { Card, CardHeader, Button, Skeleton, EmptyState, Badge, ErrorState } from "@/components/ui";
import { fmtDate } from "@/lib/utils";

const MATCH_ID = "demo";

interface Health {
  uptimeSec: number;
  connections: number;
  recentEvents?: { matchId: string; seq: number; type: string; createdAt: string }[];
  aiInteractions: number;
  aiFailures: number;
  users: number;
  matches: number;
  memoryMb: number;
}
interface Flagged {
  id: string;
  body: string;
  status: string;
  createdAt: string;
  user: { id: string; username: string };
}
interface AiUsage {
  type: string;
  provider: string;
  _count: { _all: number };
  _avg: { latencyMs: number | null };
}

export default function AdminPage() {
  const user = useAppStore((s) => s.user);
  const authReady = useAppStore((s) => s.authReady);

  if (!authReady) return <Skeleton className="h-96 w-full" />;
  if (!user) {
    return <EmptyState title="Sign in required" description="The admin dashboard is restricted to administrators." action={<Link href="/login?next=/admin" className="font-semibold text-live hover:underline">Sign in</Link>} />;
  }
  if (user.role !== "ADMIN") {
    return (
      <div role="alert" className="flex items-center gap-3 rounded-2xl border border-wicket/30 bg-wicket/10 p-5 text-red-100">
        <ShieldAlert className="h-5 w-5" /> Your account does not have admin access. The server enforces this on every admin request.
      </div>
    );
  }
  return <AdminDashboard />;
}

function AdminDashboard() {
  const queryClient = useQueryClient();
  const match = useMatch(MATCH_ID);
  const health = useQuery({ queryKey: ["admin-health"], queryFn: () => apiGet<Health>("/admin/health"), refetchInterval: 10_000 });
  const flagged = useQuery({ queryKey: ["admin-flagged"], queryFn: () => apiGet<Flagged[]>("/admin/chat/flagged") });
  const usage = useQuery({ queryKey: ["admin-ai"], queryFn: () => apiGet<AiUsage[]>("/admin/ai-usage") });
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const note = (msg: string) => setLog((l) => [`${new Date().toLocaleTimeString("en-IN")} — ${msg}`, ...l].slice(0, 12));

  const simulator = async (action: "start" | "stop" | "pause" | "resume" | "reset") => {
    setBusy(action);
    try {
      await apiPost(`/admin/matches/${MATCH_ID}/simulator/${action}`);
      note(`Simulator ${action} ✓`);
      queryClient.invalidateQueries({ queryKey: ["match", MATCH_ID] });
      queryClient.invalidateQueries({ queryKey: ["admin-health"] });
    } catch (err) {
      note(`Simulator ${action} failed: ${(err as ApiClientError).message}`);
    } finally {
      setBusy(null);
    }
  };

  const moderate = async (id: string, status: "APPROVED" | "REJECTED") => {
    try {
      await apiPost(`/admin/chat/${id}/moderate`, { status });
      note(`Message ${status.toLowerCase()}`);
      queryClient.invalidateQueries({ queryKey: ["admin-flagged"] });
    } catch (err) {
      note(`Moderation failed: ${(err as ApiClientError).message}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">Admin dashboard</h1>
          <p className="mt-1 text-sm text-slate-400">Simulator controls, moderation and system health. Every action is authorised on the server.</p>
        </div>
        <Badge tone="amber">Role: ADMIN</Badge>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Uptime (s)" value={health.data?.uptimeSec} />
        <Metric label="Active WebSocket connections" value={health.data?.connections} />
        <Metric label="AI interactions" value={health.data?.aiInteractions} />
        <Metric label="AI failures" value={health.data?.aiFailures} />
        <Metric label="Users" value={health.data?.users} />
        <Metric label="Matches" value={health.data?.matches} />
        <Metric label="Memory (MB)" value={health.data?.memoryMb} />
        <Metric label="Health" value={health.isError ? "Degraded" : health.data ? "OK" : undefined} />
      </div>

      <Card>
        <CardHeader title="Recent events" subtitle="Latest persisted match events across all matches (from /admin/health)" />
        <div className="max-h-72 overflow-auto">
          {health.data?.recentEvents && health.data.recentEvents.length > 0 ? (
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-night-800 text-xs uppercase tracking-wide text-slate-400">
                <tr><th className="px-4 py-2">Match</th><th className="px-4 py-2">Seq</th><th className="px-4 py-2">Type</th><th className="px-4 py-2">Time</th></tr>
              </thead>
              <tbody>
                {health.data.recentEvents.map((e) => (
                  <tr key={`${e.matchId}-${e.seq}-${e.type}-${e.createdAt}`} className="border-t border-night-700 text-slate-200">
                    <td className="px-4 py-2 font-mono">{e.matchId}</td>
                    <td className="px-4 py-2 tabular-nums">{e.seq}</td>
                    <td className="px-4 py-2">{e.type}</td>
                    <td className="px-4 py-2 text-slate-400">{new Date(e.createdAt).toLocaleTimeString("en-IN")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="px-4 py-6 text-sm text-slate-400">{health.isLoading ? "Loading…" : "No events recorded yet."}</p>
          )}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Simulator — demo match"
            subtitle={match.data ? `${match.data.teamA.shortName} v ${match.data.teamB.shortName} · simulator ${match.data.simulatorOn ? "on" : "off"}` : "Loading…"}
          />
          <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4">
            <Button variant="primary" onClick={() => simulator("start")} disabled={!!busy}><Play className="h-4 w-4" /> Start</Button>
            <Button variant="secondary" onClick={() => simulator("pause")} disabled={!!busy}><Pause className="h-4 w-4" /> Pause</Button>
            <Button variant="secondary" onClick={() => simulator("resume")} disabled={!!busy}><Play className="h-4 w-4" /> Resume</Button>
            <Button variant="danger" onClick={() => simulator("stop")} disabled={!!busy}><Square className="h-4 w-4" /> Stop</Button>
          </div>
          <div className="border-t border-night-700 px-4 py-4">
            <p className="text-xs text-slate-400">
              Reset clears the demo match&apos;s deliveries, scores and predictions in one transaction, then starts a fresh innings 1. It does not touch users or other matches.
            </p>
            <Button className="mt-3" variant="danger" size="sm" onClick={() => simulator("reset")} disabled={!!busy}>
              <RotateCcw className="h-4 w-4" /> Reset demo match
            </Button>
          </div>
          <div className="border-t border-night-700 px-4 py-3">
            <p className="mb-2 text-[11px] uppercase tracking-wider text-slate-500">Action log</p>
            <ul className="space-y-1 font-mono text-xs text-slate-300">
              {log.length === 0 && <li className="text-slate-500">No actions this session.</li>}
              {log.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </div>
        </Card>

        <Card>
          <CardHeader title="Chat moderation queue" subtitle="Messages held for review. Users are not banned automatically." />
          <div className="space-y-2 px-4 py-3">
            {flagged.isLoading && <Skeleton className="h-24 w-full" />}
            {flagged.isError && <ErrorState message="Moderation queue unavailable." onRetry={() => flagged.refetch()} />}
            {flagged.data?.length === 0 && <p className="text-sm text-slate-400">Queue is empty.</p>}
            {flagged.data?.map((m) => (
              <div key={m.id} className="rounded-xl bg-night-900 p-3">
                <p className="text-sm text-slate-200">{m.body}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {m.user.username} · {fmtDate(m.createdAt)} · {m.status}
                </p>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => moderate(m.id, "APPROVED")}>Approve</Button>
                  <Button size="sm" variant="danger" onClick={() => moderate(m.id, "REJECTED")}>Reject</Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="AI usage" subtitle="Interactions by type and provider (persisted in AIInteraction)" />
        <div className="overflow-x-auto px-4 py-3">
          {usage.isLoading && <Skeleton className="h-24 w-full" />}
          {usage.data?.length === 0 && <p className="text-sm text-slate-400">No AI interactions recorded yet.</p>}
          {usage.data && usage.data.length > 0 && (
            <table className="w-full min-w-[420px] text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 text-left font-medium">Type</th>
                  <th className="py-2 text-left font-medium">Provider</th>
                  <th className="py-2 text-right font-medium">Calls</th>
                  <th className="py-2 text-right font-medium">Avg latency</th>
                </tr>
              </thead>
              <tbody>
                {usage.data.map((u) => (
                  <tr key={`${u.type}-${u.provider}`} className="border-t border-night-700">
                    <td className="py-2 text-slate-200">{u.type}</td>
                    <td className="py-2 text-slate-300">{u.provider}</td>
                    <td className="py-2 text-right font-mono text-slate-200">{u._count._all}</td>
                    <td className="py-2 text-right font-mono text-slate-300">{u._avg.latencyMs ? `${Math.round(u._avg.latencyMs)} ms` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string | number | undefined }) {
  return (
    <div className="rounded-2xl border border-night-700 bg-night-800 p-4">
      <p className="font-mono text-xl font-bold text-white">{value ?? "—"}</p>
      <p className="mt-1 text-[11px] uppercase tracking-wider text-slate-500">{label}</p>
    </div>
  );
}
