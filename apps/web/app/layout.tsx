import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "./providers";
import { SiteHeader } from "@/components/layout/site-header";
import { MobileNav } from "@/components/layout/mobile-nav";

export const metadata: Metadata = {
  title: { default: "Krikbuzz Live — Real-time cricket match centre", template: "%s · Krikbuzz Live" },
  description: "Ball-by-ball live cricket, AI commentary, predictions, leaderboard and fan chat.",
  applicationName: "Krikbuzz Live",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#060d1a",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col pb-20 lg:pb-0">
        <Providers>
          <SiteHeader />
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
          <footer className="hidden border-t border-night-800/80 py-5 text-xs text-slate-500 lg:block">
            <div className="mx-auto flex max-w-7xl items-center justify-between px-6">
              <p>Krikbuzz Live · Real-time cricket match centre</p>
              <p className="text-slate-600">Ball-by-ball WebSockets · Live predictions · Fan chat</p>
            </div>
          </footer>
          <MobileNav />
        </Providers>
      </body>
    </html>
  );
}
