import type { Metadata } from "next";
import type { ReactNode } from "react";
import { KickTimer } from "@/app/dashboard/kick-timer";
import { Sidebar } from "@/app/dashboard/sidebar";
import { signOut } from "@/app/login/actions";
import { BotBar } from "@/components/bot-bar";

export const metadata: Metadata = { title: "Dashboard | PingBack" };

// This shell holds no private data. Pages load theirs from API routes that check the login.
export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <KickTimer />
      <header className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-6 py-3 lg:sticky lg:top-0 lg:h-dvh lg:w-56 lg:shrink-0 lg:flex-col lg:flex-nowrap lg:items-stretch lg:gap-4 lg:border-r lg:border-b-0 lg:px-3 lg:py-5">
        <span className="mr-auto font-semibold lg:px-4 lg:text-lg">PingBack</span>
        <Sidebar>
          <form action={signOut}>
            <button type="submit" className="text-sm text-muted hover:underline">
              Sign out
            </button>
          </form>
        </Sidebar>
        <BotBar />
      </header>
      <main className="mx-auto w-full min-w-0 max-w-5xl flex-1 px-6 py-8">{children}</main>
    </div>
  );
}
