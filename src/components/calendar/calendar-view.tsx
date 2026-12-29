"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Notice } from "@/components/ui";
import { usePolling } from "@/components/use-polling";
import { postStatusLabels, postTypeLabels } from "@/config/labels";
import type { PostStatus } from "@/generated/prisma/enums";
import { formatDay, formatMonth, isMonth, monthWeeks, shiftMonth } from "@/lib/calendar";
import { api, type Json } from "@/lib/client-api";
import type { Calendar, CalendarPost } from "@/lib/services/calendar";
import { istParts } from "@/lib/time";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SHOWN_PER_DAY = 3;

const looks: Record<PostStatus, string> = {
  DRAFT: "border-dashed border-muted",
  SCHEDULED: "border-accent",
  PROCESSING: "border-warning",
  PUBLISHED: "border-success",
  FAILED: "border-danger",
  CANCELLED: "border-line text-muted line-through",
};
const statusInk: Record<PostStatus, string> = {
  DRAFT: "text-muted",
  SCHEDULED: "",
  PROCESSING: "text-warning",
  PUBLISHED: "text-success",
  FAILED: "text-danger",
  CANCELLED: "",
};

const clock = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", timeStyle: "short" });

export function CalendarView() {
  const asked = useSearchParams().get("month");
  const today = istParts(new Date()).date;
  const month = isMonth(asked) ? asked : today.slice(0, 7);
  const linkTo = (value: string) => `/dashboard/calendar?month=${value}`;
  const button = "rounded-md border border-line bg-surface px-4 py-2 font-medium hover:bg-background";
  return (
    <div className="mt-6 space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="basis-full text-lg font-semibold sm:mr-auto sm:basis-auto">{formatMonth(month)}</h2>
        <Link href={linkTo(shiftMonth(month, -1))} className={button}>
          Previous
        </Link>
        <Link href={linkTo(today.slice(0, 7))} className={button}>
          Today
        </Link>
        <Link href={linkTo(shiftMonth(month, 1))} className={button}>
          Next
        </Link>
      </div>
      <Month key={month} month={month} today={today} />
    </div>
  );
}

type Post = Json<CalendarPost>;

function Month({ month, today }: { month: string; today: string }) {
  const [days, setDays] = useState<Map<string, Post[]> | null>(null);
  const [error, setError] = useState<string | null>(null);

  usePolling(async () => {
    try {
      const found = await api<Json<Calendar>>(`/api/calendar?month=${month}`);
      setDays(new Map(found.days.map((day) => [day.date, day.posts])));
      setError(null);
    } catch (reason) {
      setError((reason as Error).message);
    }
  }, 15_000);

  const weeks = monthWeeks(month);
  return (
    <>
      {error && <Notice tone="error">{error}</Notice>}
      <p role="status" className="text-muted">
        {days ? (days.size === 0 ? "No posts this month. Choose a day to plan one." : "Times are in IST. Choose a day to plan a post.") : !error && "Loading..."}
      </p>

      <table className="hidden w-full table-fixed border-collapse bg-surface md:table">
        <caption className="sr-only">Posts in {formatMonth(month)}</caption>
        <thead>
          <tr>
            {WEEKDAYS.map((name) => (
              <th key={name} scope="col" className="border border-line px-2 py-1 text-left font-medium text-muted">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((date) => (
                <td key={date} className={`h-28 border border-line p-1 align-top ${date.startsWith(month) ? "" : "bg-background"}`}>
                  {date.startsWith(month) && <Day date={date} month={month} today={today} posts={days?.get(date) ?? []} />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="divide-y divide-line rounded-lg border border-line bg-surface md:hidden">
        {weeks
          .flat()
          .filter((date) => date.startsWith(month) && (date >= today || days?.has(date)))
          .map((date) => (
            <li key={date} className="p-2">
              <Day date={date} month={month} today={today} posts={days?.get(date) ?? []} isLong />
            </li>
          ))}
      </ul>
    </>
  );
}

type DayProps = { date: string; month: string; today: string; posts: Post[]; isLong?: boolean };

function Day({ date, month, today, posts, isLong = false }: DayProps) {
  const [showAll, setShowAll] = useState(false);
  const label = isLong ? formatDay(date) : String(Number(date.slice(8)));
  const look = date === today ? "font-semibold text-accent dark:text-foreground dark:underline" : "";
  const shown = showAll ? posts : posts.slice(0, SHOWN_PER_DAY);
  return (
    <>
      {date >= today ? (
        <Link
          href={`/dashboard/posts?post=new&date=${date}&from=${month}`}
          aria-label={`New post on ${formatDay(date)}`}
          className="group flex justify-between rounded px-1 py-1 hover:bg-background"
        >
          <span className={look}>{label}</span>
          <span aria-hidden className="text-muted group-hover:text-foreground">
            +
          </span>
        </Link>
      ) : (
        <p className="px-1 py-1 text-muted">{label}</p>
      )}
      <ul className="space-y-1">
        {shown.map((post) => (
          <li key={post.id}>
            <Link
              href={`/dashboard/posts?post=${post.id}&from=${month}`}
              title={post.caption || undefined}
              className={`block rounded-r border-l-4 bg-background px-2 py-1 text-xs hover:underline ${looks[post.status]}`}
            >
              <span className="block">
                {clock.format(new Date(post.time))} {postTypeLabels[post.type]}
              </span>
              <span className={`block ${statusInk[post.status]}`}>{postStatusLabels[post.status]}</span>
              {isLong && post.caption && <span className="block truncate text-muted">{post.caption}</span>}
            </Link>
          </li>
        ))}
      </ul>
      {posts.length > SHOWN_PER_DAY && (
        <button type="button" onClick={() => setShowAll(!showAll)} className="mt-1 px-1 text-xs underline">
          {showAll ? "Show fewer" : `+${posts.length - SHOWN_PER_DAY} more`}
        </button>
      )}
    </>
  );
}
