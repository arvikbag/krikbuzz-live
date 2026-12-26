"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Radio, Trophy, Medal, Sparkles, UserRound } from "lucide-react";
import { isActive } from "./site-header";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/matches", label: "Live", icon: Radio },
  { href: "/predictions", label: "Predict", icon: Trophy },
  { href: "/leaderboard", label: "Board", icon: Medal },
  { href: "/ask", label: "Ask AI", icon: Sparkles },
  { href: "/profile", label: "Me", icon: UserRound },
];

/** Thumb-reachable bottom navigation for small screens. */
export function MobileNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Mobile" className="fixed inset-x-0 bottom-0 z-40 border-t border-night-700 bg-night-950/95 backdrop-blur lg:hidden">
      <ul className="mx-auto grid max-w-md grid-cols-6 pb-[env(safe-area-inset-bottom)]">
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center gap-1 whitespace-nowrap py-2.5 text-[10px] font-medium transition-colors",
                  active ? "text-live" : "text-slate-400 hover:text-slate-200"
                )}
              >
                <Icon className="h-5 w-5" aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
