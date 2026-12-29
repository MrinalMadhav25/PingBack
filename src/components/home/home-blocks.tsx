"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { DailyChart } from "@/components/analytics/charts";
import { nameOf, quietReason } from "@/components/inbox/chat-list";
import { Notice } from "@/components/ui";
import { usePolling } from "@/components/use-polling";
import { leadStatusLabels, postTypeLabels } from "@/config/labels";
import { api, type Json } from "@/lib/client-api";
import type { Analytics } from "@/lib/services/analytics";
import type { Overview } from "@/lib/services/overview";
import { formatIst } from "@/lib/time";

type Row = { id: string; href: string; title: string; note: string; text: string | null };

/** What needs the owner today, most urgent first. */
export function HomeBlocks({ overview }: { overview: Json<Overview> }) {
  const { waiting, waitingChats, upcoming, latestLeads } = overview;
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Block
        title="Waiting for you"
        more={{ href: "/dashboard/inbox", label: waitingChats > waiting.length ? `See all ${waitingChats} in the inbox` : "Open the inbox" }}
        empty="No chat needs you right now."
        rows={waiting.map((chat) => ({
          id: chat.id,
          href: `/dashboard/inbox?chat=${encodeURIComponent(chat.id)}`,
          title: nameOf(chat),
          note: quietReason(chat) ?? "Needs you",
          text: chat.lastMessagePreview,
        }))}
      />
      <Block
        title="Coming up"
        more={{ href: "/dashboard/calendar", label: "Open the calendar" }}
        empty={
          <>
            No posts planned.{" "}
            <Link href="/dashboard/posts?post=new" className="text-foreground underline">
              Plan a post
            </Link>
          </>
        }
        rows={upcoming.map((post) => ({
          id: post.id,
          href: `/dashboard/posts?post=${encodeURIComponent(post.id)}`,
          title: postTypeLabels[post.type],
          note: post.scheduledAt ? `${formatIst(post.scheduledAt)} IST` : "",
          text: post.caption,
        }))}
      />
      <Block
        title="Latest leads"
        more={{ href: "/dashboard/leads", label: "See all leads" }}
        empty="No leads yet. A customer becomes one after naming a product or sharing a phone number or email."
        rows={latestLeads.map((lead) => ({
          id: lead.id,
          href: `/dashboard/leads?lead=${encodeURIComponent(lead.id)}`,
          title: lead.values.name ?? nameOf(lead),
          note: leadStatusLabels[lead.status],
          text: lead.values.productInterest ?? "No product yet",
        }))}
      />
      <WeekChart />
    </div>
  );
}

type BlockProps = { title: string; more: { href: string; label: string }; empty: ReactNode; rows: Row[] };

function Block({ title, more, empty, rows }: BlockProps) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col rounded-lg border border-line bg-surface p-5">
      <h2 className="font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-3 text-muted">{empty}</p>
      ) : (
        <ul className="-mx-2 mt-2 divide-y divide-line">
          {rows.map((row) => (
            <li key={row.id}>
              <Link href={row.href} className="block rounded px-2 py-2 hover:bg-background">
                <span className="flex flex-wrap justify-between gap-x-4">
                  <span className="min-w-0 truncate font-medium">{row.title}</span>
                  <span className="text-muted">{row.note}</span>
                </span>
                {row.text && <span className="block truncate text-muted">{row.text}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-auto pt-3">
        <Link href={more.href} className="underline">
          {more.label}
        </Link>
      </p>
    </section>
  );
}

function WeekChart() {
  const [daily, setDaily] = useState<Analytics["daily"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  usePolling(async () => {
    try {
      setDaily((await api<Json<Analytics>>("/api/analytics?days=7")).daily);
      setError(null);
    } catch (reason) {
      setError((reason as Error).message);
    }
  }, 60_000);

  if (!daily) {
    return (
      <section aria-label="Last 7 days" className="rounded-lg border border-line bg-surface p-5">
        {error ? <Notice tone="error">{error}</Notice> : <p>Loading...</p>}
      </section>
    );
  }
  return (
    <DailyChart title="Customer messages, last 7 days" points={daily.map(({ date, inbound }) => ({ date, value: inbound }))}>
      <p className="mt-3">
        <Link href="/dashboard/analytics" className="underline">
          Open analytics
        </Link>
      </p>
    </DailyChart>
  );
}
