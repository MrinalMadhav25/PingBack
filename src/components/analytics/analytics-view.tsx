"use client";

import { useEffect, useState } from "react";
import { BarList, DailyChart } from "@/components/analytics/charts";
import { Chips, Loading, Notice } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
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

  const isOld = loadedRange !== range;
  return (
    <>
      <Chips label="Period" options={RANGES.map((days) => [days, `Last ${days} days`] as const)} value={range} onChange={setRange} />
      {error && <Notice tone="error">{error}</Notice>}
      {!data && !error && <Loading />}
      {data && (
        <div aria-busy={isOld} className={`flex flex-col gap-5 lg:gap-6 ${isOld ? "opacity-50" : ""}`}>
          <Numbers data={data} />
        </div>
      )}
    </>
  );
}

function Numbers({ data }: { data: Json<Analytics> }) {
  const { totals, daily, funnel, leadsBySource, topRules, handoverReasons } = data;
  const chart = (metric: Metric) => (
    <DailyChart title={`${labels[metric]} per day`} points={daily.map((day) => ({ date: day.date, value: day[metric] }))} />
  );
  const isEmpty = METRICS.every((metric) => totals[metric] === 0);
  return (
    <>
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:gap-3 xl:grid-cols-6">
        {METRICS.map((metric) => (
          <div key={metric} className="flex flex-col-reverse justify-end rounded-3xl bg-surface px-5 py-4">
            <dt className="leading-tight text-muted">{labels[metric]}</dt>
            <dd className="text-3xl leading-tight font-bold tabular-nums">{totals[metric]}</dd>
          </div>
        ))}
      </dl>
      {isEmpty ? (
        <Notice tone="info">Nothing happened in this period yet. Comments, chats, and leads will appear here.</Notice>
      ) : (
        <>
          {chart("inbound")}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:gap-6 xl:grid-cols-2">
            {chart("comments")}
            {chart("newLeads")}
          </div>
          <details className="group rounded-4xl bg-surface p-5 lg:p-7">
            <summary className="flex min-h-11 list-none items-center justify-between text-xl font-bold">
              All numbers by day
              <Icon name="chevron" className="size-6 group-open:rotate-180" />
            </summary>
            <div tabIndex={0} role="group" aria-label="All numbers by day" className="mt-3 max-h-120 overflow-auto">
              <table className="w-full min-w-170 table-fixed text-right tabular-nums">
                <thead className="sticky top-0 bg-surface text-sm text-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-left font-semibold">
                      Day
                    </th>
                    {METRICS.map((metric) => (
                      <th key={metric} scope="col" className="px-3 py-2 font-semibold">
                        {labels[metric]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {daily.toReversed().map((day) => (
                    <tr key={day.date} className="border-t border-line">
                      <th scope="row" className="px-3 py-2 text-left font-medium whitespace-nowrap">
                        {formatDay(day.date)}
                      </th>
                      {METRICS.map((metric) => (
                        <td key={metric} className="px-3 py-2">
                          {day[metric]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:gap-6 xl:grid-cols-2">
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
