import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { getAnalytics } from "@/lib/services/analytics";
import { getCalendar } from "@/lib/services/calendar";
import { newId, setup } from "../helpers/chat";

// Everything belongs to the test account, which the helper deletes with all its rows.
describe("calendar", () => {
  it("puts posts on their day in India, without other months, other accounts, or undated drafts", async () => {
    const [{ account }, other] = await Promise.all([setup(), setup()]);
    const post = (caption: string, data: object, accountId = account.id) => ({ accountId, type: "IMAGE" as const, caption, ...data });
    await db().scheduledPost.createMany({
      data: [
        post("half past midnight", { status: "SCHEDULED", scheduledAt: new Date("2027-01-04T19:00:00Z") }),
        post("first minute", { status: "CANCELLED", scheduledAt: new Date("2026-12-31T18:30:00Z") }),
        post("last minute", { status: "FAILED", scheduledAt: new Date("2027-01-31T18:29:00Z") }),
        post("month before", { status: "SCHEDULED", scheduledAt: new Date("2026-12-31T18:29:00Z") }),
        post("month after", { status: "SCHEDULED", scheduledAt: new Date("2027-01-31T18:30:00Z") }),
        post("published late", { status: "PUBLISHED", scheduledAt: new Date("2027-01-04T18:29:00Z"), publishedAt: new Date("2027-01-04T18:31:00Z") }),
        post("undated draft", { status: "DRAFT" }),
        post("other account", { status: "SCHEDULED", scheduledAt: new Date("2027-01-10T10:00:00Z") }, other.account.id),
      ],
    });
    const { days } = await getCalendar(account.id, "2027-01");
    expect(days.map((day) => [day.date, ...day.posts.map((item) => item.caption)])).toEqual([
      ["2027-01-01", "first minute"],
      ["2027-01-05", "published late", "half past midnight"],
      ["2027-01-31", "last minute"],
    ]);
  });
});

describe("analytics", () => {
  const now = new Date("2026-12-29T12:00:00Z");
  const firstMoment = new Date("2026-12-22T18:30:00Z"); // 23 December begins in India.
  const justBefore = new Date(firstMoment.getTime() - 1);

  it("shows zeros for an empty account", async () => {
    const { account } = await setup();
    const result = await getAnalytics(account.id, 30, now);
    expect(result.daily).toHaveLength(30);
    expect(Object.values(result.totals)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(result.funnel).toEqual({ commented: 0, gotDm: 0, replied: 0, qualified: 0, won: 0 });
    expect([result.topRules, result.handoverReasons]).toEqual([[], []]);
  });

  it("matches direct counts for the same days in India", async () => {
    const { account } = await setup();
    const accountId = account.id;
    const rule = await db().automationRule.create({ data: { accountId, name: "Cake", keywords: ["cake"], publicReplies: ["Hi"], dmText: "Hi" } });

    type Person = {
      lead: Omit<Prisma.LeadUncheckedCreateInput, "contactId">;
      comments?: { at: Date; dm?: boolean; deletedRule?: boolean }[];
      messages?: Omit<Prisma.MessageUncheckedCreateInput, "conversationId">[];
    };
    async function person({ lead, comments = [], messages = [] }: Person) {
      const contact = await db().contact.create({
        data: { accountId, igsid: newId(), lead: { create: lead }, conversation: { create: {} } },
        include: { conversation: true },
      });
      await db().message.createMany({ data: messages.map((item) => ({ ...item, conversationId: contact.conversation!.id })) });
      await db().commentEvent.createMany({
        data: comments.map(({ at, dm = true, deletedRule }) => ({
          accountId, contactId: contact.id, igCommentId: randomUUID(), text: "cake", commentedAt: at, source: "WEBHOOK" as const,
          outcome: "MATCHED" as const, ruleId: deletedRule ? null : rule.id, dmStatus: dm ? ("SENT" as const) : ("FAILED" as const),
        })),
      });
    }
    const at = (day: number, hour = 10) => new Date(Date.UTC(2026, 11, day, hour));
    const says = (sentAt: Date) => ({ sender: "CUSTOMER" as const, sentAt });
    await Promise.all([
      // Commented twice, wrote back, qualified, and bought.
      person({
        lead: { source: "COMMENT", status: "WON", productInterest: "Cake", createdAt: firstMoment, qualifiedAt: at(26) },
        comments: [{ at: firstMoment }, { at: at(25) }],
        messages: [says(at(25, 19)), { sender: "BOT", purpose: "COMMENT_DM", sentAt: at(25) }, { sender: "BOT", sentAt: at(26) }],
      }),
      // Commented before the period only. Qualified inside it.
      person({
        lead: { source: "COMMENT", productInterest: "Cake", createdAt: justBefore, qualifiedAt: at(27) },
        comments: [{ at: justBefore }],
        messages: [says(justBefore), says(firstMoment)],
      }),
      // The DM failed, so writing in anyway does not count as an answer to it.
      person({ lead: { source: "COMMENT", createdAt: at(28) }, comments: [{ at: at(28), dm: false, deletedRule: true }], messages: [says(at(28, 11))] }),
      // Came by DM and was handed over. The reason stays, although the owner replied.
      person({
        lead: { source: "DM", phone: "+919876543210", createdAt: at(29) },
        messages: [
          says(at(29)),
          { sender: "BOT", purpose: "HANDOVER", llmMeta: { handover: "ALLERGY" }, sentAt: at(29) },
          { sender: "BOT", status: "FAILED", sentAt: at(29) },
          { sender: "HUMAN", purpose: "MANUAL", sentAt: at(29, 11) },
        ],
      }),
    ]);

    const result = await getAnalytics(accountId, 7, now);
    const since = { gte: firstMoment };
    const chat = { conversation: { contact: { accountId } } };
    const [comments, inbound] = await Promise.all([
      db().commentEvent.count({ where: { accountId, outcome: "MATCHED", commentedAt: since } }),
      db().message.count({ where: { ...chat, sender: "CUSTOMER", sentAt: since } }),
    ]);
    expect(result.totals).toEqual({ comments, inbound, botReplies: 2, humanReplies: 1, newLeads: 2, qualified: 2 });
    expect([comments, inbound]).toEqual([3, 4]);
    expect(result.daily.map((day) => day.comments)).toEqual([1, 0, 1, 0, 0, 1, 0]);
    // 25 December 19:00 UTC is already the 26th in India.
    expect(result.daily.map((day) => day.inbound)).toEqual([1, 0, 0, 1, 0, 1, 1]);
    expect(result.funnel).toEqual({ commented: 2, gotDm: 1, replied: 1, qualified: 1, won: 1 });
    expect(result.leadsBySource).toEqual({ comment: 1, dm: 1 });
    expect(result.topRules).toEqual([{ name: "Cake", count: 2 }, { name: "Deleted rule", count: 1 }]);
    expect(result.handoverReasons).toEqual([{ name: "Allergy question", count: 1 }]);
  });
});
