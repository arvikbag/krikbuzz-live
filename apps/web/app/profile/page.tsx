"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import { useMyPredictions } from "@/lib/queries";
import { apiGet, apiPost } from "@/lib/api";
import { setAccessToken } from "@/lib/auth-token";
import { refreshSocketAuth } from "@/lib/socket";
import { Card, CardHeader, Button, Skeleton, EmptyState, Badge, ErrorState } from "@/components/ui";
import { fmtDate } from "@/lib/utils";

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export default function ProfilePage() {
  const router = useRouter();
  const user = useAppStore((s) => s.user);
  const authReady = useAppStore((s) => s.authReady);
  const setUser = useAppStore((s) => s.setUser);
  const mine = useMyPredictions(!!user);
  const notes = useQuery({
    queryKey: ["notifications"],
    queryFn: () => apiGet<Notification[]>("/users/me/notifications"),
    enabled: !!user,
  });

  if (!authReady) return <Skeleton className="h-96 w-full" />;

  if (!user) {
    return (
      <EmptyState
        title="You're not signed in"
        description="Sign in to see your profile, prediction history and notifications."
        action={<Link href="/login?next=/profile" className="text-sm font-semibold text-live hover:underline">Sign in</Link>}
      />
    );
  }

  const logout = async () => {
    try {
      await apiPost("/auth/logout");
    } catch {
      /* local session is cleared regardless */
    }
    setAccessToken(null);
    setUser(null);
    refreshSocketAuth();
    router.push("/");
    router.refresh();
  };

  const correct = (mine.data ?? []).filter((p) => p.question.result && p.answer === p.question.result.correctAnswer).length;
  const settled = (mine.data ?? []).filter((p) => p.question.result).length;
  const points = (mine.data ?? []).reduce((a, p) => a + (p.pointsAwarded ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-live/20 text-xl font-extrabold text-live">
            {user.username.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">{user.username}</h1>
            <p className="text-sm text-slate-400">{user.email}</p>
            <div className="mt-1 flex gap-2">
              <Badge tone={user.role === "ADMIN" ? "amber" : "neutral"}>{user.role === "ADMIN" ? "Admin" : "Registered fan"}</Badge>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          {user.role === "ADMIN" && (
            <Link href="/admin">
              <Button variant="secondary">Admin dashboard</Button>
            </Link>
          )}
          <Button variant="outline" onClick={logout}>Sign out</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Predictions" value={String(mine.data?.length ?? 0)} />
        <Stat label="Settled" value={String(settled)} />
        <Stat label="Correct" value={String(correct)} />
        <Stat label="Points" value={String(points)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title="Prediction history" />
          <div className="space-y-2 px-4 py-3">
            {mine.isLoading && <Skeleton className="h-32 w-full" />}
            {mine.isError && <ErrorState message="History could not be loaded." onRetry={() => mine.refetch()} />}
            {mine.data?.length === 0 && <EmptyState title="No predictions yet" description="Lock in an answer on any open match." />}
            {mine.data?.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl bg-night-900 px-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="truncate text-slate-200">{p.question.question}</p>
                  <p className="text-xs text-slate-500">
                    {p.question.match.teamA.shortName} v {p.question.match.teamB.shortName} · your answer: <span className="text-slate-300">{p.answer}</span>
                  </p>
                </div>
                <span className="shrink-0 font-mono text-white">{p.pointsAwarded ?? "—"}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card id="notifications">
          <CardHeader title="Notifications" subtitle="Wickets, results and important events" />
          <div className="space-y-2 px-4 py-3">
            {notes.isLoading && <Skeleton className="h-24 w-full" />}
            {notes.data?.length === 0 && <p className="text-sm text-slate-400">You're all caught up.</p>}
            {notes.data?.map((n) => (
              <div key={n.id} className="rounded-xl bg-night-900 px-3 py-2.5">
                <p className="text-sm font-semibold text-slate-100">{n.title}</p>
                <p className="text-xs text-slate-400">{n.body}</p>
                <p className="mt-1 text-[11px] text-slate-500">{fmtDate(n.createdAt)}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-night-700 bg-night-800 p-4">
      <p className="font-mono text-xl font-bold text-white">{value}</p>
      <p className="mt-1 text-[11px] uppercase tracking-wider text-slate-500">{label}</p>
    </div>
  );
}
