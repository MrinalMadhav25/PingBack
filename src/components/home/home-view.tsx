"use client";

import Link from "next/link";
import { ComingUp, LatestLeads, WaitingForYou, WeekChart } from "@/components/home/home-blocks";
import { Loading, Notice, RefreshFailed } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { usePolledData } from "@/components/use-polling";
import { api, type Json } from "@/lib/client-api";
import type { Overview } from "@/lib/services/overview";

export function HomeView() {
  const { data: overview, at, error } = usePolledData(() => api<Json<Overview>>("/api/overview"), 10_000);
  if (!overview) return error ? <Notice tone="error">{error}</Notice> : <Loading />;

  const { waitingChats, warnings } = overview;
  const counts = [
    { label: "Need you", value: waitingChats, href: "/dashboard/inbox", isUrgent: waitingChats > 0 },
    { label: "Chats", value: overview.chats, href: "/dashboard/inbox" },
    { label: "Leads", value: overview.leads, href: "/dashboard/leads" },
    { label: "Qualified leads", value: overview.qualifiedLeads, href: "/dashboard/leads" },
    { label: "Comments handled", value: overview.commentsHandled, href: "/dashboard/activity" },
    { label: "Upcoming posts", value: overview.upcomingPosts, href: "/dashboard/posts" },
  ];
  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      {error && <RefreshFailed error={error} at={at} />}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:gap-8 xl:grid-cols-[minmax(0,1fr)_22.5rem]">
        <WaitingForYou chats={overview.waiting} total={waitingChats} />
        <div className="flex min-w-0 flex-col gap-6">
          {warnings.length > 0 && (
            <section aria-label="Warnings" className="rounded-4xl bg-danger-soft p-5 text-danger-deep lg:p-6">
              <h2 className="mb-2 flex items-center gap-2 text-xl font-bold">
                <Icon name="warning" />
                Needs a look
              </h2>
              {warnings.map(({ code, message, href }) => (
                <Link key={code} href={href} className="flex min-h-11 items-center py-1 underline underline-offset-4">
                  {message}
                </Link>
              ))}
            </section>
          )}
          <ComingUp posts={overview.upcoming} />
        </div>
      </div>
      <ul className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:gap-3 xl:grid-cols-6">
        {counts.map(({ label, value, href, isUrgent }) => (
          <li key={label}>
            <Link
              href={href}
              className={`block h-full rounded-3xl px-5 py-4 ${isUrgent ? "bg-warn-soft text-warn" : "bg-surface text-muted hover:bg-sunk"}`}
            >
              <span className={`block text-3xl leading-tight font-bold tabular-nums ${isUrgent ? "" : "text-ink"}`}>{value}</span>
              {label}
            </Link>
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:gap-8 xl:grid-cols-2">
        <LatestLeads leads={overview.latestLeads} />
        <WeekChart />
      </div>
    </div>
  );
}
