import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { KickTimer } from "@/app/dashboard/kick-timer";
import { signOut } from "@/app/login/actions";
import { BotBar } from "@/components/bot-bar";

export const metadata: Metadata = { title: "Dashboard | PingBack" };

const links = [
  { href: "/dashboard", label: "Home" },
  { href: "/dashboard/inbox", label: "Inbox" },
  { href: "/dashboard/leads", label: "Leads" },
  { href: "/dashboard/posts", label: "Posts" },
  { href: "/dashboard/calendar", label: "Calendar" },
  { href: "/dashboard/rules", label: "Rules" },
  { href: "/dashboard/activity", label: "Activity" },
  { href: "/dashboard/analytics", label: "Analytics" },
  { href: "/dashboard/faqs", label: "FAQs" },
  { href: "/dashboard/settings", label: "Settings" },
];

// This shell holds no private data. Pages load theirs from API routes that check the login.
export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <KickTimer />
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-3">
          <span className="font-semibold">PingBack</span>
          <nav aria-label="Main" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {links.map((link) => (
              <Link key={link.href} href={link.href} className="hover:underline">
                {link.label}
              </Link>
            ))}
          </nav>
          <span className="flex-1" />
          <BotBar />
          <form action={signOut}>
            <button type="submit" className="text-sm text-muted hover:underline">
              Sign out
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8">{children}</main>
    </div>
  );
}
