"use client";

import Link from "next/link";
import { MessageCircle, ShieldCheck, Gauge } from "lucide-react";
import { useMatches } from "@/lib/queries";
import { Card, CardHeader, Skeleton, EmptyState, LiveBadge, Button } from "@/components/ui";
import { useAppStore } from "@/lib/store";

export default function FanZonePage() {
  const matches = useMatches();
  const user = useAppStore((s) => s.user);
  const rooms = (matches.data ?? []).filter((m) => m.status !== "COMPLETED");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">Fan Zone</h1>
        <p className="mt-1 text-sm text-slate-400">Every match has its own live chat room. Join the conversation as it happens.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="space-y-3" aria-label="Chat rooms">
          {matches.isLoading && <Skeleton className="h-32 w-full" />}
          {!matches.isLoading && rooms.length === 0 && <EmptyState title="No open chat rooms" description="Rooms open for live and upcoming matches." />}
          {rooms.map((m) => (
            <Card key={m.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {m.status === "LIVE" ? <LiveBadge /> : <span className="text-xs uppercase tracking-wider text-slate-400">Upcoming</span>}
                </div>
                <p className="mt-1 truncate text-base font-semibold text-white">
                  {m.teamA.name} vs {m.teamB.name}
                </p>
                <p className="text-xs text-slate-400">{m.venue ?? "Venue TBC"}</p>
              </div>
              <Link href={`/matches/${m.id}#chat`}>
                <Button>
                  <MessageCircle className="h-4 w-4" /> Open chat
                </Button>
              </Link>
            </Card>
          ))}
        </section>

        <aside className="space-y-4">
          <Card>
            <CardHeader title="Chat guidelines" />
            <ul className="space-y-3 px-4 py-4 text-sm text-slate-300">
              <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-live" /> Be respectful. Harassment, threats and spam are held for review.</li>
              <li className="flex gap-2"><Gauge className="mt-0.5 h-4 w-4 shrink-0 text-pitch" /> Messages are rate-limited to keep the room readable.</li>
              <li className="flex gap-2"><MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-boundary" /> Only approved messages are shown to everyone.</li>
            </ul>
          </Card>
          {!user && (
            <p className="rounded-2xl border border-night-700 bg-night-800 p-4 text-sm text-slate-300">
              <Link href="/login" className="font-semibold text-live hover:underline">Sign in</Link> to post in chat rooms.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
