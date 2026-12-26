import type { MatchSnapshot } from "@krikbuzz/shared";
import { Card, CardHeader } from "@/components/ui";
import { fmt2 } from "@/lib/utils";

/** Current batters and bowler from the authoritative snapshot. */
export function PlayersPanel({ snapshot }: { snapshot: MatchSnapshot }) {
  const { striker, nonStriker, bowler } = snapshot;
  const batterRow = (label: string, b: MatchSnapshot["striker"], onStrike: boolean) => (
    <tr className="border-t border-night-700/80">
      <td className="py-2.5 pr-2 text-sm">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className="font-semibold text-slate-100">{b.name}</span>
          {onStrike && <span className="font-bold text-live" aria-label="on strike">*</span>}
          <span className="text-[10px] uppercase tracking-wider text-slate-500">{label}</span>
        </div>
      </td>
      <td className="px-1.5 py-2.5 text-right font-mono text-sm font-semibold tabular-nums text-white">{b.runs}</td>
      <td className="px-1.5 py-2.5 text-right font-mono text-sm tabular-nums text-slate-300">{b.balls}</td>
      <td className="px-1.5 py-2.5 text-right font-mono text-sm tabular-nums text-boundary">{b.fours}</td>
      <td className="px-1.5 py-2.5 text-right font-mono text-sm tabular-nums text-six">{b.sixes}</td>
      <td className="py-2.5 pl-1.5 text-right font-mono text-sm tabular-nums text-slate-300">{fmt2(b.strikeRate)}</td>
    </tr>
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Batting" subtitle={`${snapshot.score.battingTeam.name}`} />
        <div className="overflow-x-auto px-4 pb-2">
          <table className="w-full">
            <thead>
              <tr className="text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-2 pr-2 text-left font-medium">Batter</th>
                <th className="px-1.5 py-2 text-right font-medium">R</th>
                <th className="px-1.5 py-2 text-right font-medium">B</th>
                <th className="px-1.5 py-2 text-right font-medium">4s</th>
                <th className="px-1.5 py-2 text-right font-medium">6s</th>
                <th className="py-2 pl-1.5 text-right font-medium">SR</th>
              </tr>
            </thead>
            <tbody>
              {batterRow("striker", striker, true)}
              {batterRow("non-striker", nonStriker, false)}
            </tbody>
          </table>
        </div>
        {snapshot.partnership && (
          <p className="border-t border-night-700/80 px-4 py-2.5 text-xs text-slate-400">
            Partnership <span className="font-mono font-semibold text-slate-200">{snapshot.partnership.runs}</span> runs ·{" "}
            <span className="font-mono">{snapshot.partnership.balls}</span> balls
          </p>
        )}
      </Card>

      <Card>
        <CardHeader title="Bowling" subtitle={bowler.name} />
        <div className="grid grid-cols-5 gap-2 p-3.5 text-center">
          {[
            ["Overs", bowler.overs],
            ["Runs", String(bowler.runs)],
            ["Wkts", String(bowler.wickets)],
            ["Econ", fmt2(bowler.economy)],
            ["Maidens", String(bowler.maidens)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl border border-night-700/70 bg-night-950/60 py-2.5">
              <p className="font-mono text-base font-bold tabular-nums text-white sm:text-lg">{v}</p>
              <p className="mt-0.5 text-[10px] uppercase tracking-wider text-slate-500">{k}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
