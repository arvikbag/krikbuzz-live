"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useRef, useEffect, FormEvent } from "react";
import { Search, Bell, LogOut, User as UserIcon, Shield, ChevronDown, LogIn } from "lucide-react";
import { Logo } from "./logo";
import { ConnectionBadge } from "./connection-badge";
import { useAppStore } from "@/lib/store";
import { apiPost } from "@/lib/api";
import { setAccessToken } from "@/lib/auth-token";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils";

export const NAV_ITEMS = [
  { href: "/", label: "Home" },
  { href: "/matches", label: "Live Matches" },
  { href: "/predictions", label: "Predictions" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/fan-zone", label: "Fan Zone" },
  { href: "/ask", label: "Ask AI" },
  { href: "/profile", label: "Profile" },
];

export function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const user = useAppStore((s) => s.user);
  const setUser = useAppStore((s) => s.setUser);
  const [q, setQ] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    router.push(term ? `/matches?q=${encodeURIComponent(term)}` : "/matches");
  };

  const logout = async () => {
    try {
      await apiPost("/auth/logout");
    } catch {
      /* ignore: local session is cleared regardless */
    }
    setAccessToken(null);
    setUser(null);
    setMenuOpen(false);
    router.push("/");
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-40 border-b border-night-700/80 bg-night-950/90 backdrop-blur-md supports-[backdrop-filter]:bg-night-950/75">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:gap-3 sm:px-6">
        <div className="shrink-0">
          <Logo />
        </div>

        <nav aria-label="Primary" className="ml-3 hidden items-center gap-1 lg:flex xl:ml-5">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(pathname, item.href) ? "page" : undefined}
              className={cn(
                "shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors xl:px-3 xl:text-sm",
                isActive(pathname, item.href)
                  ? "border border-night-600/80 bg-night-800 text-white shadow-sm"
                  : "border border-transparent text-slate-400 hover:bg-night-800/50 hover:text-slate-100"
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <form onSubmit={onSearch} role="search" className="hidden xl:block">
            <label className="relative block">
              <span className="sr-only">Search matches</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search matches..."
                className="h-9 w-44 rounded-xl border border-night-600/90 bg-night-900/90 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 transition-colors focus:border-live focus:outline-none 2xl:w-56"
              />
            </label>
          </form>

          <div className="hidden sm:block">
            <ConnectionBadge />
          </div>

          {user ? (
            <>
              <Link
                href="/profile#notifications"
                className="relative shrink-0 rounded-xl p-2 text-slate-300 hover:bg-night-700"
                aria-label="Notifications"
              >
                <Bell className="h-5 w-5" />
              </Link>
              <div className="relative shrink-0" ref={menuRef}>
                <button
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-2 py-1.5 hover:bg-night-700"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-live/20 text-sm font-bold text-live">
                    {user.username.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hidden text-sm text-slate-200 2xl:inline">{user.username}</span>
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                </button>
                {menuOpen && (
                  <div role="menu" className="absolute right-0 mt-2 w-48 overflow-hidden rounded-xl border border-night-600 bg-night-800 py-1 shadow-card">
                    <Link role="menuitem" href="/profile" onClick={() => setMenuOpen(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-slate-200 hover:bg-night-700">
                      <UserIcon className="h-4 w-4" /> My profile
                    </Link>
                    {user.role === "ADMIN" && (
                      <Link role="menuitem" href="/admin" onClick={() => setMenuOpen(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-slate-200 hover:bg-night-700">
                        <Shield className="h-4 w-4" /> Admin
                      </Link>
                    )}
                    <button role="menuitem" onClick={logout} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-red-300 hover:bg-night-700">
                      <LogOut className="h-4 w-4" /> Sign out
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex shrink-0 items-center gap-1.5">
              <Link href="/login">
                <Button variant="ghost" size="sm">
                  <LogIn className="h-3.5 w-3.5" /> Sign in
                </Button>
              </Link>
              <Link href="/register" className="hidden sm:block">
                <Button size="sm">Join free</Button>
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
