"use client";

import Link from "next/link";
import { Radio, Trophy, Medal, MessageCircle, Sparkles, ArrowRight, Calendar, Target } from "lucide-react";
import {
  useMatches,
  useAiPrediction,
  useScorecard,
  useCommentary,
  useQuestions,
  useGlobalLeaderboard,
} from "@/lib/queries";
import { useLiveMatchList } from "@/lib/live-matches";
import { Card, CardHeader, Skeleton, ErrorState, EmptyState, Button, LiveBadge, Badge } from "@/components/ui";
import { MatchCard } from "@/components/match/match-card";
import { TeamMark } from "@/components/match/scoreboard";
import { fmt2, pct, fmtDate } from "@/lib/utils";
import { summaryView } from "@/lib/match-view";
import type { MatchSummary } from "@/lib/types";

export default function HomePage() {
  const matches = useMatches();
  const list = matches.data ?? [];
  useLiveMatchList(list.filter((m) => m.status === "LIVE").map((m) => m.id));

  const live = list.filter((m) => m.status === "LIVE");
  const upcoming = list.filter((m) => m.status === "UPCOMING");
  const results = list.filter((m) => m.status === "COMPLETED");
  const featured = live[0] ?? list[0];
  const spotlightId = featured?.id ?? "demo";

  return (
    <div className="space-y-6">
      <Hero featured={featured} loading={matches.isLoading} error={matches.isError} onRetry={() => matches.refetch()} />

      <section aria-labelledby="live-heading" className="space-y-3">
        <SectionHead id="live-heading" icon={<Radio className="h-4 w-4 text-live" />} title="Live matches" href="/matches" />
        {matches.isLoading && <CardSkeletons />}
        {matches.isError && <ErrorState message="Could not load live matches." onRetry={() => matches.refetch()} />}
        {!matches.isLoading && !matches.isError && live.length === 0 && (
          <EmptyState title="No live matches right now" description="The demo match restarts automatically when it finishes." />
        )}
        {live.length === 1 && (
          <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
            <MatchCard m={live[0]} featured />
            <LiveCommentaryCard matchId={live[0].id} />
          </div>
        )}
        {live.length === 2 && (
          <div className="grid gap-4 md:grid-cols-2">
            {live.map((m) => (
              <MatchCard key={m.id} m={m} />
            ))}
          </div>
        )}
        {live.length >= 3 && (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {live.map((m) => (
              <MatchCard key={m.id} m={m} />
            ))}
          </div>
        )}
      </section>

      <section aria-label="Match insights and schedule" className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-5">
          <FixturesAndResultsCard upcoming={upcoming} results={results} loading={matches.isLoading} />
          <OpenPredictionsCard matchId={spotlightId} />
        </div>

        <div className="space-y-5">
          <TopPerformers matchId={spotlightId} />
          <TopBowlers matchId={spotlightId} />
        </div>

        <div className="space-y-5 md:col-span-2 lg:col-span-1">
          <AiInsights matchId={spotlightId} />
          <TopPredictorsCard />
        </div>
      </section>

      <section aria-labelledby="quick-heading" className="space-y-3">
        <SectionHead id="quick-heading" title="Quick access" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <QuickTile href="/predictions" icon={<Trophy className="h-5 w-5" />} title="Predictions" text="Call the winner and totals" />
          <QuickTile href="/leaderboard" icon={<Medal className="h-5 w-5" />} title="Leaderboard" text="Global prediction rankings" />
          <QuickTile href="/fan-zone" icon={<MessageCircle className="h-5 w-5" />} title="Fan chat" text="Talk with fans live" />
          <QuickTile href="/ask" icon={<Sparkles className="h-5 w-5" />} title="Ask the Match" text="Verified answers about the game" />
        </div>
      </section>
    </div>
  );
}

function Hero({ featured, loading, error, onRetry }: { featured?: MatchSummary; loading: boolean; error: boolean; onRetry: () => void }) {
  return (
    <section
      aria-labelledby="hero-heading"
      className="relative overflow-hidden rounded-3xl border border-night-700/90 bg-gradient-to-br from-night-800 via-night-900 to-night-950 p-5 shadow-card sm:p-7"
    >
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-live/10 blur-3xl" aria-hidden />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.05]"
        aria-hidden
        style={{ backgroundImage: "radial-gradient(circle at 1px 1px, #fff 1px, transparent 0)", backgroundSize: "20px 20px" }}
      />
      <div className="relative grid gap-6 lg:grid-cols-[1fr_auto] lg:items-center">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-live/30 bg-live/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-live">
            <span className="live-dot h-1.5 w-1.5 rounded-full bg-live" aria-hidden />
            Krikbuzz Live · Match Centre
          </span>
          <h1 id="hero-heading" className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            Every ball, <span className="bg-gradient-to-r from-live to-boundary bg-clip-text text-transparent">live.</span>
          </h1>
          <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
            Ball-by-ball scores pushed over WebSockets, AI commentary grounded in the scorecard, win probabilities and a fan chat — all in one match centre.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href={`/matches/${featured?.id ?? "demo"}`}>
              <Button size="lg">
                View Match Centre <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link href="/predictions">
              <Button size="lg" variant="outline">Make a prediction</Button>
            </Link>
          </div>
        </div>

        <div className="w-full lg:w-[390px]">
          {loading && <Skeleton className="h-44 w-full" />}
          {error && <ErrorState message="Featured match unavailable." onRetry={onRetry} />}
          {featured && !loading && <FeaturedScore m={featured} />}
        </div>
      </div>
    </section>
  );
}

function FeaturedScore({ m }: { m: MatchSummary }) {
  const s = summaryView(m);
  const live = m.status === "LIVE";
  const progress = s ? Math.min(100, Math.round(((m.oversLimit * 6 - (s.ballsLeft ?? 0)) / (m.oversLimit * 6)) * 100)) : 0;
  return (
    <Link
      href={`/matches/${m.id}`}
      className="group block rounded-2xl border border-night-600/90 bg-night-950/85 p-4 shadow-card backdrop-blur transition-all duration-150 hover:-translate-y-0.5 hover:border-live/50"
    >
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="font-semibold text-slate-200">{m.teamA.shortName} vs {m.teamB.shortName} · {m.format}</span>
        {live ? <LiveBadge /> : <span className="uppercase tracking-wider">{m.status.toLowerCase()}</span>}
      </div>
      {s ? (
        <>
          <div className="mt-3.5 flex items-center gap-3.5">
            <TeamMark shortName={s.batting?.shortName ?? "—"} color={s.batting?.color} />
            <div className="min-w-0 flex-1">
              <p className="font-mono text-3xl font-extrabold tracking-tight tabular-nums text-white">
                {s.runs}<span className="text-slate-400">/{s.wickets}</span>
              </p>
              <p className="mt-0.5 truncate text-xs text-slate-400">
                {s.batting?.name ?? ""} · <span className="font-mono text-slate-300">{s.overs} ov</span> · CRR <span className="font-mono text-live">{fmt2(s.runRate)}</span>
              </p>
            </div>
          </div>
          {s.target && (
            <p className="mt-3 rounded-lg border border-night-700/80 bg-night-900/90 px-3 py-2 text-xs text-slate-300">
              Target {s.target} · need <strong className="text-white">{Math.max(0, s.target - s.runs)}</strong> · RRR <span className="font-mono text-pitch">{fmt2(s.requiredRunRate)}</span>
            </p>
          )}
          <div className="mt-3.5">
            <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
              <span>{m.venue ?? "Live"}</span>
              <span className="font-mono text-slate-300">{progress}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-night-800" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
              <div className="h-full bg-gradient-to-r from-live to-boundary transition-all duration-500" style={{ width: `${progress}%` }} />
            </div>
          </div>
        </>
      ) : (
        <p className="mt-4 text-sm text-slate-300">{m.result ?? `Starts ${fmtDate(m.startsAt)} IST`}</p>
      )}
    </Link>
  );
}

function LiveCommentaryCard({ matchId }: { matchId: string }) {
  const commentary = useCommentary(matchId);
  const items = commentary.data?.items.slice(0, 3) ?? [];
  return (
    <Card className="flex h-full flex-col justify-between">
      <CardHeader
        title="Latest ball-by-ball"
        subtitle="Live commentary feed"
        action={
          <Link href={`/matches/${matchId}#commentary`} className="text-xs font-semibold text-live hover:underline">
            Full feed
          </Link>
        }
      />
      <div className="flex-1 px-4 py-3">
        {commentary.isLoading && <Skeleton className="h-28 w-full" />}
        {!commentary.isLoading && items.length === 0 && (
          <p className="text-sm text-slate-400">Commentary updates appear here as deliveries are bowled.</p>
        )}
        <ul className="space-y-2">
          {items.map((c) => (
            <li key={c.id} className="rounded-xl border border-night-700/70 bg-night-950/50 px-3 py-2 text-xs leading-relaxed text-slate-300">
              <p className="line-clamp-2">{c.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function FixturesAndResultsCard({
  upcoming,
  results,
  loading,
}: {
  upcoming: MatchSummary[];
  results: MatchSummary[];
  loading: boolean;
}) {
  return (
    <Card>
      <CardHeader
        title="Fixtures & results"
        subtitle="Schedule and completed matches"
        action={
          <Link href="/matches" className="text-xs font-semibold text-live hover:underline">
            See all
          </Link>
        }
      />
      <div className="space-y-3 px-4 py-3">
        {loading && <Skeleton className="h-28 w-full" />}
        {!loading && upcoming.length === 0 && results.length === 0 && (
          <p className="text-sm text-slate-400">No upcoming fixtures or recent results.</p>
        )}
        {upcoming.length > 0 && (
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Calendar className="h-3.5 w-3.5 text-boundary" /> Upcoming
            </p>
            <ul className="space-y-2">
              {upcoming.map((m) => (
                <FixtureRow key={m.id} m={m} />
              ))}
            </ul>
          </div>
        )}
        {results.length > 0 ? (
          <div className="space-y-2 border-t border-night-700/80 pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Recent results</p>
            <ul className="space-y-2">
              {results.slice(0, 2).map((m) => (
                <li key={m.id}>
                  <Link href={`/matches/${m.id}`} className="block rounded-xl border border-night-700/80 bg-night-950/50 p-2.5 hover:border-night-600">
                    <p className="text-xs font-semibold text-slate-100">{m.teamA.shortName} vs {m.teamB.shortName}</p>
                    <p className="mt-0.5 text-xs font-medium text-live">{m.result ?? "Result pending"}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          !loading && (
            <p className="border-t border-night-700/80 pt-2.5 text-xs text-slate-500">
              Completed match results appear here automatically when a match finishes.
            </p>
          )
        )}
      </div>
    </Card>
  );
}

function OpenPredictionsCard({ matchId }: { matchId: string }) {
  const qs = useQuestions(matchId);
  const items = qs.data?.slice(0, 3) ?? [];
  return (
    <Card>
      <CardHeader
        title="Open predictions"
        subtitle="Call match outcomes to score points"
        action={
          <Link href="/predictions" className="text-xs font-semibold text-live hover:underline">
            Play
          </Link>
        }
      />
      <div className="px-4 py-3">
        {qs.isLoading && <Skeleton className="h-24 w-full" />}
        {!qs.isLoading && items.length === 0 && (
          <p className="text-sm text-slate-400">Prediction questions open when a match goes live.</p>
        )}
        <ul className="space-y-2">
          {items.map((q) => (
            <li key={q.id}>
              <Link
                href="/predictions"
                className="flex items-center justify-between gap-2 rounded-xl border border-night-700/70 bg-night-950/50 px-3 py-2 text-xs transition-colors hover:border-live/40"
              >
                <span className="line-clamp-1 font-medium text-slate-200">{q.question}</span>
                <Badge tone={q.status === "OPEN" ? "live" : "neutral"} className="shrink-0">
                  +{q.points} pts
                </Badge>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function TopPerformers({ matchId }: { matchId: string }) {
  const sc = useScorecard(matchId);
  const batters = (sc.data?.[sc.data.length - 1]?.batters ?? [])
    .filter((b) => b.balls > 0)
    .sort((a, b) => b.runs - a.runs)
    .slice(0, 3);
  return (
    <Card>
      <CardHeader title="Top performers" subtitle="Highest run-scorers, current innings" />
      <div className="px-4 py-3">
        {sc.isLoading && <Skeleton className="h-24 w-full" />}
        {!sc.isLoading && batters.length === 0 && <p className="text-sm text-slate-400">Performers appear after the first ball.</p>}
        <ol className="space-y-2">
          {batters.map((b, i) => (
            <li key={b.player.id} className="flex items-center justify-between rounded-xl border border-night-700/70 bg-night-950/50 px-3 py-2 text-sm">
              <div className="min-w-0">
                <span className="truncate font-medium text-slate-100">
                  <span className={`mr-2 font-mono text-xs ${i === 0 ? "text-live" : "text-slate-500"}`}>{i + 1}</span>
                  {b.player.name}
                </span>
                <p className="pl-4 text-[11px] text-slate-500">
                  {b.fours}×4 · {b.sixes}×6 · SR {Math.round(b.strikeRate)}
                </p>
              </div>
              <span className="shrink-0 font-mono font-bold text-white">
                {b.runs} <span className="text-xs font-normal text-slate-400">({b.balls})</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </Card>
  );
}

function TopBowlers({ matchId }: { matchId: string }) {
  const sc = useScorecard(matchId);
  const bowlers = (sc.data?.[sc.data.length - 1]?.bowlers ?? [])
    .filter((b) => b.balls > 0)
    .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)
    .slice(0, 3);
  return (
    <Card>
      <CardHeader
        title="Bowling leaders"
        subtitle="Current innings spells"
        action={
          <Link href={`/matches/${matchId}#scorecard`} className="text-xs font-semibold text-live hover:underline">
            Scorecard
          </Link>
        }
      />
      <div className="px-4 py-3">
        {sc.isLoading && <Skeleton className="h-24 w-full" />}
        {!sc.isLoading && bowlers.length === 0 && <p className="text-sm text-slate-400">Bowling spells appear after the first over.</p>}
        <ol className="space-y-2">
          {bowlers.map((b, i) => (
            <li key={b.player.id} className="flex items-center justify-between rounded-xl border border-night-700/70 bg-night-950/50 px-3 py-2 text-sm">
              <div className="min-w-0">
                <span className="truncate font-medium text-slate-100">
                  <span className={`mr-2 font-mono text-xs ${i === 0 ? "text-pitch" : "text-slate-500"}`}>{i + 1}</span>
                  {b.player.name}
                </span>
                <p className="pl-4 text-[11px] text-slate-500">
                  {b.overs} ov · Econ {fmt2(b.economy)}
                </p>
              </div>
              <span className="shrink-0 font-mono font-bold text-white">
                {b.wickets}/{b.runs}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </Card>
  );
}

function AiInsights({ matchId }: { matchId: string }) {
  const ai = useAiPrediction(matchId);
  return (
    <Card>
      <CardHeader
        title="AI insights"
        subtitle="Model estimate from live match state"
        action={<Link href={`/matches/${matchId}#predictions`} className="text-xs font-semibold text-live hover:underline">Details</Link>}
      />
      <div className="space-y-3 px-4 py-3 text-sm">
        {ai.isLoading && <Skeleton className="h-24 w-full" />}
        {ai.isError && <p className="text-slate-400">Insights are temporarily unavailable.</p>}
        {ai.data && (
          <>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-live">{ai.data.teamA.shortName} {pct(ai.data.teamA.prob)}</span>
                <span className="text-pitch">{pct(ai.data.teamB.prob)} {ai.data.teamB.shortName}</span>
              </div>
              <div className="flex h-2 overflow-hidden rounded-full bg-night-900">
                <div className="bg-live transition-all duration-500" style={{ width: pct(ai.data.teamA.prob) }} />
                <div className="bg-pitch transition-all duration-500" style={{ width: pct(ai.data.teamB.prob) }} />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-night-700/70 bg-night-950/50 px-3 py-2 text-xs">
              <span className="flex items-center gap-1.5 text-slate-400">
                <Target className="h-3.5 w-3.5 text-boundary" /> Projected ({ai.data.projectedTeam})
              </span>
              <span className="font-mono font-bold text-white">{ai.data.projectedScore}</span>
            </div>
            <ul className="list-inside list-disc space-y-1 text-xs text-slate-400">
              {ai.data.factors.slice(0, 3).map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Card>
  );
}

function TopPredictorsCard() {
  const lb = useGlobalLeaderboard();
  const rows = lb.data?.slice(0, 3) ?? [];
  return (
    <Card>
      <CardHeader
        title="Top predictors"
        subtitle="Global standings"
        action={
          <Link href="/leaderboard" className="text-xs font-semibold text-live hover:underline">
            Standings
          </Link>
        }
      />
      <div className="px-4 py-3">
        {lb.isLoading && <Skeleton className="h-24 w-full" />}
        {!lb.isLoading && rows.length === 0 && <p className="text-sm text-slate-400">No scored predictions yet.</p>}
        <ol className="space-y-2">
          {rows.map((r) => (
            <li key={r.userId} className="flex items-center justify-between rounded-xl border border-night-700/70 bg-night-950/50 px-3 py-2 text-sm">
              <div className="min-w-0">
                <span className="truncate font-medium text-slate-100">
                  <span className={`mr-2 font-mono text-xs ${r.rank === 1 ? "text-pitch" : "text-slate-500"}`}>#{r.rank}</span>
                  {r.username}
                </span>
                <p className="pl-6 text-[11px] text-slate-500">
                  {r.correctCount}/{r.totalPredictions} correct · {Math.round(r.accuracy)}%
                </p>
              </div>
              <span className="shrink-0 font-mono text-xs font-bold text-live">{r.points} pts</span>
            </li>
          ))}
        </ol>
      </div>
    </Card>
  );
}

function FixtureRow({ m }: { m: MatchSummary }) {
  return (
    <li>
      <Link
        href={`/matches/${m.id}`}
        className="flex items-center justify-between gap-3 rounded-xl border border-night-700/80 bg-night-950/50 p-2.5 transition-colors hover:border-night-600"
      >
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-slate-100 sm:text-sm">
            {m.teamA.name} <span className="text-slate-500">vs</span> {m.teamB.name}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-slate-400">
            {m.format} · {m.venue ?? "Venue TBC"}
          </p>
        </div>
        <span className="shrink-0 text-right text-[11px] text-slate-300">{fmtDate(m.startsAt)}<br /><span className="text-slate-500">IST</span></span>
      </Link>
    </li>
  );
}

function SectionHead({ id, title, icon, href }: { id: string; title: string; icon?: React.ReactNode; href?: string }) {
  return (
    <div className="flex items-center justify-between">
      <h2 id={id} className="flex items-center gap-2 text-base font-bold tracking-tight text-white">
        {icon}
        {title}
      </h2>
      {href && (
        <Link href={href} className="text-xs font-semibold text-live hover:underline">
          See all
        </Link>
      )}
    </div>
  );
}

function QuickTile({ href, icon, title, text }: { href: string; icon: React.ReactNode; title: string; text: string }) {
  return (
    <Link
      href={href}
      className="group rounded-2xl border border-night-700/90 bg-gradient-to-b from-night-800/95 to-night-900/95 p-4 shadow-card transition-all duration-150 hover:-translate-y-0.5 hover:border-live/40"
    >
      <div className="flex items-center justify-between">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-night-600/80 bg-night-800 text-live transition-colors group-hover:border-live/40 group-hover:bg-live/10">
          {icon}
        </span>
        <ArrowRight className="h-4 w-4 text-slate-600 transition-transform group-hover:translate-x-0.5 group-hover:text-live" aria-hidden />
      </div>
      <p className="mt-3 text-sm font-semibold text-white">{title}</p>
      <p className="mt-0.5 text-xs text-slate-400">{text}</p>
    </Link>
  );
}

function CardSkeletons() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Skeleton className="h-36 w-full" />
      <Skeleton className="h-36 w-full" />
    </div>
  );
}
