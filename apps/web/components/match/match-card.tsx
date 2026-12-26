import Link from "next/link";
import { Card, LiveBadge, Badge } from "@/components/ui";
import { TeamMark } from "./scoreboard";
import type { MatchSummary } from "@/lib/types";
import { fmtDate, fmt2 } from "@/lib/utils";
import { summaryView } from "@/lib/match-view";

export function MatchCard({ m, featured = false }: { m: MatchSummary; featured?: boolean }) {
  const live = m.status === "LIVE";
  const v = summaryView(m);
  return (
    <Link href={`/matches/${m.id}`} className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-live">
      <Card className={`h-full p-4 transition-colors hover:border-night-600 ${live ? "border-live/30" : ""} ${featured ? "p-5" : ""}`}>
        <div className="mb-3 flex items-center justify-between text-xs text-slate-400">
          <span className="truncate">{m.venue ?? "Venue TBC"}</span>
          {live ? <LiveBadge /> : m.status === "COMPLETED" ? <Badge>Result</Badge> : <Badge tone="sky">Upcoming</Badge>}
        </div>
        <div className="space-y-3">
          <TeamLine name={m.teamA.name} short={m.teamA.shortName} color={m.teamA.color} line={teamLine(m, "A")} />
          <TeamLine name={m.teamB.name} short={m.teamB.shortName} color={m.teamB.color} line={teamLine(m, "B")} />
        </div>
        <p className="mt-3 text-sm text-slate-300">
          {live && v ? (
            <>
              {v.batting?.shortName ?? "—"} need <span className="font-semibold text-white">{v.target ? Math.max(0, v.target - v.runs) : "—"}</span> to win
              {v.target ? <> · RRR <span className="font-mono text-pitch">{fmt2(v.requiredRunRate)}</span></> : <> · CRR <span className="font-mono">{fmt2(v.runRate)}</span></>}
            </>
          ) : m.result ? (
            <span className="font-medium text-live">{m.result}</span>
          ) : (
            <span className="text-slate-400">{fmtDate(m.startsAt)} IST</span>
          )}
        </p>
      </Card>
    </Link>
  );
}

function teamLine(m: MatchSummary, side: "A" | "B"): string {
  const v = summaryView(m);
  if (!v) return "Yet to bat";
  const batting = v.batting?.id === (side === "A" ? m.teamA.id : m.teamB.id);
  if (!batting) {
    // The target is set to first-innings runs + 1 by the engine, so the bowling side's total is target - 1.
    if (m.currentInnings === 1 || !v.target) return "Yet to bat";
    return `${v.target - 1}`;
  }
  return `${v.runs}/${v.wickets} (${v.overs})`;
}

function TeamLine({ name, short, color, line }: { name: string; short: string; color?: string | null; line: string }) {
  return (
    <div className="flex items-center gap-3">
      <TeamMark shortName={short} color={color} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-slate-100">{name}</p>
      </div>
      <p className="font-mono text-sm font-bold tabular-nums text-white">{line}</p>
    </div>
  );
}
