"use client";

import { useEffect, useRef, useState, FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Send, Sparkles, Database, Info } from "lucide-react";
import { apiPost, ApiClientError } from "@/lib/api";
import type { AskAnswer } from "@/lib/types";
import { Button, Badge, EmptyState } from "@/components/ui";
import { cn } from "@/lib/utils";

const SUGGESTIONS = [
  "Who is batting right now?",
  "What is the current score?",
  "Who scored the most runs?",
  "How many runs are needed to win?",
  "What is the current run rate?",
  "How many overs are remaining?",
  "Who is the current bowler?",
  "What happened in the last over?",
  "What is the current partnership?",
  "Which team has the advantage?",
];

interface Turn {
  id: number;
  question: string;
  answer?: AskAnswer;
  error?: string;
}

/** Ask the Match: answers come from verified backend context; the UI labels facts vs. opinion. */
export function AskPanel({ matchId, matchLabel }: { matchId: string; matchLabel: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const nextId = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);

  const ask = useMutation({
    mutationFn: (question: string) => apiPost<AskAnswer>(`/matches/${matchId}/ask`, { question }),
    onSuccess: (answer, question) => {
      setTurns((t) => t.map((x) => (x.question === question && !x.answer && !x.error ? { ...x, answer } : x)));
    },
    onError: (err, question) => {
      const msg = err instanceof ApiClientError && err.status === 429 ? "You're asking too fast. Wait a moment and try again." : "The assistant could not answer right now. Please try again.";
      setTurns((t) => t.map((x) => (x.question === question && !x.answer ? { ...x, error: msg } : x)));
    },
  });

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, ask.isPending]);

  const submit = (q: string) => {
    const question = q.trim();
    if (!question || ask.isPending) return;
    setTurns((t) => [...t, { id: nextId.current++, question }]);
    setInput("");
    ask.mutate(question);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit(input);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
      <section className="flex min-h-[560px] flex-col rounded-2xl border border-night-700 bg-night-800">
        <header className="flex items-center justify-between gap-3 border-b border-night-700 px-4 py-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-live" aria-hidden />
            <h2 className="text-sm font-semibold text-slate-100">Ask the Match</h2>
          </div>
          <Badge tone="sky">
            <Database className="h-3 w-3" aria-hidden /> Context: {matchLabel}
          </Badge>
        </header>

        <div className="kbl-scroll flex-1 space-y-5 overflow-y-auto px-4 py-4" aria-live="polite">
          {turns.length === 0 && (
            <EmptyState
              title="Ask anything about this match"
              description="Answers are built from the live scorecard and deliveries. If the data isn't there, the assistant says so."
            />
          )}
          {turns.map((t) => (
            <div key={t.id} className="space-y-2">
              <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-night-600 px-4 py-2.5 text-sm text-slate-100">{t.question}</div>
              {!t.answer && !t.error && (
                <div className="flex max-w-[85%] items-center gap-2 rounded-2xl rounded-bl-md border border-night-700 bg-night-900 px-4 py-2.5 text-sm text-slate-400" role="status">
                  <span className="flex gap-1" aria-hidden>
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.3s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.15s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" />
                  </span>
                  Checking the match data…
                </div>
              )}
              {t.answer && (
                <div className="max-w-[85%] rounded-2xl rounded-bl-md border border-night-700 bg-night-900 px-4 py-2.5">
                  <p className="text-sm leading-relaxed text-slate-100">{t.answer.answer}</p>
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
                    <Info className="h-3 w-3" aria-hidden />
                    {t.answer.source === "DETERMINISTIC" ? "Computed from verified match statistics" : "Answered from verified match context"}
                  </p>
                </div>
              )}
              {t.error && <div className="max-w-[85%] rounded-2xl border border-wicket/30 bg-wicket/10 px-4 py-2.5 text-sm text-red-200">{t.error}</div>}
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <form onSubmit={onSubmit} className="flex gap-2 border-t border-night-700 p-3">
          <label htmlFor="ask-input" className="sr-only">Your question</label>
          <input
            id="ask-input"
            value={input}
            maxLength={500}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g. What is the required run rate?"
            className="h-11 flex-1 rounded-xl border border-night-600 bg-night-900 px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-live focus:outline-none"
          />
          <Button type="submit" disabled={!input.trim() || ask.isPending} aria-label="Send question">
            <Send className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">Ask</span>
          </Button>
        </form>
      </section>

      <aside className="space-y-4">
        <div className="rounded-2xl border border-night-700 bg-night-800 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Suggested questions</h3>
          <div className="mt-3 flex flex-col gap-2">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => submit(s)}
                disabled={ask.isPending}
                className={cn("rounded-xl border border-night-600 px-3 py-2 text-left text-sm text-slate-300 hover:border-live/50 hover:text-white disabled:opacity-50")}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="rounded-2xl border border-night-700 bg-night-800 p-4 text-xs leading-relaxed text-slate-400">
          <p className="font-semibold text-slate-200">How answers are produced</p>
          <p className="mt-2">Scores, overs, batters and bowlers are read from the database by the backend. Numbers are calculated deterministically, not guessed by a language model.</p>
          <p className="mt-2">Predictions and opinions are labelled separately and never presented as match facts.</p>
        </div>
      </aside>
    </div>
  );
}
