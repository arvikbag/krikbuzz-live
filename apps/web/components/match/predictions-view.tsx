"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardHeader, Button, Skeleton, EmptyState, ErrorState, Badge } from "@/components/ui";
import { useAiPrediction, useQuestions, useMatchLeaderboard, useMyPredictions } from "@/lib/queries";
import { apiPost, ApiClientError } from "@/lib/api";
import { useAppStore } from "@/lib/store";
import { pct, fmt2 } from "@/lib/utils";
import type { QuestionOption } from "@/lib/types";

export function PredictionsView({ matchId }: { matchId: string }) {
  const user = useAppStore((s) => s.user);
  const questions = useQuestions(matchId);
  const ai = useAiPrediction(matchId);
  const board = useMatchLeaderboard(matchId);
  // The server is the source of truth for which questions this user already answered.
  const mine = useMyPredictions(!!user);
  const myAnswers = new Map(
    (mine.data ?? []).filter((p) => p.question.match.id === matchId).map((p) => [p.question.id, p.answer] as const)
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
      <div className="space-y-4">
        <Card>
          <CardHeader title="Your predictions" subtitle="Locked once a question closes. One answer per question." />
          <div className="space-y-3 p-4">
            {!user && (
              <div className="rounded-xl border border-pitch/30 bg-pitch/10 p-3 text-sm text-amber-100">
                <Link href="/login" className="font-semibold underline">Sign in</Link> to make predictions and earn points.
              </div>
            )}
            {questions.isLoading && <Skeleton className="h-40 w-full" />}
            {questions.isError && <ErrorState message="Could not load prediction questions." onRetry={() => questions.refetch()} />}
            {questions.data?.length === 0 && <EmptyState title="No questions yet" description="Prediction questions appear when a match is scheduled." />}
            {questions.data?.map((q) => (
              <QuestionCard key={q.id} q={q} matchId={matchId} canAnswer={!!user} myAnswer={myAnswers.get(q.id)} />
            ))}
          </div>
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader title="Win probability" subtitle="Model estimate from current match state — not a guarantee" />
          <div className="space-y-4 p-4">
            {ai.isLoading && <Skeleton className="h-32 w-full" />}
            {ai.isError && <ErrorState message="Prediction model unavailable right now." onRetry={() => ai.refetch()} />}
            {ai.data && (
              <>
                <ProbabilityBar a={ai.data.teamA} b={ai.data.teamB} />
                <div className="grid grid-cols-3 gap-2 text-center">
                  <Mini label="Projected total" value={String(ai.data.projectedScore)} />
                  <Mini label="Confidence" value={pct(ai.data.confidence)} />
                  <Mini label="Model" value={ai.data.modelVersion} />
                </div>
                <div>
                  <p className="mb-2 text-[11px] uppercase tracking-wider text-slate-500">Key factors</p>
                  <ul className="list-inside list-disc space-y-1 text-sm text-slate-300">
                    {ai.data.factors.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </div>
                <p className="text-[11px] text-slate-500">Computed {new Date(ai.data.computedAt).toLocaleTimeString("en-IN")} · refreshes after every ball</p>
              </>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Match leaderboard" subtitle="Points from this match's scored questions" />
          <div className="px-4 py-3">
            {board.isLoading && <Skeleton className="h-24 w-full" />}
            {board.data && board.data.length === 0 && <p className="text-sm text-slate-400">No scored predictions yet.</p>}
            {board.data && board.data.length > 0 && (
              <ol className="space-y-1.5 text-sm">
                {board.data.slice(0, 10).map((r) => (
                  <li key={r.userId} className="flex justify-between rounded-lg bg-night-900 px-3 py-2">
                    <span>
                      <span className="mr-2 font-mono text-slate-500">#{r.rank}</span>
                      <span className="text-slate-100">{r.username}</span>
                    </span>
                    <span className="font-mono font-semibold text-live">{r.points} pts</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

function ProbabilityBar({ a, b }: { a: { shortName: string; prob: number }; b: { shortName: string; prob: number } }) {
  const pa = Math.round(a.prob * 100);
  return (
    <div>
      <div className="flex justify-between text-sm font-semibold">
        <span className="text-slate-100">
          {a.shortName} <span className="font-mono text-live">{pct(a.prob)}</span>
        </span>
        <span className="text-slate-100">
          <span className="font-mono text-pitch">{pct(b.prob)}</span> {b.shortName}
        </span>
      </div>
      <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-night-700" role="img" aria-label={`${a.shortName} ${pa}%, ${b.shortName} ${100 - pa}%`}>
        <div className="h-full bg-live transition-all duration-500" style={{ width: `${pa}%` }} />
        <div className="h-full bg-pitch transition-all duration-500" style={{ width: `${100 - pa}%` }} />
      </div>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-night-900 p-2.5">
      <p className="font-mono text-sm font-semibold text-white">{value}</p>
      <p className="mt-0.5 text-[10px] uppercase tracking-wider text-slate-500">{label}</p>
    </div>
  );
}

function QuestionCard({ q, matchId, canAnswer, myAnswer }: { q: QuestionOption; matchId: string; canAnswer: boolean; myAnswer?: string }) {
  const queryClient = useQueryClient();
  const [choice, setChoice] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  // Locked when the question closed or this user already answered (one answer per question).
  const locked = q.status !== "OPEN" || !!myAnswer;
  const shown = myAnswer ?? choice;

  const submit = async () => {
    if (!choice) return;
    setSubmitting(true);
    setMessage(null);
    try {
      await apiPost(`/matches/${matchId}/predictions`, { questionId: q.id, answer: choice });
      setMessage({ tone: "ok", text: "Prediction saved. It is locked for this question." });
      queryClient.invalidateQueries({ queryKey: ["predictions", matchId] });
      queryClient.invalidateQueries({ queryKey: ["my-predictions"] });
    } catch (err) {
      const e = err as ApiClientError;
      setMessage({
        tone: "err",
        text: e.status === 409 ? "You already predicted this question." : e.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl border border-night-700 bg-night-900 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-100">{q.question}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {q.points} pts · {q._count.predictions} predictions
          </p>
        </div>
        {locked ? <Badge tone="red">Locked</Badge> : <Badge tone="live">Open</Badge>}
      </div>

      {q.result ? (
        <p className="mt-3 text-sm text-slate-300">
          Correct answer: <span className="font-semibold text-live">{q.result.correctAnswer}</span>
        </p>
      ) : (
        <fieldset className="mt-3 grid gap-2 sm:grid-cols-2" disabled={locked || !canAnswer || submitting}>
          <legend className="sr-only">{q.question}</legend>
          {q.options.map((opt) => (
            <label
              key={opt}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                shown === opt ? "border-live bg-live/10 text-white" : "border-night-600 text-slate-300 hover:border-night-500"
              } ${locked || !canAnswer ? "cursor-not-allowed opacity-60" : ""}`}
            >
              <input type="radio" name={`q-${q.id}`} value={opt} checked={shown === opt} onChange={() => setChoice(opt)} className="accent-[#22e07a]" />
              {opt}
            </label>
          ))}
        </fieldset>
      )}

      {myAnswer && !q.result && (
        <p className="mt-2 text-xs text-slate-300">Your answer: <span className="font-semibold text-white">{myAnswer}</span> (locked)</p>
      )}

      {!q.result && !locked && canAnswer && (
        <div className="mt-3 flex items-center gap-3">
          <Button size="sm" onClick={submit} disabled={!choice || submitting}>
            {submitting ? "Saving…" : "Lock in answer"}
          </Button>
          {message && <span className={`text-xs ${message.tone === "ok" ? "text-live" : "text-red-300"}`}>{message.text}</span>}
        </div>
      )}
      {message && (locked || q.result) && <p className="mt-2 text-xs text-red-300">{message.text}</p>}
    </div>
  );
}

export { fmt2 };
