import type { MatchSnapshot } from "@krikbuzz/shared";
import { Card, CardHeader } from "@/components/ui";
import { fmt2 } from "@/lib/utils";

/** Current batters and bowler from the authoritative snapshot. */
export function PlayersPanel({ snapshot }: { snapshot: MatchSnapshot }) {
  const { striker, nonStriker, bowler } = snapshot;
  const batterRow = (label: string, b: MatchSnapshot["striker"], onStrike: boolean) => (
    <tr className="border-t border-night-700">
      <td className="py-2 pr-2 text-sm">
        <span className="font-semibold text-slate-100">{b.name}</span>
        {onStrike && <span className="ml-1.5 text-live" aria-label="on strike">*</span>}
        <span className="ml-2 text-[10px] uppercase tracking-wider text-slate-500">{label}</span>
      </td>
      <td className="py-2 text-right font-mono tabular-nums text-white">{b.runs}</td>
      <td className="py-2 text-right font-mono tabular-nums text-slate-300">{b.balls}</td>
      <td className="py-2 text-right font-mono tabular-nums text-boundary">{b.fours}</td>
      <td className="py-2 text-right font-mono tabular-nums text-six">{b.sixes}</td>
      <td className="py-2 text-right font-mono tabular-nums text-slate-300">{fmt2(b.strikeRate)}</td>
    </tr>
  );

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <CardHeader title="Batting" subtitle={`${snapshot.score.battingTeam.name}`} />
        <div className="overflow-x-auto px-4 pb-2">
          <table className="w-full min-w-[320px]">
            <thead>
              <tr className="text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-2 text-left font-medium">Batter</th>
                <th className="py-2 text-right font-medium">R</th>
                <th className="py-2 text-right font-medium">B</th>
                <th className="py-2 text-right font-medium">4s</th>
                <th className="py-2 text-right font-medium">6s</th>
                <th className="py-2 text-right font-medium">SR</th>
              </tr>
            </thead>
            <tbody>
              {batterRow("striker", striker, true)}
              {batterRow("non-striker", nonStriker, false)}
            </tbody>
          </table>
        </div>
        {snapshot.partnership && (
          <p className="border-t border-night-700 px-4 py-3 text-xs text-slate-400">
            Partnership <span className="font-mono font-semibold text-slate-200">{snapshot.partnership.runs}</span> runs ·{" "}
            <span className="font-mono">{snapshot.partnership.balls}</span> balls
          </p>
        )}
      </Card>

      <Card>
        <CardHeader title="Bowling" subtitle={bowler.name} />
        <div className="grid grid-cols-5 gap-2 p-4 text-center">
          {[
            ["Overs", bowler.overs],
            ["Runs", String(bowler.runs)],
            ["Wkts", String(bowler.wickets)],
            ["Econ", fmt2(bowler.economy)],
            ["Maidens", String(bowler.maidens)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-night-900 py-3">
              <p className="font-mono text-lg font-bold tabular-nums text-white">{v}</p>
              <p className="mt-0.5 text-[10px] uppercase tracking-wider text-slate-500">{k}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
