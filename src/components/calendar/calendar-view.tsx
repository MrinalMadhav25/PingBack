"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { buttonClass, Notice, Page, RefreshFailed } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { usePolledData } from "@/components/use-polling";
import { postStatusLabels, postTypeLabels } from "@/config/labels";
import type { PostStatus } from "@/generated/prisma/enums";
import { formatDay, formatMonth, isMonth, monthWeeks, shiftMonth } from "@/lib/calendar";
import { api, type Json } from "@/lib/client-api";
import type { Calendar, CalendarPost } from "@/lib/services/calendar";
import { formatClock, istParts } from "@/lib/time";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SHOWN_PER_DAY = 3;

const looks: Record<PostStatus, string> = {
  DRAFT: "bg-sunk",
  SCHEDULED: "bg-accent-soft text-accent-deep",
  PROCESSING: "bg-accent-soft text-accent-deep",
  PUBLISHED: "bg-ok-soft text-ok",
  FAILED: "bg-danger-soft text-danger-deep",
  CANCELLED: "bg-sunk text-muted line-through",
};

export function CalendarView() {
  const asked = useSearchParams().get("month");
  const today = istParts(new Date()).date;
  const month = isMonth(asked) ? asked : today.slice(0, 7);
  const linkTo = (value: string) => `/dashboard/calendar?month=${value}`;
  const button = buttonClass("secondary", "flex-1 px-3 lg:px-5");
  return (
    <Page title="Calendar">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">{formatMonth(month)}</h2>
        <div className="flex w-full gap-2 lg:w-auto">
          <Link href={linkTo(shiftMonth(month, -1))} className={button}>
            <Icon name="left" className="size-4" />
            Previous
          </Link>
          <Link href={linkTo(today.slice(0, 7))} className={button}>
            Today
          </Link>
          <Link href={linkTo(shiftMonth(month, 1))} className={button}>
            Next
            <Icon name="right" className="size-4" />
          </Link>
        </div>
      </div>
      <Month key={month} month={month} today={today} />
    </Page>
  );
}

type Post = Json<CalendarPost>;

function Month({ month, today }: { month: string; today: string }) {
  const { data, at, error } = usePolledData(() => api<Json<Calendar>>(`/api/calendar?month=${month}`), 15_000);
  const days = data && new Map(data.days.map((day) => [day.date, day.posts]));

  const weeks = monthWeeks(month);
  const dates = weeks.flat().filter((date) => date.startsWith(month));
  const planned = dates.filter((date) => date >= today);
  const earlier = dates.filter((date) => date < today && days?.has(date)).reverse();
  const cards = (list: string[]) =>
    list.map((date) => (
      <li key={date} className={`flex flex-col gap-2 rounded-3xl p-3 ${date === today ? "bg-warn-soft" : "bg-surface"}`}>
        <Day date={date} month={month} today={today} posts={days?.get(date) ?? []} isCard />
      </li>
    ));
  return (
    <>
      {error && (data ? <RefreshFailed error={error} at={at} /> : <Notice tone="error">{error}</Notice>)}
      {days?.size === 0 ? (
        <Notice tone="info">No posts this month. Choose a day to plan one.</Notice>
      ) : (
        <p role="status" className="text-muted">
          {days ? "Times are in IST. Choose a day to plan a post." : !error && "Loading..."}
        </p>
      )}

      <div className="hidden overflow-hidden rounded-4xl bg-surface xl:block">
        <table className="w-full table-fixed border-collapse">
          <caption className="sr-only">Posts in {formatMonth(month)}</caption>
          <thead>
            <tr>
              {WEEKDAYS.map((name) => (
                <th key={name} scope="col" className="px-3 py-3 text-left text-sm font-semibold text-muted">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week[0]}>
                {week.map((date) => (
                  <td
                    key={date}
                    className={`h-34 border-t border-line p-1.5 align-top ${!date.startsWith(month) ? "bg-page" : date === today ? "bg-warn-soft" : ""}`}
                  >
                    {date.startsWith(month) && (
                      <div className="flex flex-col gap-1">
                        <Day date={date} month={month} today={today} posts={days?.get(date) ?? []} />
                      </div>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-2 xl:hidden">
        <ul className="flex flex-col gap-2">{cards(planned)}</ul>
        {earlier.length > 0 && planned.length > 0 && <h3 className="mt-4 text-lg font-bold">Earlier this month</h3>}
        <ul className="flex flex-col gap-2">{cards(earlier)}</ul>
      </div>
    </>
  );
}

type DayProps = { date: string; month: string; today: string; posts: Post[]; isCard?: boolean };

/** One day: a small cell in the month on a computer, a card in the list on a phone. */
function Day({ date, month, today, posts, isCard = false }: DayProps) {
  const [showAll, setShowAll] = useState(false);
  const isToday = date === today;
  const shown = showAll ? posts : posts.slice(0, SHOWN_PER_DAY);
  return (
    <>
      <div className="flex min-h-11 items-center justify-between gap-2">
        {isCard ? (
          <h4 className="pl-1 text-lg font-bold">
            {formatDay(date)}
            {isToday && ", today"}
          </h4>
        ) : (
          <span
            className={`grid size-8 place-items-center rounded-full font-semibold ${isToday ? "bg-accent text-accent-ink" : date < today ? "text-muted" : ""}`}
          >
            {Number(date.slice(8))}
          </span>
        )}
        {date >= today && (
          <Link
            href={`/dashboard/posts?post=new&date=${date}&from=${month}`}
            aria-label={`New post on ${formatDay(date)}`}
            className={`grid size-11 shrink-0 place-items-center rounded-full ${isCard ? "bg-accent-soft text-accent-deep" : "text-accent hover:bg-accent-soft"}`}
          >
            <Icon name="plus" />
          </Link>
        )}
      </div>
      <ul className="flex flex-col gap-1 empty:hidden">
        {shown.map((post) => (
          <li key={post.id}>
            <Link
              href={`/dashboard/posts?post=${post.id}&from=${month}`}
              title={post.caption || undefined}
              className={`flex min-h-11 flex-col justify-center rounded-xl leading-tight hover:underline ${isCard ? "px-3 py-2" : "px-2 py-1 text-sm"} ${looks[post.status]}`}
            >
              <span className={isCard ? "flex flex-wrap justify-between gap-x-3" : "contents"}>
                <span className="truncate font-semibold">
                  {formatClock(post.time)} {postTypeLabels[post.type]}
                </span>
                <span className="truncate">{postStatusLabels[post.status]}</span>
              </span>
              {isCard && post.caption && <span className="truncate">{post.caption}</span>}
            </Link>
          </li>
        ))}
      </ul>
      {posts.length > SHOWN_PER_DAY && (
        <button
          type="button"
          onClick={() => setShowAll(!showAll)}
          className="min-h-11 rounded-full px-2 text-left text-sm font-semibold text-accent hover:bg-sunk"
        >
          {showAll ? "Show fewer" : `+${posts.length - SHOWN_PER_DAY} more`}
        </button>
      )}
    </>
  );
}
