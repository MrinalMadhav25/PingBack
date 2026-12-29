"use client";

import { useState } from "react";
import { Card } from "@/components/ui";
import { roundUp } from "@/lib/analytics";
import { formatDay, formatShortDay } from "@/lib/calendar";

const gaps = (days: number) => (days > 40 ? "gap-px" : days > 7 ? "gap-0.5 lg:gap-1" : "gap-3");
const corners = (days: number) => (days > 40 ? "rounded-t-xs" : days > 7 ? "rounded-t-md" : "rounded-t-xl");

/** One bar for each day. The page also has these numbers as a table. */
export function DailyChart({ title, points }: { title: string; points: { date: string; value: number }[] }) {
  const [active, setActive] = useState<number | null>(null);
  const total = points.reduce((sum, point) => sum + point.value, 0);
  const highest = points.reduce((best, point) => (point.value > best.value ? point : best));
  const top = roundUp(highest.value);
  const shown = active === null ? undefined : points[active];
  const summary = total === 0 ? "none" : `${total} in total, at most ${highest.value} on ${formatDay(highest.date)}`;
  return (
    <figure className="flex min-w-0 flex-col gap-3 rounded-4xl bg-surface p-5 lg:p-7">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-xl font-bold">{title}</h2>
        <span className="text-muted">
          <strong className="text-ink">{shown ? shown.value : total}</strong> {shown ? formatDay(shown.date) : "in total"}
        </span>
      </figcaption>
      <div role="img" aria-label={`${title}: ${summary}`} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2">
        <div aria-hidden className="flex h-44 flex-col justify-between text-right text-sm leading-none text-muted">
          <span>{top}</span>
          <span>0</span>
        </div>
        <div
          aria-hidden
          className={`flex h-44 border-y border-line ${gaps(points.length)}`}
          onPointerLeave={() => setActive(null)}
        >
          {points.map(({ date, value }, index) => (
            // The whole column reacts, so that a small bar is easy to reach.
            <div
              key={date}
              className="flex h-full min-w-0 flex-1 items-end"
              onPointerEnter={() => setActive(index)}
              onPointerDown={() => setActive(index)}
            >
              <div
                className={`w-full ${corners(points.length)} ${active === index ? "bg-accent-deep" : "bg-accent"}`}
                style={{ height: `${(value / top) * 100}%` }}
              />
            </div>
          ))}
        </div>
        <div aria-hidden className="col-start-2 flex justify-between pt-2 text-sm text-muted">
          <span>{formatShortDay(points[0].date)}</span>
          <span>{formatShortDay(points[Math.floor(points.length / 2)].date)}</span>
          <span>{formatShortDay(points[points.length - 1].date)}</span>
        </div>
      </div>
    </figure>
  );
}

type BarListProps = { title: string; note?: string; empty: string; rows: { name: string; count: number }[] };

export function BarList({ title, note, empty, rows }: BarListProps) {
  const highest = Math.max(...rows.map((row) => row.count), 1);
  const isEmpty = rows.every((row) => row.count === 0);
  return (
    <Card title={title}>
      {note && <p className="-mt-3 text-muted">{note}</p>}
      {isEmpty ? (
        <p className="text-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map(({ name, count }, index) => (
            <li key={index} className="flex flex-col gap-1.5">
              <p className="flex justify-between gap-3">
                <span className="min-w-0 break-words">{name}</span>
                <strong className="font-semibold tabular-nums">{count}</strong>
              </p>
              <div aria-hidden className="h-3 overflow-hidden rounded-full bg-sunk">
                <div className="h-full rounded-full bg-accent" style={{ width: `${(count / highest) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
