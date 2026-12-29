"use client";

import Link from "next/link";
import { useState } from "react";
import { HomeBlocks } from "@/components/home/home-blocks";
import { Notice } from "@/components/ui";
import { usePolling } from "@/components/use-polling";
import { api, type Json } from "@/lib/client-api";
import type { Overview } from "@/lib/services/overview";

export function HomeView() {
  const [overview, setOverview] = useState<Json<Overview> | null>(null);
  const [error, setError] = useState<string | null>(null);

  usePolling(async () => {
    try {
      setOverview(await api<Json<Overview>>("/api/overview"));
      setError(null);
    } catch (reason) {
      setError((reason as Error).message);
    }
  }, 10_000);

  if (!overview) {
    return <div className="mt-6 text-sm">{error ? <Notice tone="error">{error}</Notice> : <p>Loading...</p>}</div>;
  }
  const counts = [
    { label: "Need you", value: overview.waitingChats, href: "/dashboard/inbox" },
    { label: "Chats", value: overview.chats, href: "/dashboard/inbox" },
    { label: "Leads", value: overview.leads, href: "/dashboard/leads" },
    { label: "Qualified leads", value: overview.qualifiedLeads, href: "/dashboard/leads" },
    { label: "Comments handled", value: overview.commentsHandled, href: "/dashboard/activity" },
    { label: "Upcoming posts", value: overview.upcomingPosts, href: "/dashboard/posts" },
  ];
  return (
    <div className="mt-6 space-y-6 text-sm">
      {error && <Notice tone="error">{error}</Notice>}
      {overview.warnings.length > 0 && (
        <section aria-label="Warnings" className="rounded-lg border border-warning bg-surface p-5">
          <h2 className="font-semibold">Needs a look</h2>
          <ul className="mt-3 space-y-2">
            {overview.warnings.map((warning) => (
              <li key={warning.code}>
                <Link href={warning.href} className="underline">
                  {warning.message}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {counts.map(({ label, value, href }) => (
          <li key={label}>
            <Link href={href} className="block h-full rounded-lg border border-line bg-surface p-4 hover:bg-background">
              <span className="block text-2xl font-semibold tabular-nums">{value}</span>
              <span className="text-muted">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
      <HomeBlocks overview={overview} />
    </div>
  );
}
