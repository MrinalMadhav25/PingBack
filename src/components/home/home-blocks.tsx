"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { nameOf, quietReason } from "@/components/inbox/chat-list";
import { CallLink, LeadBadge, leadName } from "@/components/leads/lead-parts";
import { buttonClass, Notice } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { usePolledData } from "@/components/use-polling";
import { postTypeLabels } from "@/config/labels";
import { formatDay, formatShortDay, formatWeekday } from "@/lib/calendar";
import { api, type Json } from "@/lib/client-api";
import type { Analytics } from "@/lib/services/analytics";
import type { Overview } from "@/lib/services/overview";
import { formatIst } from "@/lib/time";

type Data = Json<Overview>;

export function WaitingForYou({ chats, total }: { chats: Data["waiting"]; total: number }) {
  if (total === 0) {
    return (
      <section aria-label="Waiting for you" className="flex flex-col items-start gap-4 self-start rounded-4xl bg-ok-soft p-6 text-ok lg:p-7">
        <span className="grid size-14 place-items-center rounded-full bg-surface">
          <Icon name="check" className="size-7" />
        </span>
        <h2 className="text-2xl leading-tight font-bold lg:text-3xl">Waiting for you</h2>
        <p className="text-lg">No chat needs you right now.</p>
        <Link href="/dashboard/inbox" className={buttonClass()}>
          Open the inbox
        </Link>
      </section>
    );
  }
  return (
    <section aria-label="Waiting for you" className="flex flex-col gap-4 self-start rounded-4xl bg-warn-soft p-4 lg:p-7">
      <div className="flex items-end gap-4 px-2 pt-2 text-warn lg:px-0">
        <span className="text-7xl leading-[0.8] font-extrabold tracking-tighter lg:text-8xl lg:leading-[0.8]">{total}</span>
        <h2 className="text-2xl leading-none font-bold lg:text-3xl lg:leading-none">Waiting for you</h2>
      </div>
      <ul className="flex flex-col gap-2">
        {chats.map((chat) => (
          <li key={chat.id}>
            <Link
              href={`/dashboard/inbox?chat=${encodeURIComponent(chat.id)}`}
              className="flex min-h-11 items-center gap-3 rounded-3xl bg-surface px-4 py-3 hover:bg-sunk lg:px-5"
            >
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center justify-between gap-x-3">
                  <strong className="min-w-0 truncate text-lg font-semibold">{nameOf(chat)}</strong>
                  <span className="font-medium text-warn">{quietReason(chat) ?? "Needs you"}</span>
                </span>
                {chat.lastMessagePreview && <span className="block truncate text-muted">{chat.lastMessagePreview}</span>}
              </span>
              <Icon name="right" className="size-5 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/dashboard/inbox" className={buttonClass("primary", "min-h-12 px-6 text-lg lg:self-start")}>
        {total > chats.length ? `See all ${total} in the inbox` : "Open the inbox"}
      </Link>
    </section>
  );
}

type BlockProps = { title: string; note?: ReactNode; more: { href: string; label: string }; children: ReactNode };

function Block({ title, note, more, children }: BlockProps) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-1 flex-col rounded-4xl bg-surface p-5 lg:p-7">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-xl font-bold">{title}</h2>
        {note}
      </div>
      {children}
      <Link href={more.href} className="mt-auto flex min-h-11 items-center pt-2 font-semibold text-accent">
        {more.label}
      </Link>
    </section>
  );
}

export function ComingUp({ posts }: { posts: Data["upcoming"] }) {
  return (
    <Block title="Coming up" more={{ href: "/dashboard/calendar", label: "Open the calendar" }}>
      {posts.length === 0 && (
        <div className="flex flex-col items-start gap-3 py-2">
          <p className="text-muted">No posts planned.</p>
          <Link href="/dashboard/posts?post=new" className={buttonClass()}>
            <Icon name="plus" className="size-4" />
            Plan a post
          </Link>
        </div>
      )}
      <ul className="divide-y divide-line">
        {posts.map((post) => (
          <li key={post.id}>
            <Link href={`/dashboard/posts?post=${encodeURIComponent(post.id)}`} className="block py-3">
              <span className="flex flex-wrap justify-between gap-x-3">
                <strong className="font-semibold">{postTypeLabels[post.type]}</strong>
                {post.scheduledAt && <span className="text-muted">{formatIst(post.scheduledAt)} IST</span>}
              </span>
              {post.caption && <span className="block truncate text-muted">{post.caption}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </Block>
  );
}

export function LatestLeads({ leads }: { leads: Data["latestLeads"] }) {
  return (
    <Block title="Latest leads" more={{ href: "/dashboard/leads", label: "See all leads" }}>
      {leads.length === 0 && (
        <p className="text-muted">
          No leads yet. A customer becomes one after naming a product or sharing a phone number or email.
        </p>
      )}
      <ul className="divide-y divide-line">
        {leads.map((lead) => (
          <li key={lead.id} className="flex min-h-15 items-center gap-3 py-2">
            <Link href={`/dashboard/leads?lead=${encodeURIComponent(lead.id)}`} className="min-w-0 flex-1">
              <strong className="block truncate text-lg font-semibold">{leadName(lead)}</strong>
              <span className="block truncate text-muted">{lead.values.productInterest ?? "No product yet"}</span>
            </Link>
            <LeadBadge status={lead.status} />
            <CallLink lead={lead} />
          </li>
        ))}
      </ul>
    </Block>
  );
}

export function WeekChart() {
  const { data, error } = usePolledData(() => api<Json<Analytics>>("/api/analytics?days=7"), 60_000);
  const days = data?.daily ?? [];
  const total = days.reduce((sum, day) => sum + day.inbound, 0);
  const highest = Math.max(1, ...days.map((day) => day.inbound));
  return (
    <Block
      title="Customer messages, last 7 days"
      note={
        data && (
          <span className="text-muted">
            <strong className="text-ink">{total}</strong> in total
          </span>
        )
      }
      more={{ href: "/dashboard/analytics", label: "Open analytics" }}
    >
      {!data && (error ? <Notice tone="error">{error}</Notice> : <p className="text-muted">Loading...</p>)}
      {data && (
        <ul className="mt-4 grid min-h-52 flex-1 grid-cols-7 gap-1.5 lg:gap-4">
          {days.map(({ date, inbound }) => (
            <li key={date} aria-label={`${formatDay(date)}: ${inbound}`} className="group flex flex-col items-center gap-2">
              <span className="flex w-full flex-1 flex-col items-center justify-end gap-1">
                <span className="font-semibold tabular-nums">{inbound}</span>
                <span
                  className="block min-h-1 w-full max-w-12 rounded-xl bg-accent group-hover:bg-accent-deep"
                  style={{ height: `${(inbound / highest) * 11}rem` }}
                />
              </span>
              <span className="text-center text-sm leading-tight tracking-tight whitespace-nowrap text-muted">
                {formatWeekday(date)}
                <br />
                {formatShortDay(date)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Block>
  );
}
