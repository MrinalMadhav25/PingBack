"use client";

import { useEffect, useState } from "react";
import { BarList, DailyChart } from "@/components/analytics/charts";
import { Notice } from "@/components/ui";
import { METRICS, RANGES, type Metric, type Range } from "@/lib/analytics";
import { formatDay } from "@/lib/calendar";
import { api, type Json } from "@/lib/client-api";
import type { Analytics } from "@/lib/services/analytics";

const labels: Record<Metric, string> = {
  comments: "Comments matched",
  inbound: "Customer messages",
  botReplies: "Bot replies",
  humanReplies: "Your replies",
  newLeads: "New leads",
  qualified: "Qualified leads",
};
const CHARTS = ["inbound", "comments", "newLeads"] as const;

export function AnalyticsView() {
  const [range, setRange] = useState<Range>(30);
  const [data, setData] = useState<Json<Analytics> | null>(null);
  const [loadedRange, setLoadedRange] = useState<Range | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api<Json<Analytics>>(`/api/analytics?days=${range}`).then(
      (found) => {
        if (!active) return;
        setData(found);
        setLoadedRange(range);
        setError(null);
      },
      (reason: Error) => active && setError(reason.message),
    );
    return () => {
      active = false;
    };
  }, [range]);

  return (
    <div className="mt-6 space-y-6 text-sm">
      <div role="group" aria-label="Period" className="flex flex-wrap gap-2">
        {RANGES.map((days) => (
          <button
            key={days}
            type="button"
            aria-pressed={range === days}
            onClick={() => setRange(days)}
            className={`rounded-md border px-4 py-2 font-medium ${range === days ? "border-accent bg-accent text-white" : "border-line bg-surface hover:bg-background"}`}
          >
            Last {days} days
          </button>
        ))}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {!data && !error && <p>Loading...</p>}
      {data && (
        <div aria-busy={loadedRange !== range} className={`space-y-6 ${loadedRange !== range ? "opacity-50" : ""}`}>
          <Numbers data={data} />
        </div>
      )}
    </div>
  );
}

function Numbers({ data }: { data: Json<Analytics> }) {
  const { totals, daily, funnel, leadsBySource, topRules, handoverReasons } = data;
  const isEmpty = METRICS.every((metric) => totals[metric] === 0);
  return (
    <>
      <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {METRICS.map((metric) => (
          <li key={metric} className="rounded-lg border border-line bg-surface p-4">
            <span className="block text-2xl font-semibold">{totals[metric]}</span>
            <span className="text-muted">{labels[metric]}</span>
          </li>
        ))}
      </ul>
      {isEmpty ? (
        <p className="text-muted">Nothing happened in this period yet. Comments, chats, and leads will appear here.</p>
      ) : (
        <>
          {CHARTS.map((metric) => (
            <DailyChart key={metric} title={`${labels[metric]} per day`} points={daily.map((day) => ({ date: day.date, value: day[metric] }))} />
          ))}
          <details className="rounded-lg border border-line bg-surface p-5">
            <summary className="cursor-pointer font-semibold">All numbers by day</summary>
            <div className="mt-3 max-h-96 overflow-auto">
              <table className="w-full text-right tabular-nums">
                <thead>
                  <tr className="text-muted">
                    <th scope="col" className="py-1 pr-4 text-left font-medium">
                      Day
                    </th>
                    {METRICS.map((metric) => (
                      <th key={metric} scope="col" className="px-2 py-1 font-medium">
                        {labels[metric]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {daily.toReversed().map((day) => (
                    <tr key={day.date} className="border-t border-line">
                      <th scope="row" className="whitespace-nowrap py-1 pr-4 text-left font-normal">
                        {formatDay(day.date)}
                      </th>
                      {METRICS.map((metric) => (
                        <td key={metric} className="px-2 py-1">
                          {day[metric]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 md:grid-cols-2">
            <BarList
              title="From comment to order"
              note="Customers who commented in this period, and how far each one got."
              empty="No matching comments in this period."
              rows={[
                { name: "Commented", count: funnel.commented },
                { name: "Got the automatic DM", count: funnel.gotDm },
                { name: "Wrote back", count: funnel.replied },
                { name: "Qualified", count: funnel.qualified },
                { name: "Won", count: funnel.won },
              ]}
            />
            <BarList
              title="Where new leads came from"
              note="Each customer counts once, by first contact."
              empty="No new leads in this period."
              rows={[
                { name: "A comment", count: leadsBySource.comment },
                { name: "A direct message", count: leadsBySource.dm },
              ]}
            />
            <BarList title="Top rules" note="Comments matched by each rule." empty="No matching comments in this period." rows={topRules} />
            <BarList
              title="Why chats were handed to you"
              note="What made the bot stop and pass the chat on."
              empty="No handovers in this period."
              rows={handoverReasons}
            />
          </div>
        </>
      )}
    </>
  );
}
