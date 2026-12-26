"use client";

import { useAppStore, type ConnectionState } from "@/lib/store";
import { cn } from "@/lib/utils";

const LABELS: Record<ConnectionState, { text: string; dot: string; tone: string }> = {
  live: { text: "Connected", dot: "bg-live", tone: "text-live" },
  connecting: { text: "Connecting", dot: "bg-pitch", tone: "text-pitch" },
  reconnecting: { text: "Reconnecting…", dot: "bg-pitch", tone: "text-pitch" },
  offline: { text: "Offline — scores may be stale", dot: "bg-wicket", tone: "text-wicket" },
};

export function ConnectionBadge({ className }: { className?: string }) {
  const connection = useAppStore((s) => s.connection);
  const info = LABELS[connection];
  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-night-600/90 bg-night-900/90 px-2.5 py-1 text-[11px] font-medium",
        info.tone,
        className
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", info.dot, connection !== "live" && "animate-pulse")} aria-hidden />
      {info.text}
    </span>
  );
}
