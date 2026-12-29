const istDateTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  dateStyle: "medium",
  timeStyle: "short",
});

/** Dates are stored in UTC and always shown in IST. */
export function formatIst(value: Date | string): string {
  return istDateTime.format(new Date(value));
}

const istClock = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", timeStyle: "short" });

/** The time of day alone, such as 6:38 pm. */
export const formatClock = (value: Date | string | number): string => istClock.format(new Date(value));

const istSortable = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "short" });

/** 2026-12-29 14:42 in India, which spreadsheets sort correctly. */
export const istStamp = (value: Date): string => istSortable.format(value);

/** The value of a date and time field, read as time in India. */
export const parseIst = (local: string): Date | null => {
  const date = new Date(`${local}:00+05:30`);
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) && !Number.isNaN(date.getTime()) ? date : null;
};
export const toIstField = (value: Date | string): string => istStamp(new Date(value)).replace(" ", "T");

const istFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "long",
  hour: "2-digit",
  hourCycle: "h23",
});

/** Date as YYYY-MM-DD, weekday, and hour in India. */
export function istParts(value: Date): { date: string; weekday: string; hour: number } {
  const parts = Object.fromEntries(istFormat.formatToParts(value).map((part) => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, weekday: parts.weekday, hour: Number(parts.hour) };
}

export function secondsFromNow(seconds: number, now = new Date()): Date {
  return new Date(now.getTime() + seconds * 1000);
}

/** Moves a YYYY-MM-DD date by whole days. */
export function addDays(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/** The moment when this date begins in India. */
export const startOfIstDay = (date: string): Date => new Date(`${date}T00:00:00+05:30`);
