"use client";

import { useEffect, useRef, useState, FormEvent } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardHeader, Button, Skeleton, ErrorState, EmptyState } from "@/components/ui";
import { useChat } from "@/lib/queries";
import { useAppStore } from "@/lib/store";
import { getSocket } from "@/lib/socket";
import type { ChatMessage } from "@/lib/types";
import { cn } from "@/lib/utils";

const EMOJIS = ["🏏", "🔥", "👏", "😂", "😮", "🎯", "💪", "🙌"];
const MAX = 500;

/** Fan chat for one match. Messages are persisted by the API; only approved messages are broadcast. */
export function ChatPanel({ matchId }: { matchId: string }) {
  const queryClient = useQueryClient();
  const user = useAppStore((s) => s.user);
  const connection = useAppStore((s) => s.connection);
  const chat = useChat(matchId);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const pinnedToBottom = useRef(true);

  // Append broadcast messages to the cached history (deduplicated by id).
  useEffect(() => {
    const socket = getSocket();
    const onMessage = (m: ChatMessage) => {
      if (m.matchId !== matchId) return;
      queryClient.setQueryData<{ items: ChatMessage[]; total: number }>(["chat", matchId], (prev) => {
        if (!prev) return prev;
        if (prev.items.some((x) => x.id === m.id)) return prev;
        return { ...prev, items: [...prev.items, m].slice(-200), total: prev.total + 1 };
      });
    };
    const onModeration = (e: { status: string; note?: string }) => {
      if (e.status === "FLAGGED") setNotice("Your message was sent for moderator review.");
      if (e.status === "REJECTED") setNotice(e.note ?? "Your message was held by moderation.");
    };
    socket.on("chat:message", onMessage);
    socket.on("chat:moderation", onModeration);
    return () => {
      socket.off("chat:message", onMessage);
      socket.off("chat:moderation", onModeration);
    };
  }, [matchId, queryClient]);

  // Auto-scroll when the user is already at the bottom.
  useEffect(() => {
    const el = listRef.current;
    if (el && pinnedToBottom.current) el.scrollTop = el.scrollHeight;
  }, [chat.data]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    pinnedToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
  };

  const send = (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setNotice(null);
    const socket = getSocket();
    const timer = window.setTimeout(() => {
      setSending(false);
      setNotice("No response from chat server. Check your connection.");
    }, 8000);
    socket.emit("chat:send", { matchId, body }, (res: { ok: boolean; error?: string }) => {
      window.clearTimeout(timer);
      setSending(false);
      if (res?.ok) {
        setText("");
        pinnedToBottom.current = true;
      } else {
        setNotice(res?.error ?? "Message not sent.");
      }
    });
  };

  return (
    <Card className="flex flex-col">
      <CardHeader
        title="Fan chat"
        subtitle="Real-time discussion for this match"
        action={
          <span className={cn("text-[11px] font-medium", connection === "live" ? "text-live" : "text-pitch")}>
            {connection === "live" ? "● Connected" : "● Reconnecting…"}
          </span>
        }
      />

      {chat.isLoading && (
        <div className="space-y-2 p-4">
          <Skeleton className="h-10 w-3/4" />
          <Skeleton className="h-10 w-2/3" />
        </div>
      )}
      {chat.isError && <div className="p-4"><ErrorState message="Chat history could not be loaded." onRetry={() => chat.refetch()} /></div>}

      {chat.data && (
        <ol ref={listRef} onScroll={onScroll} className="kbl-scroll h-96 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
          {chat.data.items.length === 0 && <EmptyState title="No messages yet" description="Start the conversation about this match." />}
          {chat.data.items.map((m) => (
            <li key={m.id} className="flex gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-night-600 text-xs font-bold text-slate-200">
                {m.user.username.slice(0, 2).toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="text-xs">
                  <span className="font-semibold text-slate-100">{m.user.username}</span>
                  <time className="ml-2 text-slate-500" dateTime={m.createdAt}>
                    {new Date(m.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}
                  </time>
                </p>
                <p className="break-words text-sm text-slate-200">{m.body}</p>
              </div>
            </li>
          ))}
        </ol>
      )}

      <div className="border-t border-night-700 p-3">
        {!user ? (
          <p className="text-sm text-slate-400">
            <Link href="/login" className="font-semibold text-live underline">Sign in</Link> to join the conversation.
          </p>
        ) : (
          <form onSubmit={send} className="space-y-2">
            <div className="flex flex-wrap gap-1" aria-label="Emoji">
              {EMOJIS.map((em) => (
                <button key={em} type="button" onClick={() => setText((t) => (t + em).slice(0, MAX))} className="rounded-lg px-1.5 py-0.5 text-base hover:bg-night-700" aria-label={`Insert ${em}`}>
                  {em}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <label className="sr-only" htmlFor="chat-input">Message</label>
              <input
                id="chat-input"
                value={text}
                maxLength={MAX}
                onChange={(e) => setText(e.target.value)}
                placeholder="Share your take…"
                disabled={connection !== "live"}
                className="h-10 flex-1 rounded-xl border border-night-600 bg-night-900 px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-live focus:outline-none disabled:opacity-50"
              />
              <Button type="submit" disabled={!text.trim() || sending || connection !== "live"}>
                {sending ? "Sending…" : "Send"}
              </Button>
            </div>
            <div className="flex justify-between text-[11px] text-slate-500">
              <span>{notice ?? "Messages are rate-limited and checked for abuse."}</span>
              <span className="font-mono">{text.length}/{MAX}</span>
            </div>
          </form>
        )}
      </div>
    </Card>
  );
}
