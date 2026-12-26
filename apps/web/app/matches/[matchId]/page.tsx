"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, WifiOff, RefreshCw, ChevronDown, ChevronUp } from "lucide-react";
import { useMatch, useScorecard, useCommentary, useStats } from "@/lib/queries";
import { useMatchStream } from "@/hooks/use-match-stream";
import { Card, CardHeader, Tabs, Skeleton, ErrorState, Badge, LiveBadge, Button } from "@/components/ui";
import { Scoreboard, TeamMark } from "@/components/match/scoreboard";
import { RecentBalls, BallFeed } from "@/components/match/ball-feed";
import { PlayersPanel } from "@/components/match/players-panel";
import { ScorecardView } from "@/components/match/scorecard-view";
import { StatsView } from "@/components/match/stats-view";
import { PredictionsView } from "@/components/match/predictions-view";
import { ChatPanel } from "@/components/match/chat-panel";
import { fmtDate } from "@/lib/utils";

type TabId = "live" | "scorecard" | "commentary" | "stats" | "predictions" | "chat";
const TABS: { value: TabId; label: string }[] = [
  { value: "live", label: "Live" },
  { value: "scorecard", label: "Scorecard" },
  { value: "commentary", label: "Commentary" },
  { value: "stats", label: "Statistics" },
  { value: "predictions", label: "Predictions" },
  { value: "chat", label: "Chat" },
];

export default function MatchCentrePage() {
  const params = useParams<{ matchId: string }>();
  const matchId = params.matchId;
  const queryClient = useQueryClient();
  const match = useMatch(matchId);
  const stream = useMatchStream(matchId);
  const scorecard = useScorecard(matchId);
  const commentary = useCommentary(matchId);
  const stats = useStats(matchId);
  const [tab, setTab] = useState<TabId>("live");
  const [feedExpanded, setFeedExpanded] = useState(false);

  // Tabs are deep-linkable via the URL hash (e.g. /matches/demo#chat).
  useEffect(() => {
    const syncFromHash = () => {
      const fromHash = window.location.hash.replace("#", "") as TabId;
      if (TABS.some((t) => t.value === fromHash)) setTab(fromHash);
    };
    syncFromHash();
    // Hash-only navigation does not remount the page, so listen for it explicitly.
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);
  const changeTab = (t: TabId) => {
    setTab(t);
    window.history.replaceState(null, "", `#${t}`);
  };

  // Refresh REST-derived views after every stored ball (scorecard, stats, match status).
  useEffect(() => {
    if (!stream.snapshot) return;
    queryClient.invalidateQueries({ queryKey: ["scorecard", matchId] });
    queryClient.invalidateQueries({ queryKey: ["stats", matchId] });
  }, [stream.snapshot?.seq, matchId, queryClient, stream.snapshot]);

  const commentaryByDelivery = useMemo(() => {
    const map = new Map<string, string>();
    commentary.data?.items.forEach((c) => {
      if (c.deliveryId && !map.has(c.deliveryId)) map.set(c.deliveryId, c.text);
    });
    return map;
  }, [commentary.data]);

  if (match.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }
  if (match.isError || !match.data) {
    return <ErrorState message="This match could not be found or loaded." onRetry={() => match.refetch()} />;
  }

  const m = match.data;
  const status = stream.snapshot?.status ?? m.status;
  const isLive = status === "LIVE";
  const snapshot = stream.snapshot;

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs text-slate-400">
            <Link href="/matches" className="hover:text-slate-200">Matches</Link> / {m.id}
          </p>
          <h1 className="mt-1 flex flex-wrap items-center gap-x-3 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
            <span className="flex items-center gap-2">
              <TeamMark shortName={m.teamA.shortName} color={m.teamA.color} />
              {m.teamA.name}
            </span>
            <span className="text-sm font-medium text-slate-500">vs</span>
            <span className="flex items-center gap-2">
              <TeamMark shortName={m.teamB.shortName} color={m.teamB.color} />
              {m.teamB.name}
            </span>
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            {m.format} · {m.venue ?? "Venue TBC"} · {fmtDate(m.startsAt)} IST
          </p>
          {m.tossInfo && <p className="mt-0.5 text-xs text-slate-500">{m.tossInfo}</p>}
        </div>
        <div className="flex items-center gap-2">
          {isLive && <LiveBadge />}
          {status === "COMPLETED" && <Badge tone="live">{m.result ?? "Completed"}</Badge>}
          {status === "UPCOMING" && <Badge tone="sky">Upcoming</Badge>}
        </div>
      </header>

      <StreamBanner connection={stream.connection} stale={stream.stale} isLive={isLive} onRetry={() => queryClient.invalidateQueries({ queryKey: ["match", matchId] })} />

      {snapshot ? (
        <Scoreboard snapshot={snapshot} oversLimit={m.oversLimit} status={status} />
      ) : (
        <Card className="p-5 sm:p-6">
          {status === "COMPLETED" ? (
            <p className="text-sm font-medium text-live">{m.result ?? "Match completed."}</p>
          ) : status === "UPCOMING" ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-white">Match hasn&apos;t started yet · {fmtDate(m.startsAt)} IST</p>
                <p className="mt-1 text-xs text-slate-400">
                  Live ball-by-ball scoring begins at the toss. Pre-match win probability and predictions are already open.
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button size="sm" onClick={() => changeTab("predictions")}>Predictions</Button>
                <Button size="sm" variant="outline" onClick={() => changeTab("chat")}>Fan chat</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-slate-200">Connecting to live scoring…</p>
              <Skeleton className="h-16 w-full" />
            </div>
          )}
        </Card>
      )}

      <Tabs value={tab} onChange={changeTab} items={TABS} />

      <div role="tabpanel" aria-label={TABS.find((t) => t.value === tab)?.label} className="min-h-[400px]">
        {tab === "live" && (
          <div className="grid gap-5 lg:grid-cols-[1.05fr_1fr] lg:items-stretch">
            <div className="space-y-4">
              {snapshot ? (
                <>
                  <PlayersPanel snapshot={snapshot} />
                  <Card>
                    <CardHeader title="This over" subtitle="Last deliveries (newest on the right)" />
                    <div className="px-4 py-3.5">
                      <RecentBalls balls={stream.balls} />
                    </div>
                  </Card>
                </>
              ) : status === "UPCOMING" ? (
                <Card className="p-6">
                  <p className="text-sm font-semibold text-white">Pre-match lobby</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    Playing XIs, live batting/bowling cards, and the over-by-over tracker appear here once the first delivery is bowled.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => changeTab("predictions")}>Make a prediction</Button>
                    <Button size="sm" variant="outline" onClick={() => changeTab("chat")}>Join fan chat</Button>
                  </div>
                </Card>
              ) : (
                <Skeleton className="h-72 w-full" />
              )}
            </div>
            <div className={feedExpanded ? "" : "lg:relative"}>
              <Card className={feedExpanded ? "flex flex-col" : "flex flex-col lg:absolute lg:inset-0"}>
                <CardHeader
                  title="Ball by ball"
                  subtitle={`${stream.balls.length} deliveries · ${stream.replayedCount ? `${stream.replayedCount} replayed after reconnect · ` : ""}${stream.duplicatesIgnored} duplicates ignored`}
                />
                <div className={feedExpanded ? "kbl-scroll max-h-[680px] overflow-y-auto px-4" : "kbl-scroll min-h-0 flex-1 overflow-y-auto px-4 max-h-[420px] lg:max-h-none"}>
                  <BallFeed balls={stream.balls} commentaryByDelivery={commentaryByDelivery} limit={feedExpanded ? 60 : 8} />
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-night-700/80 px-4 py-2.5">
                  <Button variant="ghost" size="sm" onClick={() => setFeedExpanded((v) => !v)}>
                    {feedExpanded ? (
                      <>
                        Show less <ChevronUp className="h-4 w-4" />
                      </>
                    ) : (
                      <>
                        See more <ChevronDown className="h-4 w-4" />
                      </>
                    )}
                  </Button>
                  <button
                    type="button"
                    onClick={() => changeTab("commentary")}
                    className="text-xs font-semibold text-live hover:underline"
                  >
                    Full commentary
                  </button>
                </div>
              </Card>
            </div>
          </div>
        )}

        {tab === "scorecard" && <ScorecardView innings={scorecard.data} loading={scorecard.isLoading} />}

        {tab === "commentary" && (
          <Card>
            <CardHeader title="Commentary" subtitle="Ball-by-ball text. Scores come from the stored delivery; text is AI-generated from it." />
            <div className="kbl-scroll max-h-[720px] overflow-y-auto px-4">
              {commentary.isLoading && <Skeleton className="my-4 h-40 w-full" />}
              {commentary.isError && <ErrorState message="Commentary could not be loaded." onRetry={() => commentary.refetch()} />}
              {commentary.data && commentary.data.items.length === 0 && <p className="py-8 text-center text-sm text-slate-400">Commentary appears with the first ball.</p>}
              <ul className="divide-y divide-night-700">
                {commentary.data?.items.map((c) => (
                  <li key={c.id} className="py-3">
                    <p className="text-sm leading-relaxed text-slate-200">{c.text}</p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {c.source === "AI" ? "AI commentary" : c.source === "FALLBACK" ? "Standard commentary" : c.source} ·{" "}
                      {new Date(c.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Kolkata" })}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
        )}

        {tab === "stats" && <StatsView stats={stats.data} scorecard={scorecard.data} loading={stats.isLoading} />}

        {tab === "predictions" && <PredictionsView matchId={matchId} />}

        {tab === "chat" && <ChatPanel matchId={matchId} />}
      </div>
    </div>
  );
}

function StreamBanner({
  connection,
  stale,
  isLive,
  onRetry,
}: {
  connection: string;
  stale: boolean;
  isLive: boolean;
  onRetry: () => void;
}) {
  if (connection === "offline") {
    return (
      <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-wicket/30 bg-wicket/10 px-4 py-2.5 text-sm text-red-100">
        <span className="flex items-center gap-2"><WifiOff className="h-4 w-4" /> You're offline. Scores shown may be stale.</span>
        <Button size="sm" variant="secondary" onClick={onRetry}><RefreshCw className="h-3.5 w-3.5" /> Refresh</Button>
      </div>
    );
  }
  if (connection === "reconnecting" || connection === "connecting") {
    return (
      <div role="status" className="flex items-center gap-2 rounded-xl border border-pitch/30 bg-pitch/10 px-4 py-2.5 text-sm text-amber-100">
        <RefreshCw className="h-4 w-4 animate-spin" aria-hidden /> Reconnecting — missed deliveries will be replayed automatically.
      </div>
    );
  }
  if (isLive && stale) {
    return (
      <div role="status" className="flex items-center gap-2 rounded-xl border border-pitch/30 bg-pitch/10 px-4 py-2.5 text-sm text-amber-100">
        <AlertTriangle className="h-4 w-4" aria-hidden /> No new deliveries for a while. The score may be stale.
      </div>
    );
  }
  return null;
}
