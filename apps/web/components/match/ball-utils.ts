import type { BallEventPayload } from "@krikbuzz/shared";

/**
 * Presentation-only classification of a stored delivery. Scores are never computed here:
 * runs/extras/wickets come from the server's delivery payload.
 */
export type BallKind = "dot" | "run" | "four" | "six" | "wicket" | "extra";

export interface BallChip {
  label: string;
  kind: BallKind;
}

export function classifyBall(b: BallEventPayload): BallChip {
  if (b.isWicket) return { label: "W", kind: "wicket" };
  const extra = b.extraType as string | null;
  if (extra === "WIDE") return { label: "WD", kind: "extra" };
  if (extra === "NO_BALL") return { label: "NB", kind: "extra" };
  if (extra === "BYE") return { label: `${b.totalRuns}b`, kind: "extra" };
  if (extra === "LEG_BYE") return { label: `${b.totalRuns}lb`, kind: "extra" };
  if (b.runsOffBat === 6) return { label: "6", kind: "six" };
  if (b.runsOffBat === 4) return { label: "4", kind: "four" };
  if (b.totalRuns === 0) return { label: "0", kind: "dot" };
  return { label: String(b.totalRuns), kind: "run" };
}

export const CHIP_STYLES: Record<BallKind, string> = {
  dot: "bg-night-700 text-slate-400 border-night-600",
  run: "bg-night-600 text-slate-100 border-night-500",
  four: "bg-boundary/20 text-boundary border-boundary/40",
  six: "bg-six/20 text-six border-six/40",
  wicket: "bg-wicket/20 text-wicket border-wicket/50",
  extra: "bg-pitch/15 text-pitch border-pitch/40",
};

export function eventLabel(b: BallEventPayload): string {
  if (b.isWicket) return b.wicketType ? `Wicket · ${b.wicketType.replace(/_/g, " ").toLowerCase()}` : "Wicket";
  const extra = b.extraType as string | null;
  if (extra === "WIDE") return "Wide";
  if (extra === "NO_BALL") return "No ball";
  if (extra === "BYE") return "Bye";
  if (extra === "LEG_BYE") return "Leg bye";
  if (b.runsOffBat === 6) return "Six";
  if (b.runsOffBat === 4) return "Four";
  if (b.totalRuns === 0) return "Dot ball";
  return `${b.totalRuns} run${b.totalRuns > 1 ? "s" : ""}`;
}
