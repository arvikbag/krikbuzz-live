import * as React from "react";
import { cn } from "@/lib/utils";

/* Original Krikbuzz design-system primitives (shadcn-style API, no proprietary assets). */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "outline";

export const Button = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: "sm" | "md" | "lg" }
>(({ className, variant = "primary", size = "md", ...props }, ref) => {
  const variants: Record<ButtonVariant, string> = {
    primary: "bg-live text-night-950 hover:bg-[#3cf08f] font-semibold shadow-[0_0_20px_-6px_rgba(34,224,122,0.55)]",
    secondary: "bg-night-700/90 text-slate-100 hover:bg-night-600 border border-night-600",
    ghost: "text-slate-300 hover:bg-night-700/80 hover:text-white",
    danger: "bg-wicket/90 text-white hover:bg-wicket",
    outline: "border border-night-600 bg-night-900/40 text-slate-200 hover:border-night-500 hover:bg-night-700/70",
  };
  const sizes = { sm: "h-8 px-3 text-xs", md: "h-10 px-4 text-sm", lg: "h-12 px-6 text-base" };
  return (
    <button
      ref={ref}
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-live disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
});
Button.displayName = "Button";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-night-700/90 bg-gradient-to-b from-night-800/95 to-night-900/95 shadow-card backdrop-blur-sm",
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({ title, action, subtitle }: { title: React.ReactNode; action?: React.ReactNode; subtitle?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-night-700 px-4 py-3">
      <div className="min-w-0">
        <h2 className="truncate text-sm font-semibold tracking-wide text-slate-100">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

type BadgeTone = "live" | "neutral" | "amber" | "sky" | "red" | "purple";
export function Badge({ tone = "neutral", className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  const tones: Record<BadgeTone, string> = {
    live: "bg-live/15 text-live border-live/30",
    neutral: "bg-night-700 text-slate-300 border-night-600",
    amber: "bg-pitch/15 text-pitch border-pitch/30",
    sky: "bg-boundary/15 text-boundary border-boundary/30",
    red: "bg-wicket/15 text-wicket border-wicket/30",
    purple: "bg-six/15 text-six border-six/30",
  };
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider", tones[tone], className)}
      {...props}
    />
  );
}

export function LiveBadge() {
  return (
    <Badge tone="live">
      <span className="live-dot h-1.5 w-1.5 rounded-full bg-live" aria-hidden />
      Live
    </Badge>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-night-700/80", className)} aria-hidden />;
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-night-600 px-6 py-10 text-center">
      <p className="text-sm font-semibold text-slate-200">{title}</p>
      {description && <p className="max-w-sm text-xs text-slate-400">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-wicket/30 bg-wicket/5 px-6 py-8 text-center">
      <p className="text-sm text-red-200">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: string }[];
}) {
  return (
    <div role="tablist" className="kbl-scroll flex gap-1 overflow-x-auto border-b border-night-700">
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={cn(
            "whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
            value === it.value ? "border-live text-white" : "border-transparent text-slate-400 hover:text-slate-200"
          )}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

export const inputClass =
  "h-10 w-full rounded-xl border border-night-600 bg-night-900 px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-live focus:outline-none focus:ring-2 focus:ring-live/30";

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs text-red-300">{message}</p>;
}
