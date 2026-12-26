import Link from "next/link";

/** Original Krikbuzz Live mark: a stitched ball ring with a live pulse. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-live" aria-label="Krikbuzz Live home">
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
        <circle cx="16" cy="16" r="14" fill="#b91c3c" />
        <path d="M6 16c4-3 16-3 20 0M6 16c4 3 16 3 20 0" fill="none" stroke="#fde7ea" strokeWidth="1.2" strokeDasharray="2 2" />
        <circle cx="16" cy="16" r="5.5" fill="none" stroke="#22e07a" strokeWidth="2" />
        <circle cx="16" cy="16" r="1.6" fill="#22e07a" />
      </svg>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-[15px] font-extrabold tracking-tight text-white">KRIKBUZZ</span>
          <span className="text-[10px] font-bold tracking-[0.28em] text-live">LIVE</span>
        </span>
      )}
    </Link>
  );
}
