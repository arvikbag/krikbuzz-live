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
      <body className="pb-20 lg:pb-0">
        <Providers>
          <SiteHeader />
          <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
          <MobileNav />
        </Providers>
      </body>
    </html>
  );
}
