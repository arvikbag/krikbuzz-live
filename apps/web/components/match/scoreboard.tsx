import type { MatchSnapshot } from "@krikbuzz/shared";
import { Card } from "@/components/ui";
import { LiveBadge, Badge } from "@/components/ui";
import { fmt2 } from "@/lib/utils";

export function TeamMark({ shortName, color }: { shortName: string; color?: string | null }) {
  return (
    <span
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 text-xs font-extrabold tracking-wide text-white"
      style={{ background: color ?? "#1f3554" }}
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
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-night-700 px-4 py-2.5">
        <div className="flex items-center gap-2">
          {isLive ? <LiveBadge /> : <Badge>{status === "COMPLETED" ? "Result" : "Upcoming"}</Badge>}
          <span className="text-xs text-slate-400">Innings {s.innings} · T20 · {oversLimit} overs</span>
        </div>
        <span className="hidden text-xs text-slate-400 sm:inline">Seq #{snapshot.seq}</span>
      </div>

      <div className="grid gap-4 p-4 md:grid-cols-[1fr_auto] md:items-center">
        <div className="flex items-center gap-4">
          <TeamMark shortName={s.battingTeam.shortName} />
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{s.battingTeam.name} batting</p>
            <p className="font-mono text-4xl font-extrabold tabular-nums text-white sm:text-5xl" aria-label={`${s.runs} runs for ${s.wickets} wickets`}>
              {s.runs}
              <span className="text-slate-400">/{s.wickets}</span>
            </p>
            <p className="mt-1 text-sm text-slate-300">
              <span className="font-mono">{s.overs}</span> ov <span className="text-slate-500">·</span> CRR{" "}
              <span className="font-mono tabular-nums">{fmt2(s.runRate)}</span>
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-night-700 bg-night-900 p-3 text-sm md:min-w-[260px]">
          {chasing ? (
            <>
              <p className="text-slate-300">
                Target <span className="font-mono font-bold text-white">{s.target}</span>
              </p>
              <p className="mt-1 text-slate-300">
                RRR <span className="font-mono font-semibold text-pitch">{fmt2(s.requiredRunRate)}</span>
                <span className="ml-3 text-slate-500">·</span>
                <span className="ml-3">
                  Need <span className="font-mono font-semibold text-white">{Math.max(0, (s.target ?? 0) - s.runs)}</span> from{" "}
                  <span className="font-mono">{Math.max(0, totalBalls - s.legalBalls)}</span> balls
                </span>
              </p>
            </>
          ) : (
            <p className="text-slate-300">First innings · projected {Math.round(s.runRate * oversLimit)}</p>
          )}
          <div className="mt-3">
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>Match progress</span>
              <span className="font-mono">{progress}%</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-night-700" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
              <div className="h-full rounded-full bg-live transition-all duration-500" style={{ width: `${progress}%` }} />
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
