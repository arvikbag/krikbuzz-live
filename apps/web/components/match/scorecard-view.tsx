import type { ScorecardInnings } from "@/lib/types";
import { Card, CardHeader, Skeleton, EmptyState } from "@/components/ui";
import { fmt2 } from "@/lib/utils";

export function ScorecardView({ innings, loading }: { innings?: ScorecardInnings[]; loading: boolean }) {
  if (loading) return <Skeleton className="h-96 w-full" />;
  if (!innings || innings.length === 0) return <EmptyState title="Scorecard not available yet" description="It appears once the first delivery is bowled." />;

  return (
    <div className="space-y-6">
      {innings.map((inn) => {
        const nameOf = new Map<string, string>();
        inn.batters.forEach((b) => nameOf.set(b.player.id, b.player.name));
        inn.bowlers.forEach((b) => nameOf.set(b.player.id, b.player.name));
        return (
          <Card key={inn.inningsNumber}>
            <CardHeader
              title={`${inn.battingTeam.name} — ${inn.runs}/${inn.wickets}`}
              subtitle={`${inn.overs} overs${inn.completed ? " · innings complete" : " · in progress"}`}
            />
            <div className="overflow-x-auto px-4 py-3">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2 text-left font-medium">Batter</th>
                    <th className="py-2 text-left font-medium">Dismissal</th>
                    <th className="py-2 text-right font-medium">R</th>
                    <th className="py-2 text-right font-medium">B</th>
                    <th className="py-2 text-right font-medium">4s</th>
                    <th className="py-2 text-right font-medium">6s</th>
                    <th className="py-2 text-right font-medium">SR</th>
                  </tr>
                </thead>
                <tbody>
                  {inn.batters.map((b) => (
                    <tr key={b.player.id} className="border-t border-night-700">
                      <td className="py-2 font-medium text-slate-100">{b.player.name}</td>
                      <td className="py-2 text-xs text-slate-400">{b.out ? b.dismissal ?? "out" : b.balls > 0 ? "not out" : "yet to bat"}</td>
                      <td className="py-2 text-right font-mono font-semibold text-white">{b.runs}</td>
                      <td className="py-2 text-right font-mono text-slate-300">{b.balls}</td>
                      <td className="py-2 text-right font-mono text-boundary">{b.fours}</td>
                      <td className="py-2 text-right font-mono text-six">{b.sixes}</td>
                      <td className="py-2 text-right font-mono text-slate-300">{fmt2(b.strikeRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto border-t border-night-700 px-4 py-3">
              <table className="w-full min-w-[480px] text-sm">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2 text-left font-medium">Bowler</th>
                    <th className="py-2 text-right font-medium">O</th>
                    <th className="py-2 text-right font-medium">M</th>
                    <th className="py-2 text-right font-medium">R</th>
                    <th className="py-2 text-right font-medium">W</th>
                    <th className="py-2 text-right font-medium">Econ</th>
                  </tr>
                </thead>
                <tbody>
                  {inn.bowlers.map((b) => (
                    <tr key={b.player.id} className="border-t border-night-700">
                      <td className="py-2 font-medium text-slate-100">{b.player.name}</td>
                      <td className="py-2 text-right font-mono text-slate-300">{b.overs}</td>
                      <td className="py-2 text-right font-mono text-slate-300">{b.maidens}</td>
                      <td className="py-2 text-right font-mono text-slate-300">{b.runs}</td>
                      <td className="py-2 text-right font-mono font-semibold text-wicket">{b.wickets}</td>
                      <td className="py-2 text-right font-mono text-slate-300">{fmt2(b.economy)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {inn.fallOfWickets.length > 0 && (
              <div className="border-t border-night-700 px-4 py-3 text-sm">
                <p className="mb-2 text-[11px] uppercase tracking-wider text-slate-500">Fall of wickets</p>
                <ul className="flex flex-wrap gap-2">
                  {inn.fallOfWickets.map((w, i) => (
                    <li key={w.id} className="rounded-lg bg-night-900 px-2.5 py-1.5 text-xs text-slate-300">
                      <span className="font-mono font-semibold text-white">
                        {i + 1}-{w.scoreAtFall}
                      </span>{" "}
                      <span className="text-slate-400">({nameOf.get(w.batterOutId) ?? "batter"}, {w.overNumber} ov)</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
