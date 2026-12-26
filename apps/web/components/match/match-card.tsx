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
    <Link href={`/matches/${m.id}`} className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-live">
      <Card
        className={`relative h-full overflow-hidden p-4 transition-all duration-150 group-hover:-translate-y-0.5 group-hover:border-live/40 ${
          live ? "border-live/35 shadow-[0_0_30px_-14px_rgba(34,224,122,0.45)]" : ""
        } ${featured ? "p-5" : ""}`}
      >
        {live && <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-live via-boundary to-live/40" aria-hidden />}
        <div className="mb-3 flex items-center justify-between gap-2 text-xs text-slate-400">
          <span className="truncate">{m.venue ?? "Venue TBC"}</span>
          {live ? <LiveBadge /> : m.status === "COMPLETED" ? <Badge>Result</Badge> : <Badge tone="sky">Upcoming</Badge>}
        </div>
        <div className="space-y-3">
          <TeamLine name={m.teamA.name} short={m.teamA.shortName} color={m.teamA.color} line={teamLine(m, "A")} batting={v?.batting?.id === m.teamA.id} />
          <TeamLine name={m.teamB.name} short={m.teamB.shortName} color={m.teamB.color} line={teamLine(m, "B")} batting={v?.batting?.id === m.teamB.id} />
        </div>
        <div className="mt-3.5 border-t border-night-700/80 pt-2.5 text-xs sm:text-sm">
          {live && v ? (
            <p className="text-slate-300">
              {v.target ? (
                <>
                  {v.batting?.shortName ?? "—"} need <span className="font-semibold text-white">{Math.max(0, v.target - v.runs)}</span> to win · RRR{" "}
                  <span className="font-mono text-pitch">{fmt2(v.requiredRunRate)}</span>
                </>
              ) : (
                <>
                  {v.batting?.shortName ?? "—"} batting · CRR <span className="font-mono text-live">{fmt2(v.runRate)}</span>
                </>
              )}
            </p>
          ) : m.result ? (
            <p className="font-medium text-live">{m.result}</p>
          ) : (
            <p className="text-slate-400">{fmtDate(m.startsAt)} IST</p>
          )}
        </div>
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

function TeamLine({ name, short, color, line, batting }: { name: string; short: string; color?: string | null; line: string; batting?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <TeamMark shortName={short} color={color} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-slate-100">
          <span className="truncate">{name}</span>
          {batting && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-live" aria-label="batting" />}
        </p>
      </div>
      <p className={`font-mono text-sm font-bold tabular-nums ${batting ? "text-white" : "text-slate-300"}`}>{line}</p>
    </div>
  );
}
