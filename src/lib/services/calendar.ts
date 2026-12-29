import "server-only";
import { shiftMonth } from "@/lib/calendar";
import { db } from "@/lib/db";
import { istParts, startOfIstDay } from "@/lib/time";

/** The month's posts by day in India. A published post counts on the day it went live. */
export async function getCalendar(accountId: string, month: string) {
  const inMonth = { gte: startOfIstDay(`${month}-01`), lt: startOfIstDay(`${shiftMonth(month, 1)}-01`) };
  const posts = await db().scheduledPost.findMany({
    where: { accountId, OR: [{ publishedAt: inMonth }, { publishedAt: null, scheduledAt: inMonth }] },
    select: { id: true, type: true, status: true, caption: true, publishedAt: true, scheduledAt: true },
  });
  const dated = posts.map(({ publishedAt, scheduledAt, caption, ...post }) => ({
    ...post,
    time: (publishedAt ?? scheduledAt)!, // The search needs one of them.
    caption: caption ?? "",
  }));
  const days = new Map<string, typeof dated>();
  for (const post of dated.sort((a, b) => a.time.getTime() - b.time.getTime())) {
    const { date } = istParts(post.time);
    days.set(date, [...(days.get(date) ?? []), post]);
  }
  return { days: [...days].map(([date, items]) => ({ date, posts: items })) };
}
export type Calendar = Awaited<ReturnType<typeof getCalendar>>;
export type CalendarPost = Calendar["days"][number]["posts"][number];
