import type { MatchSnapshot } from "@krikbuzz/shared";
import { Card } from "@/components/ui";
import { LiveBadge, Badge } from "@/components/ui";
import { fmt2 } from "@/lib/utils";

export function TeamMark({ shortName, color }: { shortName: string; color?: string | null }) {
  return (
    <span
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 text-xs font-extrabold tracking-wide text-white shadow-inner"
      style={{ background: color ?? "linear-gradient(135deg, #1f3554 0%, #102036 100%)" }}
      aria-hidden
    >
      {shortName.slice(0, 3)}
    </span>
  );
}

/** Scoreboard renders only server-authoritative snapshot values (no client-side scoring). */
export function Scoreboard({ snapshot, oversLimit, status }: { snapshot: MatchSnapshot; oversLimit: number; status: string }) {
  const s = snapshot.score;
  const totalBalls = oversLimit * 6;
  const progress = Math.min(100, Math.round((s.legalBalls / totalBalls) * 100));
  const chasing = s.target !== null && s.innings === 2;
  const isLive = status === "LIVE";

  return (
    <Card className={`overflow-hidden ${isLive ? "border-live/30" : ""}`}>
      {isLive && <div className="h-0.5 w-full bg-gradient-to-r from-live via-boundary to-live/40" aria-hidden />}
      <div className="flex items-center justify-between border-b border-night-700/90 bg-night-950/35 px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          {isLive ? <LiveBadge /> : <Badge>{status === "COMPLETED" ? "Result" : "Upcoming"}</Badge>}
          <span className="text-xs font-medium text-slate-300">Innings {s.innings} · T20 · {oversLimit} overs</span>
        </div>
        <span className="hidden rounded-md bg-night-800 px-2 py-0.5 font-mono text-[11px] text-slate-400 sm:inline">Seq #{snapshot.seq}</span>
      </div>

      <div className="grid gap-5 p-4 sm:p-5 md:grid-cols-[1fr_auto] md:items-center">
        <div className="flex items-center gap-4">
          <TeamMark shortName={s.battingTeam.shortName} />
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-live">{s.battingTeam.name} batting</p>
            <p className="mt-0.5 font-mono text-4xl font-extrabold tracking-tight tabular-nums text-white sm:text-5xl" aria-label={`${s.runs} runs for ${s.wickets} wickets`}>
              {s.runs}
              <span className="text-slate-400">/{s.wickets}</span>
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-300 sm:text-sm">
              <span className="rounded-md bg-night-900/90 px-2 py-0.5 font-mono">{s.overs} ov</span>
              <span className="rounded-md bg-night-900/90 px-2 py-0.5 font-mono tabular-nums">
                CRR <strong className="text-white">{fmt2(s.runRate)}</strong>
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-night-700/90 bg-night-950/60 p-3.5 text-sm md:min-w-[280px]">
          {chasing ? (
            <>
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs uppercase tracking-wider text-slate-400">Target</span>
                <span className="font-mono text-base font-bold text-white">{s.target}</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-300 sm:text-sm">
                Need <span className="font-mono font-bold text-white">{Math.max(0, (s.target ?? 0) - s.runs)}</span> from{" "}
                <span className="font-mono font-semibold text-white">{Math.max(0, totalBalls - s.legalBalls)}</span> balls
                <span className="mx-2 text-slate-600">·</span>
                RRR <span className="font-mono font-semibold text-pitch">{fmt2(s.requiredRunRate)}</span>
              </p>
            </>
          ) : (
            <div className="flex items-center justify-between gap-3 text-slate-300">
              <span className="text-xs uppercase tracking-wider text-slate-400">Projected total</span>
              <span className="font-mono text-base font-bold text-white">{Math.round(s.runRate * oversLimit)}</span>
            </div>
          )}
          <div className="mt-3">
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>Innings progress</span>
              <span className="font-mono">{progress}%</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-night-800" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
              <div className="h-full rounded-full bg-gradient-to-r from-live to-boundary transition-all duration-500" style={{ width: `${progress}%` }} />
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
