import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { requireAccount } from "@/lib/services/accounts";

export const ACTIVITY_FILTERS = ["all", "matched", "problem", "ignored"] as const;
export type ActivityFilter = (typeof ACTIVITY_FILTERS)[number];

const where: Record<ActivityFilter, Prisma.CommentEventWhereInput> = {
  // Our own replies come back as comments. They would only repeat what each item shows.
  all: { outcome: { not: "IGNORED_OWN" } },
  matched: { outcome: "MATCHED" },
  problem: {
    OR: [{ publicReplyStatus: { in: ["FAILED", "UNKNOWN"] } }, { dmStatus: { in: ["FAILED", "UNKNOWN"] } }],
  },
  ignored: { outcome: { notIn: ["MATCHED", "PENDING", "IGNORED_OWN"] } },
};

export async function listActivity(input: {
  filter: ActivityFilter;
  ruleId?: string;
  cursor?: string;
  limit: number;
}) {
  const account = await requireAccount();
  const rows = await db().commentEvent.findMany({
    where: { accountId: account.id, ruleId: input.ruleId, ...where[input.filter] },
    orderBy: [{ commentedAt: "desc" }, { id: "desc" }],
    take: input.limit + 1,
    ...(input.cursor && { cursor: { id: input.cursor }, skip: 1 }),
    select: {
      id: true,
      username: true,
      text: true,
      commentedAt: true,
      source: true,
      outcome: true,
      matchedKeyword: true,
      publicReplyText: true,
      publicReplyStatus: true,
      publicReplyError: true,
      dmStatus: true,
      dmError: true,
      rule: { select: { name: true } },
      media: { select: { caption: true, permalink: true } },
    },
  });
  const items = rows.slice(0, input.limit);
  return { items, nextCursor: rows.length > input.limit ? items[items.length - 1].id : null };
}

export type ActivityItem = Awaited<ReturnType<typeof listActivity>>["items"][number];
