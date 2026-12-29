import { z } from "zod";
import { addDays } from "@/lib/time";

/** Months are YYYY-MM and dates are YYYY-MM-DD, both in India. */
export const monthInput = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, "Choose a month.");
export const isMonth = (value: string | null): value is string => monthInput.safeParse(value).success;

export function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

/** Full weeks from Monday to Sunday that cover the month. */
export function monthWeeks(month: string): string[][] {
  const first = `${month}-01`;
  const daysSinceMonday = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const weeks: string[][] = [];
  for (let day = addDays(first, -daysSinceMonday); day < `${shiftMonth(month, 1)}-01`; day = addDays(day, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, index) => addDays(day, index)));
  }
  return weeks;
}

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", ...options });
  return (date: string) => formatter.format(new Date(`${date}T00:00:00Z`));
};
export const formatDay = format({ weekday: "short", day: "numeric", month: "short" });
export const formatShortDay = format({ day: "numeric", month: "short" });
const formatMonthOf = format({ month: "long", year: "numeric" });
export const formatMonth = (month: string): string => formatMonthOf(`${month}-01`);
export const formatWeekday = format({ weekday: "short" });
/** 3 Jan 2027 */
export const formatDate = format({ dateStyle: "medium" });
