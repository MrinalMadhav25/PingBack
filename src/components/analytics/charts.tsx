"use client";

import { useState, type ReactNode } from "react";
import { roundUp } from "@/lib/analytics";
import { formatDay, formatShortDay } from "@/lib/calendar";

/** One bar for each day. The Analytics page also has these numbers as a table. */
type DailyChartProps = { title: string; points: { date: string; value: number }[]; children?: ReactNode };

export function DailyChart({ title, points, children }: DailyChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const total = points.reduce((sum, point) => sum + point.value, 0);
  const highest = points.reduce((best, point) => (point.value > best.value ? point : best));
  const top = roundUp(highest.value);
  const shown = active === null ? undefined : points[active];
  const summary = total === 0 ? "none" : `${total} in total, at most ${highest.value} on ${formatDay(highest.date)}`;
  return (
    <figure className="rounded-lg border border-line bg-surface p-5">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="font-semibold">{title}</span>
        <span className="text-muted">
          <strong className="font-semibold text-foreground">{shown ? shown.value : total}</strong>{" "}
          {shown ? formatDay(shown.date) : "in total"}
        </span>
      </figcaption>
      <div role="img" aria-label={`${title}: ${summary}`} className="mt-4 flex gap-2">
        <div aria-hidden className="flex h-28 w-6 flex-col justify-between text-right text-xs leading-none text-muted">
          <span>{top}</span>
          <span>0</span>
        </div>
        <div aria-hidden className="min-w-0 flex-1">
          <div className="flex h-28 border-y border-line" onPointerLeave={() => setActive(null)}>
            {points.map(({ date, value }, index) => (
              // The whole column reacts, so that a small bar is easy to reach.
              <div
                key={date}
                className={`flex h-full min-w-0 flex-1 items-end justify-center ${active === index ? "bg-background" : ""}`}
                onPointerEnter={() => setActive(index)}
                onPointerDown={() => setActive(index)}
              >
                <div
                  className={`w-full max-w-6 rounded-t bg-chart ${points.length > 40 ? "sm:mx-px" : "mx-0.5"}`}
                  style={{ height: `${(value / top) * 100}%` }}
                />
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-xs text-muted">
            <span>{formatShortDay(points[0].date)}</span>
            <span>{formatShortDay(points[Math.floor(points.length / 2)].date)}</span>
            <span>{formatShortDay(points[points.length - 1].date)}</span>
          </div>
        </div>
      </div>
      {children}
    </figure>
  );
}

type BarListProps = { title: string; note?: string; empty: string; rows: { name: string; count: number }[] };

export function BarList({ title, note, empty, rows }: BarListProps) {
  const highest = Math.max(...rows.map((row) => row.count), 1);
  const isEmpty = rows.every((row) => row.count === 0);
  return (
    <section className="min-w-0 rounded-lg border border-line bg-surface p-5">
      <h2 className="font-semibold">{title}</h2>
      {note && <p className="mt-1 text-muted">{note}</p>}
      {isEmpty ? (
        <p className="mt-3 text-muted">{empty}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {rows.map(({ name, count }, index) => (
            <li key={index}>
              <p className="flex justify-between gap-4">
                <span className="min-w-0 break-words">{name}</span>
                <span className="font-semibold tabular-nums">{count}</span>
              </p>
              <div aria-hidden className="mt-1 h-2 rounded-r bg-chart" style={{ width: `${(count / highest) * 100}%` }} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
