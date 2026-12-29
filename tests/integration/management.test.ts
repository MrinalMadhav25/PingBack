import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { InstagramError } from "@/lib/instagram/errors";
import { handlers } from "@/lib/jobs/handlers";
import { stopIfRefused } from "@/lib/services/accounts";
import { cleanUp } from "@/lib/services/daily";
import { createFaq, deleteFaq, listEnabledFaqs, updateFaq } from "@/lib/services/faqs";
import { deleteContact, exportLeads, getLead, listLeads, updateLead } from "@/lib/services/leads-admin";
import { retryCommentReply, retryJob } from "@/lib/services/retry";
import { answer, newId, scripts, setup } from "../helpers/chat";

const DAY = 86_400_000;
const testId = randomUUID();
const commentIds: string[] = [];

afterAll(async () => {
  await db().job.deleteMany({ where: { OR: [testId, ...commentIds].map((id) => ({ dedupeKey: { contains: id } })) } });
  await db().inboundEvent.deleteMany({ where: { OR: [testId, ...commentIds].map((id) => ({ dedupeKey: { contains: id } })) } });
  await db().businessFaq.deleteMany({ where: { question: { contains: testId } } });
});

async function withLead() {
  const test = await setup();
  await test.receive(test.message("Hello"));
  const { contact } = await test.chat();
  return { ...test, contact, lead: contact.lead! };
}

async function withComment(change: object = {}) {
  const test = await withLead();
  const igCommentId = newId();
  commentIds.push(igCommentId);
  const comment = await db().commentEvent.create({
    data: {
      accountId: test.account.id,
      igCommentId,
      contactId: test.contact.id,
      username: "riya",
      text: "Price?",
      commentedAt: new Date(),
      source: "WEBHOOK",
      outcome: "MATCHED",
      publicReplyText: "See your DMs",
      publicReplyStatus: "SENT",
      dmStatus: "SENT",
      ...change,
    },
  });
  return { ...test, comment };
}

describe.concurrent("leads", () => {
  it("keeps what the owner wrote when the customer says something else", async () => {
    const { account, customer, lead, say } = await withLead();
    const edited = await updateLead(account, lead.id, { values: { name: "Asha", area: "Bandra" } });
    expect(edited.lockedFields.sort()).toEqual(["area", "name"]);
    scripts.set(customer, { calls: 0, run: () => answer("Thanks!", { lead: { name: "Riya", occasion: "birthday" } }) });
    await say("I am Riya, for a birthday");
    const after = await getLead(account.id, lead.id);
    expect(after.values).toMatchObject({ name: "Asha", area: "Bandra" });
  });

  it("qualifies a lead that the owner completes, and lets the owner choose any status", async () => {
    const { account, lead } = await withLead();
    const values = { name: "Asha", phone: "98765 43210", productInterest: "Brownies" };
    const qualified = await updateLead(account, lead.id, { values });
    expect(qualified).toMatchObject({ status: "QUALIFIED", values: { phone: "+919876543210" } });
    expect(qualified.qualifiedAt).not.toBeNull();
    expect(await updateLead(account, lead.id, { status: "WON" })).toMatchObject({ status: "WON" });
    expect(await updateLead(account, lead.id, { status: "NEW" })).toMatchObject({ status: "NEW" });
  });

  it("lists a customer only after they show interest or the owner decides the outcome", async () => {
    const [{ account, lead }, other] = await Promise.all([withLead(), withLead()]);
    const count = async (id: string) => (await listLeads(id, { q: "", limit: 50 })).items.length;
    await updateLead(account, lead.id, { values: { name: "Asha" } });
    expect(await count(account.id)).toBe(0);
    expect(await exportLeads(account.id, { q: "" })).not.toContain("Asha");
    await updateLead(account, lead.id, { values: { productInterest: "Brownies" } });
    expect(await count(account.id)).toBe(1);
    expect(await count(other.account.id)).toBe(0);
    await updateLead(other.account, other.lead.id, { status: "LOST" });
    expect(await count(other.account.id)).toBe(1);
  });

  it("saves nothing when one value is wrong, and unlocks an emptied field", async () => {
    const { account, lead } = await withLead();
    await expect(updateLead(account, lead.id, { values: { name: "Asha", phone: "123" } })).rejects.toMatchObject({
      code: "VALIDATION",
    });
    expect((await getLead(account.id, lead.id)).values.name ?? null).toBeNull();
    await updateLead(account, lead.id, { values: { name: "Asha" } });
    expect((await updateLead(account, lead.id, { values: { name: "" } })).lockedFields).toEqual([]);
  });

  it("finds by phone, name, and status, only in this account, and exports the same leads", async () => {
    const [{ account, lead }, other] = await Promise.all([withLead(), withLead()]);
    await updateLead(account, lead.id, { values: { name: "Asha", phone: "9876543210", productInterest: "Brownies" } });
    const find = async (q: string, status?: "QUALIFIED" | "LOST") =>
      (await listLeads(account.id, { q, status, limit: 50 })).items.map((item) => item.id);
    expect(await find("98765 43210")).toEqual([lead.id]);
    expect(await find("asha", "QUALIFIED")).toEqual([lead.id]);
    expect(await find("asha", "LOST")).toEqual([]);
    expect(await find("")).toEqual([lead.id]);
    expect(await exportLeads(account.id, { q: "asha" })).toContain("Brownies");
    expect(await exportLeads(account.id, { q: "nobody" })).not.toContain("Brownies");
    await expect(getLead(account.id, other.lead.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe.concurrent("deleting a customer", () => {
  it("removes the chat, the lead, and everything they wrote, and keeps the comment answered", async () => {
    const { account, contact, customer, comment, chat } = await withComment();
    const { id: chatId } = await chat();
    await deleteContact(account.id, contact.id);
    expect(await db().contact.findUnique({ where: { id: contact.id } })).toBeNull();
    expect(await db().conversation.findUnique({ where: { id: chatId } })).toBeNull();
    expect(await db().lead.count({ where: { contactId: contact.id } })).toBe(0);
    expect(await db().commentEvent.findUnique({ where: { id: comment.id } })).toMatchObject({
      text: "",
      username: null,
      outcome: "MATCHED",
    });
    const events = await db().inboundEvent.findMany({ where: { dedupeKey: { contains: customer } } });
    expect(events.length).toBeGreaterThan(0);
    expect(events.every((event) => JSON.stringify(event.payload) === "{}")).toBe(true);
  });

  it("does not reach another account's customer", async () => {
    const [one, two] = await Promise.all([withLead(), withLead()]);
    await expect(deleteContact(one.account.id, two.contact.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe.concurrent("retry", () => {
  it("queues only the failed reply again, once, and leaves the other alone", async () => {
    const { account, comment } = await withComment({ publicReplyStatus: "FAILED", publicReplyError: "x" });
    await expect(retryCommentReply(account, comment.id, "dm")).rejects.toMatchObject({ code: "CONFLICT" });
    const results = await Promise.allSettled([
      retryCommentReply(account, comment.id, "public"),
      retryCommentReply(account, comment.id, "public"),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const jobs = await db().job.findMany({ where: { dedupeKey: { contains: comment.igCommentId } } });
    expect(jobs.map((job) => job.type)).toEqual(["comment.public_reply"]);
    expect(jobs[0].payload).toMatchObject({ text: "See your DMs" });
    await handlers["comment.public_reply"](jobs[0]);
    expect(await db().commentEvent.findUnique({ where: { id: comment.id } })).toMatchObject({
      publicReplyStatus: "SENT",
      dmStatus: "SENT",
    });
  });

  it("runs only a failed job again", async () => {
    const job = await db().job.create({
      data: { type: "test.none", payload: {}, dedupeKey: `retry:${testId}`, status: "FAILED", attempts: 5, lastError: "x" },
    });
    await retryJob(job.id);
    expect(await db().job.findUnique({ where: { id: job.id } })).toMatchObject({ attempts: 0, lastError: null });
    await db().job.update({ where: { id: job.id }, data: { status: "DONE", finishedAt: new Date() } });
    await expect(retryJob(job.id)).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe.concurrent("daily upkeep", () => {
  it("sends one alert when Instagram refuses the token, however often it does", async () => {
    const { account } = await setup();
    const refused = new InstagramError("invalid_token", "Refused");
    await Promise.all([1, 2, 3].map(() => stopIfRefused(account.id, refused)));
    expect(await db().instagramAccount.findUnique({ where: { id: account.id } })).toMatchObject({ status: "TOKEN_INVALID" });
    const alerts = await db().job.findMany({ where: { type: "alert.send", dedupeKey: { contains: account.id } } });
    expect(alerts.map((job) => job.payload)).toEqual([{ event: "token", accountId: account.id, problem: "invalid" }]);
  });

  it("deletes old finished work and keeps the rest", async () => {
    const old = (days: number) => new Date(Date.now() - days * DAY);
    const job = (name: string, status: "DONE" | "FAILED", days: number) => ({
      type: "test.none",
      payload: {},
      dedupeKey: `${name}:${testId}`,
      status,
      finishedAt: old(days),
    });
    await db().job.createMany({ data: [job("old", "DONE", 4), job("new", "DONE", 1), job("failed", "FAILED", 4)] });
    const event = (name: string, days: number, processed: boolean) => ({
      dedupeKey: `${name}:${testId}`,
      kind: "MESSAGE" as const,
      source: "WEBHOOK" as const,
      payload: {},
      receivedAt: old(days),
      processedAt: processed ? old(days) : null,
    });
    await db().inboundEvent.createMany({ data: [event("old", 15, true), event("new", 13, true), event("open", 15, false)] });
    await cleanUp();
    const where = { dedupeKey: { endsWith: testId, not: `retry:${testId}` } };
    const keys = (rows: { dedupeKey: string | null }[]) => rows.map((row) => row.dedupeKey!.split(":")[0]).sort();
    expect(keys(await db().job.findMany({ where }))).toEqual(["failed", "new"]);
    expect(keys(await db().inboundEvent.findMany({ where }))).toEqual(["new", "open"]);
  });
});

describe("FAQs", () => {
  let ids: string[];
  beforeAll(async () => {
    ids = [];
    for (const name of ["A", "B"]) {
      const faq = { question: `${name} ${testId}`, answer: "Yes.", enabled: true, alwaysHandover: name === "B" };
      ids.push((await createFaq(faq)).id);
    }
  });
  const mine = async () =>
    (await listEnabledFaqs()).filter((faq) => faq.question.includes(testId)).map((faq) => [faq.question[0], faq.handover]);

  it("gives the bot new, moved, and switched off FAQs at once", async () => {
    expect(await mine()).toEqual([["A", undefined], ["B", true]]);
    await updateFaq(ids[1], { move: "up" });
    expect(await mine()).toEqual([["B", true], ["A", undefined]]);
    await updateFaq(ids[0], { enabled: false });
    expect(await mine()).toEqual([["B", true]]);
    await deleteFaq(ids[1]);
    expect(await mine()).toEqual([]);
  });

  it("never lets the allergy answer be turned off or deleted", async () => {
    const allergy = await db().businessFaq.findFirstOrThrow({ where: { seedKey: "allergies" } });
    await expect(updateFaq(allergy.id, { enabled: false })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(deleteFaq(allergy.id)).rejects.toMatchObject({ code: "CONFLICT" });
  });
});
