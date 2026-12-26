"use client";

import Link from "next/link";
import { Radio, Trophy, Medal, MessageCircle, Sparkles, ArrowRight } from "lucide-react";
import { useMatches, useAiPrediction, useScorecard } from "@/lib/queries";
import { useLiveMatchList } from "@/lib/live-matches";
import { Card, CardHeader, Skeleton, ErrorState, EmptyState, Button, LiveBadge } from "@/components/ui";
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

  return (
    <div className="space-y-8">
      <Hero featured={featured} loading={matches.isLoading} error={matches.isError} onRetry={() => matches.refetch()} />

      <section aria-labelledby="live-heading" className="space-y-3">
        <SectionHead id="live-heading" icon={<Radio className="h-4 w-4 text-live" />} title="Live matches" href="/matches" />
        {matches.isLoading && <CardSkeletons />}
        {matches.isError && <ErrorState message="Could not load live matches." onRetry={() => matches.refetch()} />}
        {!matches.isLoading && !matches.isError && live.length === 0 && (
          <EmptyState title="No live matches right now" description="The demo match restarts automatically when it finishes." />
        )}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {live.map((m) => (
            <MatchCard key={m.id} m={m} />
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section aria-labelledby="upcoming-heading" className="space-y-3 lg:col-span-1">
          <SectionHead id="upcoming-heading" title="Upcoming" href="/matches" />
          {upcoming.length === 0 && !matches.isLoading && <EmptyState title="No upcoming fixtures" />}
          <ul className="space-y-2">
            {upcoming.map((m) => (
              <FixtureRow key={m.id} m={m} />
            ))}
          </ul>
        </section>

        <section aria-labelledby="results-heading" className="space-y-3 lg:col-span-1">
          <SectionHead id="results-heading" title="Recent results" href="/matches" />
          {results.length === 0 && !matches.isLoading && <EmptyState title="No completed matches yet" description="Results appear here as soon as a match finishes." />}
          <ul className="space-y-2">
            {results.map((m) => (
              <li key={m.id}>
                <Link href={`/matches/${m.id}`} className="block rounded-xl border border-night-700 bg-night-800 p-3 hover:border-night-600">
                  <p className="text-sm font-semibold text-slate-100">
                    {m.teamA.shortName} vs {m.teamB.shortName}
                  </p>
                  <p className="mt-1 text-sm font-medium text-live">{m.result ?? "Result pending"}</p>
                  <p className="mt-1 text-xs text-slate-500">{fmtDate(m.startsAt)} IST</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="featured-heading" className="space-y-3 lg:col-span-1">
          <SectionHead id="featured-heading" title="Featured" />
          <TopPerformers match={featured} />
          <AiInsights match={featured} />
        </section>
      </div>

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
    <section aria-labelledby="hero-heading" className="relative overflow-hidden rounded-3xl border border-night-700 bg-night-800 p-5 sm:p-8">
      <div className="absolute inset-0 -z-0 opacity-[0.06]" aria-hidden style={{ backgroundImage: "radial-gradient(circle at 1px 1px, #fff 1px, transparent 0)", backgroundSize: "18px 18px" }} />
      <div className="relative grid gap-6 lg:grid-cols-[1fr_auto] lg:items-center">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-live">Krikbuzz Live</p>
          <h1 id="hero-heading" className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            Every ball, live.
          </h1>
          <p className="mt-3 max-w-xl text-sm text-slate-300 sm:text-base">
            Ball-by-ball scores pushed over WebSockets, AI commentary grounded in the scorecard, win probabilities and a fan chat — all in one match centre.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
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

        <div className="w-full lg:w-[360px]">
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
  return (
    <Link href={`/matches/${m.id}`} className="block rounded-2xl border border-night-600 bg-night-900 p-4 transition-colors hover:border-live/40">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>{m.teamA.shortName} v {m.teamB.shortName}</span>
        {live ? <LiveBadge /> : <span className="uppercase tracking-wider">{m.status.toLowerCase()}</span>}
      </div>
      {s ? (
        <>
          <div className="mt-3 flex items-center gap-3">
            <TeamMark shortName={s.batting?.shortName ?? "—"} color={s.batting?.color} />
            <div>
              <p className="font-mono text-3xl font-extrabold tabular-nums text-white">
                {s.runs}/{s.wickets}
              </p>
              <p className="text-xs text-slate-400">
                {s.batting?.name ?? ""} · {s.overs} ov · CRR {fmt2(s.runRate)}
              </p>
            </div>
          </div>
          {s.target && (
            <p className="mt-3 rounded-lg bg-night-800 px-3 py-2 text-xs text-slate-300">
              Target {s.target} · need {Math.max(0, s.target - s.runs)} · RRR <span className="font-mono text-pitch">{fmt2(s.requiredRunRate)}</span>
            </p>
          )}
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-night-700" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(((m.oversLimit * 6 - (s.ballsLeft ?? 0)) / (m.oversLimit * 6)) * 100)}>
            <div className="h-full bg-live" style={{ width: `${Math.min(100, Math.round(((m.oversLimit * 6 - (s.ballsLeft ?? 0)) / (m.oversLimit * 6)) * 100))}%` }} />
          </div>
        </>
      ) : (
        <p className="mt-4 text-sm text-slate-300">{m.result ?? `Starts ${fmtDate(m.startsAt)} IST`}</p>
      )}
    </Link>
  );
}

function TopPerformers({ match }: { match?: MatchSummary }) {
  const sc = useScorecard(match?.id ?? "demo");
  const batters = (sc.data?.[sc.data.length - 1]?.batters ?? []).filter((b) => b.balls > 0).sort((a, b) => b.runs - a.runs).slice(0, 3);
  return (
    <Card>
      <CardHeader title="Top performers" subtitle="Highest run-scorers, current innings" />
      <div className="px-4 py-3">
        {sc.isLoading && <Skeleton className="h-24 w-full" />}
        {!sc.isLoading && batters.length === 0 && <p className="text-sm text-slate-400">Performers appear after the first ball.</p>}
        <ol className="space-y-2">
          {batters.map((b, i) => (
            <li key={b.player.id} className="flex items-center justify-between rounded-xl bg-night-900 px-3 py-2 text-sm">
              <span className="text-slate-200">
                <span className="mr-2 font-mono text-slate-500">{i + 1}</span>
                {b.player.name}
              </span>
              <span className="font-mono text-white">
                {b.runs} <span className="text-xs text-slate-400">({b.balls})</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </Card>
  );
}

function AiInsights({ match }: { match?: MatchSummary }) {
  const ai = useAiPrediction(match?.id ?? "demo");
  return (
    <Card>
      <CardHeader
        title="AI insights"
        subtitle="Model estimate from live match state"
        action={<Link href={`/matches/${match?.id ?? "demo"}#predictions`} className="text-xs font-semibold text-live hover:underline">Details</Link>}
      />
      <div className="space-y-3 px-4 py-3 text-sm">
        {ai.isLoading && <Skeleton className="h-20 w-full" />}
        {ai.isError && <p className="text-slate-400">Insights are temporarily unavailable.</p>}
        {ai.data && (
          <>
            <p className="text-slate-200">
              <span className="font-semibold text-live">{ai.data.teamA.shortName} {pct(ai.data.teamA.prob)}</span>
              <span className="mx-2 text-slate-600">·</span>
              <span className="font-semibold text-pitch">{pct(ai.data.teamB.prob)} {ai.data.teamB.shortName}</span>
            </p>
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

function FixtureRow({ m }: { m: MatchSummary }) {
  return (
    <li>
      <Link href={`/matches/${m.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-night-700 bg-night-800 p-3 hover:border-night-600">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-100">
            {m.teamA.name} <span className="text-slate-500">vs</span> {m.teamB.name}
          </p>
          <p className="mt-0.5 truncate text-xs text-slate-400">
            {m.format} · {m.venue ?? "Venue TBC"}
          </p>
        </div>
        <span className="shrink-0 text-right text-xs text-slate-300">{fmtDate(m.startsAt)}<br /><span className="text-slate-500">IST</span></span>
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
    <Link href={href} className="group rounded-2xl border border-night-700 bg-night-800 p-4 transition-colors hover:border-live/40">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-night-700 text-live">{icon}</span>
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
