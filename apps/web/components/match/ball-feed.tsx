import type { BallEventPayload } from "@krikbuzz/shared";
import { CHIP_STYLES, classifyBall, eventLabel } from "./ball-utils";
import { cn } from "@/lib/utils";

/** Recent-balls strip: coloured chips for dots, runs, boundaries, sixes, wickets and extras. */
export function RecentBalls({ balls }: { balls: BallEventPayload[] }) {
  const recent = balls.slice(-12);
  if (recent.length === 0) return <p className="text-sm text-slate-400">Waiting for the first delivery…</p>;
  return (
    <ol className="flex flex-wrap items-center gap-1.5" aria-label="Recent deliveries">
      {recent.map((b) => {
        const chip = classifyBall(b);
        return (
          <li
            key={b.eventId}
            title={`${b.over}.${b.ball} · ${eventLabel(b)}`}
            className={cn("flex h-8 min-w-8 items-center justify-center rounded-full border px-2 font-mono text-xs font-bold tabular-nums", CHIP_STYLES[chip.kind])}
          >
            {chip.label}
          </li>
        );
      })}
    </ol>
  );
}

/** Ball-by-ball feed, newest first. Commentary text is joined by delivery id. */
export function BallFeed({
  balls,
  commentaryByDelivery,
  limit,
}: {
  balls: BallEventPayload[];
  commentaryByDelivery: Map<string, string>;
  limit?: number;
}) {
  const ordered = [...balls].reverse().slice(0, limit ?? balls.length);
  if (ordered.length === 0) return <p className="text-sm text-slate-400">No deliveries yet.</p>;
  return (
    <ul className="divide-y divide-night-700" aria-label="Ball by ball">
      {ordered.map((b) => {
        const chip = classifyBall(b);
        const text = commentaryByDelivery.get(b.eventId);
        const highlight = b.isWicket
          ? "bg-wicket/[0.06]"
          : b.runsOffBat === 6
            ? "bg-six/[0.06]"
            : b.runsOffBat === 4
              ? "bg-boundary/[0.05]"
              : "";
        return (
          <li key={b.eventId} className={cn("flex gap-3 rounded-xl px-2 py-3 transition-colors", highlight)} data-seq={b.seq}>
            <div className="w-14 shrink-0 text-center">
              <p className="font-mono text-xs text-slate-400">
                {b.over}.{b.ball}
              </p>
              <span className={cn("mt-1 inline-flex h-7 min-w-7 items-center justify-center rounded-full border px-1.5 font-mono text-xs font-bold", CHIP_STYLES[chip.kind])}>
                {chip.label}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-100">
                {eventLabel(b)}
                <span className="ml-2 font-normal text-slate-400">
                  {b.striker.name} vs {b.bowler.name}
                </span>
              </p>
              {b.isWicket && b.wicketType && (
                <p className="mt-0.5 text-xs font-medium text-wicket">
                  {b.striker.name} out · {b.wicketType.replace(/_/g, " ").toLowerCase()}
                  {b.bowlerCredited ? ` · b ${b.bowler.name}` : ""}
                </p>
              )}
              <p className="mt-1 text-sm leading-relaxed text-slate-300">
                {text ?? <span className="text-slate-500">Commentary pending…</span>}
              </p>
              <p className="mt-1 font-mono text-[11px] text-slate-500">
                Score {b.score.runs}/{b.score.wickets} · {b.score.overs} ov
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
