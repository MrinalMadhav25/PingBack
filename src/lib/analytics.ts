import { addDays, istParts } from "@/lib/time";

export const RANGES = [7, 30, 90] as const;
export type Range = (typeof RANGES)[number];

export const METRICS = ["comments", "inbound", "botReplies", "humanReplies", "newLeads", "qualified"] as const;
export type Metric = (typeof METRICS)[number];
export type DayCounts = { date: string } & Record<Metric, number>;

/** The last days in India, oldest first, including today. */
export function lastDays(count: number, now: Date): string[] {
  const today = istParts(now).date;
  return Array.from({ length: count }, (_, index) => addDays(today, index + 1 - count));
}

/** One row for each day, with zeros where nothing happened. */
export function countByDay(days: string[], found: { date: string; metric: Metric; count: number }[]): DayCounts[] {
  const rows = new Map(
    days.map((date) => [date, { date, comments: 0, inbound: 0, botReplies: 0, humanReplies: 0, newLeads: 0, qualified: 0 }]),
  );
  for (const { date, metric, count } of found) {
    const row = rows.get(date);
    if (row) row[metric] += count;
  }
  return [...rows.values()];
}

export function sumDays(daily: DayCounts[]): Record<Metric, number> {
  const totals = { comments: 0, inbound: 0, botReplies: 0, humanReplies: 0, newLeads: 0, qualified: 0 };
  for (const day of daily) for (const metric of METRICS) totals[metric] += day[metric];
  return totals;
}

/** The top of a chart: the next round number, so that the axis is easy to read. */
export function roundUp(value: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(value, 1)));
  return [1, 2, 3, 4, 5, 6, 8, 10].map((step) => step * power).find((step) => step >= value)!;
}
