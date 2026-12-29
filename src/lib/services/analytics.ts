import "server-only";
import { pauseLabels } from "@/config/labels";
import type { LeadSource, PauseReason } from "@/generated/prisma/enums";
import { countByDay, lastDays, sumDays, type Metric, type Range } from "@/lib/analytics";
import { db } from "@/lib/db";
import { showsInterest } from "@/lib/services/leads";
import { istParts, startOfIstDay } from "@/lib/time";

const TOP_RULES = 5;

/** Counts everything since the start of the first day in India. Nothing is stored for it. */
export async function getAnalytics(accountId: string, range: Range, now = new Date()) {
  const days = lastDays(range, now);
  const since = startOfIstDay(days[0]);
  // Columns hold UTC without a time zone, so the start is compared the same way.
  const start = since.toISOString();

  const [events, leads, [funnel], rules, reasons] = await Promise.all([
    db().$queryRaw<{ date: string; metric: Metric; count: number }[]>`
      SELECT to_char("at" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS "date", "metric", count(*)::int AS "count"
      FROM (
        SELECT "commentedAt" AS "at", 'comments' AS "metric" FROM "CommentEvent"
        WHERE "accountId" = ${accountId} AND "outcome" = 'MATCHED' AND "commentedAt" >= ${start}::timestamp
        UNION ALL
        SELECT m."sentAt", CASE m."sender" WHEN 'CUSTOMER' THEN 'inbound' WHEN 'BOT' THEN 'botReplies' ELSE 'humanReplies' END
        FROM "Message" m
        JOIN "Conversation" v ON v."id" = m."conversationId"
        JOIN "Contact" c ON c."id" = v."contactId"
        WHERE c."accountId" = ${accountId} AND m."sentAt" >= ${start}::timestamp
          AND (m."sender" = 'CUSTOMER' OR (m."status" = 'SENT' AND m."purpose" <> 'COMMENT_DM'))
      ) found
      GROUP BY 1, 2`,
    db().lead.findMany({
      where: { contact: { accountId }, ...showsInterest, AND: { OR: [{ createdAt: { gte: since } }, { qualifiedAt: { gte: since } }] } },
      select: { createdAt: true, qualifiedAt: true, source: true },
    }),
    // Counts people, not comments, and only people from the step before, so no step can grow.
    db().$queryRaw<{ commented: number; gotDm: number; replied: number; qualified: number; won: number }[]>`
      WITH people AS (
        SELECT "contactId", bool_or("dmStatus" = 'SENT') AS "gotDm", min("commentedAt") AS "firstAt"
        FROM "CommentEvent"
        WHERE "accountId" = ${accountId} AND "outcome" = 'MATCHED' AND "contactId" IS NOT NULL AND "commentedAt" >= ${start}::timestamp
        GROUP BY "contactId"
      ), steps AS (
        SELECT p."gotDm", l."status", l."qualifiedAt",
          p."gotDm" AND EXISTS (
            SELECT 1 FROM "Message" m JOIN "Conversation" v ON v."id" = m."conversationId"
            WHERE v."contactId" = p."contactId" AND m."sender" = 'CUSTOMER' AND m."sentAt" > p."firstAt"
          ) AS "replied"
        FROM people p LEFT JOIN "Lead" l ON l."contactId" = p."contactId"
      )
      SELECT count(*)::int AS "commented",
        count(*) FILTER (WHERE "gotDm")::int AS "gotDm",
        count(*) FILTER (WHERE "replied")::int AS "replied",
        count(*) FILTER (WHERE "replied" AND ("qualifiedAt" IS NOT NULL OR "status" = 'WON'))::int AS "qualified",
        count(*) FILTER (WHERE "replied" AND "status" = 'WON')::int AS "won"
      FROM steps`,
    db().$queryRaw<{ name: string; count: number }[]>`
      SELECT coalesce(r."name", 'Deleted rule') AS "name", count(*)::int AS "count"
      FROM "CommentEvent" e LEFT JOIN "AutomationRule" r ON r."id" = e."ruleId"
      WHERE e."accountId" = ${accountId} AND e."outcome" = 'MATCHED' AND e."commentedAt" >= ${start}::timestamp
      GROUP BY r."id", r."name" ORDER BY 2 DESC, 1 LIMIT ${TOP_RULES}`,
    // The reason on the chat changes when the owner replies. The bot's message keeps the first one.
    db().$queryRaw<{ reason: PauseReason; count: number }[]>`
      SELECT m."llmMeta"->>'handover' AS "reason", count(*)::int AS "count"
      FROM "Message" m
      JOIN "Conversation" v ON v."id" = m."conversationId"
      JOIN "Contact" c ON c."id" = v."contactId"
      WHERE c."accountId" = ${accountId} AND m."sentAt" >= ${start}::timestamp AND m."sender" = 'BOT'
        AND m."llmMeta"->>'handover' IS NOT NULL
      GROUP BY 1 ORDER BY 2 DESC, 1`,
  ]);

  const newLeads = leads.filter((lead) => lead.createdAt >= since);
  const daily = countByDay(days, [
    ...events,
    ...newLeads.map((lead) => ({ date: istParts(lead.createdAt).date, metric: "newLeads" as const, count: 1 })),
    ...leads.flatMap(({ qualifiedAt }) =>
      qualifiedAt && qualifiedAt >= since ? [{ date: istParts(qualifiedAt).date, metric: "qualified" as const, count: 1 }] : [],
    ),
  ]);
  const from = (source: LeadSource) => newLeads.filter((lead) => lead.source === source).length;
  return {
    totals: sumDays(daily),
    daily,
    funnel,
    leadsBySource: { comment: from("COMMENT"), dm: from("DM") },
    topRules: rules,
    handoverReasons: reasons.map(({ reason, count }) => ({ name: pauseLabels[reason] ?? reason, count })),
  };
}
export type Analytics = Awaited<ReturnType<typeof getAnalytics>>;
