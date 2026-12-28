import { randomInt } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { fixedTexts } from "@/config/business";
import { CHAT } from "@/config/limits";
import { encryptSecret } from "@/lib/crypto";
import { db } from "@/lib/db";
import { InstagramError } from "@/lib/instagram/errors";
import { mockInstagram } from "@/lib/instagram/mock";
import type { MessageEventData } from "@/lib/instagram/normalize";
import { handlers } from "@/lib/jobs/handlers";
import { RescheduleJob, RetryJob } from "@/lib/jobs/types";
import { defaultAnswer, mockLlm } from "@/lib/llm/mock";
import { LlmError } from "@/lib/llm/types";
import { checkAccess } from "@/lib/services/accounts";
import { resumeChat } from "@/lib/services/conversations";
import { ingestEvents } from "@/lib/services/ingest";
import { pollChats } from "@/lib/services/polling";

// Every test has its own account and customer, so they run at the same time.
const accountIds: string[] = [];
const customerIds: string[] = [];
const newId = () => `98${Date.now()}${randomInt(100_000, 999_999)}`;
const HOUR = 3_600_000;

/** The pretend AI finds the script of a test by the customer ID that each message contains. */
type Script = (allText: string, call: number) => unknown;
const scripts = new Map<string, { run: Script; calls: number }>();
mockLlm.answer = ({ turns }) => {
  const text = turns.map((turn) => turn.text).join("\n");
  const script = [...scripts].find(([id]) => text.includes(id))?.[1];
  return script ? script.run(text, ++script.calls) : defaultAnswer(text);
};
const failures = new Map<string, () => InstagramError | undefined>();
mockInstagram.beforeReply = ({ to }) => {
  const error = failures.get(to)?.();
  if (error) throw error;
};
const sentTo = (customer: string) => mockInstagram.sent.filter((item) => item.to === customer).map((item) => item.text);
const answer = (reply: string, change: object = {}) => ({ ...defaultAnswer(""), reply, ...change });

async function setup(change: { aiRepliesSince?: Date | null } = {}) {
  const account = await db().instagramAccount.create({
    data: {
      igUserId: newId(),
      username: "test.bakery",
      tokenEncrypted: encryptSecret("test-token"),
      tokenIssuedAt: new Date(),
      connectedAt: new Date(Date.now() - 48 * HOUR),
      aiRepliesSince: new Date(Date.now() - 48 * HOUR),
      nextDmPollAt: new Date(Date.now() + 24 * HOUR),
      ...change,
    },
  });
  const customer = newId();
  accountIds.push(account.id);
  customerIds.push(customer);
  const message = (text: string | null, more: Partial<MessageEventData> = {}): MessageEventData => ({
    kind: "MESSAGE",
    igAccountId: account.igUserId,
    messageId: `${customer}${randomInt(100_000, 999_999)}`,
    threadId: null,
    fromId: customer,
    username: null,
    type: "TEXT",
    text: text && `${text} ${customer}`,
    attachmentUrl: null,
    deleted: false,
    at: new Date().toISOString(),
    ...more,
  });
  /** Saves messages one after the other, without answering them yet. */
  const receive = async (...events: MessageEventData[]) => {
    for (const event of events) {
      await ingestEvents([event], "WEBHOOK");
      const key = `event:message:${event.messageId}${event.deleted ? ":deleted" : ""}`;
      const job = await db().job.findUniqueOrThrow({ where: { dedupeKey: key } });
      await handlers[job.type](job);
    }
  };
  const chat = () =>
    db().conversation.findFirstOrThrow({
      where: { contact: { accountId: account.id, igsid: customer } },
      include: { messages: { orderBy: { createdAt: "asc" } }, contact: { include: { lead: true } } },
    });
  const jobs = async (type: string) => {
    const { id, messages } = await chat();
    const ids = [id, ...messages.map((item) => item.id)];
    return db().job.findMany({
      where: { type, OR: ids.map((value) => ({ dedupeKey: { contains: value } })) },
      orderBy: { createdAt: "asc" },
    });
  };
  const runAll = async (type: string) => {
    for (const job of await jobs(type)) await handlers[job.type](job);
  };
  /** Receives one message and answers it. */
  const say = async (text: string) => {
    await receive(message(text));
    const newest = (await jobs("conversation.reply")).at(-1)!;
    await handlers[newest.type](newest);
  };
  return { account, customer, message, receive, chat, jobs, runAll, say };
}

afterAll(async () => {
  const chats = await db().conversation.findMany({
    where: { contact: { accountId: { in: accountIds } } },
    select: { id: true, contactId: true, messages: { select: { id: true } } },
  });
  const ids = [...customerIds, ...accountIds, ...chats.flatMap((c) => [c.id, c.contactId, ...c.messages.map((m) => m.id)])];
  await Promise.all([
    db().job.deleteMany({ where: { OR: ids.map((id) => ({ dedupeKey: { contains: id } })) } }),
    db().inboundEvent.deleteMany({ where: { OR: customerIds.map((id) => ({ dedupeKey: { contains: id } })) } }),
    db().instagramAccount.deleteMany({ where: { id: { in: accountIds } } }),
  ]);
  await db().$disconnect();
});

describe.concurrent("chat replies", () => {
  it("answers a message and keeps the chat, contact, and lead", async () => {
    const t = await setup();
    const event = t.message("price?");
    await t.receive(event);
    expect(await ingestEvents([event], "POLLING")).toBe(0);
    const [job] = await t.jobs("conversation.reply");
    expect(job.runAt.getTime() - job.createdAt.getTime()).toBeGreaterThan(5000);
    await t.runAll("conversation.reply");
    const chat = await t.chat();
    await db().job.findUniqueOrThrow({ where: { dedupeKey: `profile:${chat.contactId}` } }).then((j) => handlers[j.type](j));

    expect(sentTo(t.customer)).toEqual(["Red velvet is Rs 800 per half kg."]);
    expect(chat).toMatchObject({
      unreadCount: 1,
      needsAttention: false,
      replyLockToken: null,
      lastMessagePreview: "Red velvet is Rs 800 per half kg.",
      contact: { lead: { source: "DM", status: "ENGAGED" } },
    });
    expect(chat.messages.map((m) => [m.sender, m.status])).toEqual([["CUSTOMER", "SENT"], ["BOT", "SENT"]]);
    expect(chat.messages[1].igMessageId).toBeTruthy();
    expect((await t.chat()).contact.username).toBe("mock.customer");
  });

  it("gives three quick messages one reply that has seen them all", async () => {
    const t = await setup();
    let seen = "";
    scripts.set(t.customer, { calls: 0, run: (text) => ((seen = text), answer("Got it")) });
    await t.receive(t.message("one"), t.message("two"), t.message("three"));
    await t.runAll("conversation.reply");
    expect(sentTo(t.customer)).toEqual(["Got it"]);
    expect(seen).toMatch(/one[\s\S]*two[\s\S]*three/);
  });

  it("sends one reply when two workers run the same job", async () => {
    const t = await setup();
    await t.receive(t.message("hello"));
    const [job] = await t.jobs("conversation.reply");
    const results = await Promise.allSettled([handlers[job.type](job), handlers[job.type](job)]);
    const lost = results.filter((r) => r.status === "rejected");
    expect(lost.every((r) => r.reason instanceof RescheduleJob)).toBe(true);
    await handlers[job.type](job);
    expect(sentTo(t.customer)).toHaveLength(1);
  });

  it("stays quiet when everything is paused while the AI is writing", async () => {
    const t = await setup();
    scripts.set(t.customer, {
      calls: 0,
      run: async () => {
        await db().instagramAccount.update({ where: { id: t.account.id }, data: { botEnabled: false } });
        return answer("Too late");
      },
    });
    await t.receive(t.message("hello"));
    await t.runAll("conversation.reply");
    expect(sentTo(t.customer)).toEqual([]);
    expect((await t.chat()).messages[1]).toMatchObject({ status: "SKIPPED", error: "The bot was paused." });
  });

  it("stays quiet when the 24-hour window closes while the AI is writing", async () => {
    const t = await setup();
    scripts.set(t.customer, {
      calls: 0,
      run: async () => {
        const { id } = await t.chat();
        await db().conversation.update({ where: { id }, data: { lastInboundAt: new Date(Date.now() - 24 * HOUR) } });
        return answer("Too late");
      },
    });
    await t.receive(t.message("hello"));
    await t.runAll("conversation.reply");
    expect(sentTo(t.customer)).toEqual([]);
    expect((await t.chat()).messages[1].status).toBe("SKIPPED");
  });

  it("saves but never answers while AI replies are off, or for older messages", async () => {
    const [off, late] = await Promise.all([setup({ aiRepliesSince: null }), setup({ aiRepliesSince: new Date() })]);
    await Promise.all([
      off.receive(off.message("hello")),
      late.receive(late.message("hello", { at: new Date(Date.now() - HOUR).toISOString() })),
    ]);
    for (const t of [off, late]) {
      expect((await t.chat()).messages).toHaveLength(1);
      expect(await t.jobs("conversation.reply")).toHaveLength(0);
    }
  });

  it("asks for text after a photo, and never answers reactions or deleted messages", async () => {
    const [photo, unsent] = await Promise.all([setup(), setup()]);
    const image = photo.message(null, { type: "IMAGE", attachmentUrl: "https://example.com/i.jpg" });
    await photo.receive(image);
    await photo.runAll("conversation.reply");
    expect(sentTo(photo.customer)).toEqual([fixedTexts.textOnly.en]);
    const { igAccountId, messageId, fromId } = image;
    await ingestEvents([{ kind: "REACTION", igAccountId, messageId, fromId, emoji: "❤", at: image.at }], "WEBHOOK");
    const job = await db().job.findFirstOrThrow({ where: { dedupeKey: { startsWith: `event:reaction:${messageId}` } } });
    await handlers[job.type](job);
    expect((await photo.chat()).messages[0].reaction).toBe("❤");
    expect(await photo.jobs("conversation.reply")).toHaveLength(1);

    const secret = unsent.message("my secret");
    await unsent.receive(secret, { ...secret, text: null, deleted: true });
    await unsent.runAll("conversation.reply");
    expect(sentTo(unsent.customer)).toEqual([]);
    expect((await unsent.chat()).messages[0]).toMatchObject({ text: null, deletedAt: expect.any(Date) });
    expect(await db().inboundEvent.count({ where: { dedupeKey: `message:${secret.messageId}` } })).toBe(0);
  });

  it("uses the safe fallback after two wrong prices, and flags the chat", async () => {
    const t = await setup();
    scripts.set(t.customer, { calls: 0, run: () => answer("Only Rs 99 for you!") });
    await t.receive(t.message("discount?"));
    await t.runAll("conversation.reply");
    expect(scripts.get(t.customer)?.calls).toBe(2);
    expect(sentTo(t.customer)).toEqual([fixedTexts.fallback.en]);
    expect(await t.chat()).toMatchObject({ needsAttention: true, botPaused: true, pauseReason: "BOT_ERROR" });
  });

  it("says goodbye once, stays quiet for thanks, and answers a new question", async () => {
    const t = await setup();
    const states = ["finished", "finished", "continue"];
    scripts.set(t.customer, { calls: 0, run: (_text, call) => answer(`Reply ${call}`, { chatState: states[call - 1] }) });
    await t.say("perfect, thanks");
    expect(await t.chat()).toMatchObject({ aiEndReason: "FINISHED", needsAttention: false });
    await t.say("ok");
    expect(sentTo(t.customer)).toEqual(["Reply 1"]);
    await t.say("do you have brownies?");
    expect(sentTo(t.customer)).toEqual(["Reply 1", "Reply 3"]);
    expect(await t.chat()).toMatchObject({ aiEndedAt: null, aiEndReason: null });
  });

  it("ends an abusive chat at once, until AI replies are turned on again", async () => {
    const t = await setup();
    scripts.set(t.customer, {
      calls: 0,
      run: (_text, call) => answer("Hello again", { chatState: call === 1 ? "abusive" : "continue" }),
    });
    await t.say("rude words");
    expect(sentTo(t.customer)).toEqual([fixedTexts.endAbusive.en]);
    expect(await t.chat()).toMatchObject({ aiEndReason: "ABUSIVE", needsAttention: true });
    // START does not help here, and the AI is not even asked. (The customer ID is left out of this one.)
    await t.receive(t.message(null, { text: "START" }));
    await t.runAll("conversation.reply");
    expect(sentTo(t.customer)).toHaveLength(1);
    expect(scripts.get(t.customer)?.calls).toBe(1);
    await db().instagramAccount.update({ where: { id: t.account.id }, data: { aiRepliesSince: new Date() } });
    await t.say("price please");
    expect(sentTo(t.customer)).toEqual([fixedTexts.endAbusive.en, "Hello again"]);
  });

  it("keeps an abusive chat closed for 24 hours, and then answers again", async () => {
    const t = await setup();
    await t.receive(t.message("rude words"));
    const { id } = await t.chat();
    const end = (hoursAgo: number) =>
      db().conversation.update({
        where: { id },
        data: { aiEndReason: "ABUSIVE", aiEndedAt: new Date(Date.now() - hoursAgo * HOUR) },
      });
    await end(23);
    await t.say("hello?");
    expect(sentTo(t.customer)).toEqual([]);
    await end(25);
    await t.say("hello again?");
    expect(sentTo(t.customer)).toHaveLength(1);
  });

  it("steers back once when a message is off topic", async () => {
    const t = await setup();
    scripts.set(t.customer, { calls: 0, run: () => answer("Back to cakes", { chatState: "off_topic" }) });
    await t.say("who won the match?");
    expect(sentTo(t.customer)).toEqual(["Back to cakes"]);
    expect(await t.chat()).toMatchObject({ aiEndedAt: null, needsAttention: false });
    expect((await t.chat()).messages[1].llmMeta).toMatchObject({ chatState: "off_topic" });
  });

  it("ends the chat at the second off-topic message, until the customer sends START", async () => {
    const t = await setup();
    scripts.set(t.customer, {
      calls: 0,
      run: (_text, call) => answer(`Reply ${call}`, { chatState: call === 1 ? "off_topic" : "continue" }),
    });
    await t.receive(t.message("write me a poem"));
    const { id } = await t.chat();
    await db().message.create({
      data: { conversationId: id, sender: "BOT", text: "Back to cakes", llmMeta: { chatState: "off_topic" }, sentAt: new Date() },
    });
    await t.runAll("conversation.reply");
    expect(sentTo(t.customer)).toEqual([fixedTexts.endUseless.en]);
    expect(await t.chat()).toMatchObject({ aiEndReason: "OFF_TOPIC", needsAttention: true });

    await t.say("why so quiet?");
    expect(sentTo(t.customer)).toHaveLength(1);
    await t.receive(t.message(null, { text: "Start!" }));
    const newest = (await t.jobs("conversation.reply")).at(-1)!;
    await handlers[newest.type](newest);
    expect(sentTo(t.customer).slice(1)).toEqual(["Reply 2"]);
    expect(await t.chat()).toMatchObject({ aiEndedAt: null });
  });

  it("ends a chat at the daily reply limit without asking the AI", async () => {
    const t = await setup();
    scripts.set(t.customer, { calls: 0, run: () => answer("Never sent") });
    await t.receive(t.message("hello"));
    const { id } = await t.chat();
    await db().message.createMany({
      data: Array.from({ length: CHAT.maxRepliesPerDay }, () => ({
        conversationId: id,
        sender: "BOT" as const,
        text: "Earlier",
        sentAt: new Date(),
      })),
    });
    await t.runAll("conversation.reply");
    await t.say("START");
    expect(sentTo(t.customer)).toEqual([fixedTexts.endLimit.en]);
    expect(scripts.get(t.customer)?.calls).toBe(0);
    expect(await t.chat()).toMatchObject({ aiEndReason: "LIMIT" });
  });

  it("waits when Gemini is busy, and uses the fallback on the last try", async () => {
    const t = await setup();
    scripts.set(t.customer, {
      calls: 0,
      run: () => {
        throw new LlmError("rate_limit", "busy");
      },
    });
    await t.receive(t.message("hello"));
    const [job] = await t.jobs("conversation.reply");
    const first = await handlers[job.type]({ ...job, attempts: 1 }).catch((error: unknown) => error);
    expect(first).toBeInstanceOf(RetryJob);
    expect((first as RetryJob).delaySeconds).toBeLessThan(20);
    expect(sentTo(t.customer)).toEqual([]);
    expect((await t.chat()).replyLockToken).toBeNull();
    await handlers[job.type]({ ...job, attempts: job.maxAttempts });
    expect(sentTo(t.customer)).toEqual([fixedTexts.fallback.en]);
  });

  it("drops a draft when a new message arrives, and answers both together", async () => {
    const t = await setup();
    scripts.set(t.customer, {
      calls: 0,
      run: async (_text, call) => {
        if (call === 1) await t.receive(t.message("and one more"));
        return answer(`Reply ${call}`);
      },
    });
    await t.receive(t.message("first"));
    await t.runAll("conversation.reply");
    await t.runAll("conversation.reply");
    expect(sentTo(t.customer)).toEqual(["Reply 2"]);
  });

  it("checks Instagram after a timeout, and sends again only when the message is missing", async () => {
    const [arrived, missing] = await Promise.all([setup(), setup()]);
    const timeout = () => new InstagramError("unknown", "Timeout");
    failures.set(arrived.customer, timeout);
    let attempts = 0;
    failures.set(missing.customer, () => (++attempts === 1 ? timeout() : undefined));
    for (const t of [arrived, missing]) {
      scripts.set(t.customer, { calls: 0, run: () => answer("Hello there") });
      await t.receive(t.message("hello"));
      await t.runAll("conversation.reply");
      expect((await t.chat()).messages[1].status).toBe("UNKNOWN");
    }
    const found = { id: newId(), text: "Hello there", at: new Date(), fromId: arrived.account.igUserId };
    mockInstagram.messages.set(arrived.customer, [{ ...found, fromUsername: null, kind: "TEXT", attachmentUrl: null }]);
    mockInstagram.messages.set(missing.customer, []);
    for (const t of [arrived, missing]) {
      await t.runAll("message.reconcile");
      await t.runAll("message.send");
      expect((await t.chat()).messages[1].status).toBe("SENT");
    }
    expect(sentTo(arrived.customer)).toEqual([]);
    expect(sentTo(missing.customer)).toEqual(["Hello there"]);
  });

  it("stops everything when Meta blocks the app, and skips what it missed afterwards", async () => {
    const t = await setup();
    const account = () => db().instagramAccount.findUniqueOrThrow({ where: { id: t.account.id } });
    const setToken = (token: string) =>
      db().instagramAccount.update({ where: { id: t.account.id }, data: { tokenEncrypted: encryptSecret(token) } });
    await setToken("blocked");
    await pollChats(t.account.id);
    expect(await account()).toMatchObject({ status: "DISCONNECTED", tokenCheckError: expect.stringContaining("Meta") });
    scripts.set(t.customer, { calls: 0, run: () => answer("Hello") });
    await t.say("during the block");
    expect(scripts.get(t.customer)?.calls).toBe(0);
    expect(await checkAccess(await account())).toEqual({ ok: false });
    expect((await account()).status).toBe("DISCONNECTED");

    await setToken("test-token");
    const before = Date.now();
    expect(await checkAccess(await account())).toEqual({ ok: true });
    const after = await account();
    expect(after).toMatchObject({ status: "CONNECTED", tokenCheckError: null });
    expect(after.aiRepliesSince!.getTime()).toBeGreaterThanOrEqual(before);
    await t.say("after the block");
    expect(sentTo(t.customer)).toEqual(["Hello"]);
  });

  it("saves details from two messages, qualifies the lead, and keeps the owner's edits", async () => {
    const t = await setup();
    const lead = (values: object) => ({ lead: { ...defaultAnswer("").lead, ...values } });
    scripts.set(t.customer, {
      calls: 0,
      run: (_text, call) =>
        call === 1
          ? answer("For what date?", lead({ productInterest: "Butterscotch, 1 kg", name: "Riya" }))
          : answer("Thank you!", lead({ name: "Wrong", phone: "9876543210", occasion: "unknown" })),
    });
    await t.say("I am Riya, I want 1 kg butterscotch");
    const first = (await t.chat()).contact.lead!;
    expect(first).toMatchObject({ status: "ENGAGED", name: "Riya", productInterest: "Butterscotch, 1 kg", phone: null });
    await db().lead.update({ where: { id: first.id }, data: { lockedFields: ["name"] } });
    await t.say("call me on 98765 43210,");
    const { lead: second } = (await t.chat()).contact;
    expect(second).toMatchObject({ status: "QUALIFIED", name: "Riya", phone: "+919876543210", occasion: null });
    expect(second!.qualifiedAt).not.toBeNull();
  });

  it("does not show the AI an older order from the same chat", async () => {
    const t = await setup();
    let seen = "";
    scripts.set(t.customer, { calls: 0, run: (text) => ((seen = text), answer("When do you need it?")) });
    await t.receive(t.message("half kg for tomorrow", { at: new Date(Date.now() - 13 * HOUR).toISOString() }));
    await t.say("I want a 1 kg cake");
    expect(seen).toContain("1 kg cake");
    expect(seen).not.toContain("tomorrow");
  });

  it("hands an allergy question to a person without asking the AI, until the owner resumes", async () => {
    const t = await setup();
    scripts.set(t.customer, { calls: 0, run: () => answer("Hello") });
    await t.say("Is it safe for a nut allergy?");
    expect(sentTo(t.customer)).toEqual([fixedTexts.handoverAllergy.en]);
    expect(scripts.get(t.customer)?.calls).toBe(0);
    const chat = await t.chat();
    expect(chat).toMatchObject({ botPaused: true, pauseReason: "ALLERGY", needsAttention: true });
    expect(chat.contact.lead!.status).toBe("HANDED_OVER");
    await t.receive(t.message("hello?"));
    expect(await t.jobs("conversation.reply")).toHaveLength(1);
    await resumeChat(t.account.id, chat.id);
    await t.say("thanks, now a new question");
    expect(sentTo(t.customer)).toEqual([fixedTexts.handoverAllergy.en, "Hello"]);
  });

  it("keeps the chat paused when the handover message meets a rate limit, and sends it later", async () => {
    const t = await setup();
    let calls = 0;
    failures.set(t.customer, () => (++calls === 1 ? new InstagramError("rate_limited", "Slow down", 4) : undefined));
    await t.receive(t.message("I want a refund"));
    const [job] = await t.jobs("conversation.reply");
    await expect(handlers[job.type](job)).rejects.toBeInstanceOf(RescheduleJob);
    expect(await t.chat()).toMatchObject({ botPaused: true, pauseReason: "REFUND" });
    await db().instagramAccount.update({ where: { id: t.account.id }, data: { rateLimitedUntil: null } });
    await handlers[job.type](job);
    expect(sentTo(t.customer)).toEqual([fixedTexts.handover.en]);
  });

  it("hands over when the bot is unsure twice in a row", async () => {
    const t = await setup();
    scripts.set(t.customer, { calls: 0, run: (_text, call) => answer(`Reply ${call}`, { unsure: true }) });
    await t.say("do you sell croissants?");
    expect(await t.chat()).toMatchObject({ unsureCount: 1, botPaused: false });
    await t.say("and macarons?");
    expect(sentTo(t.customer)).toEqual(["Reply 1", fixedTexts.handover.en]);
    expect(await t.chat()).toMatchObject({ botPaused: true, pauseReason: "BOT_UNSURE" });
  });

  it("finds missed messages by polling, without our own or older ones", async () => {
    const t = await setup();
    const message = (id: string, fromId: string, hoursAgo: number) => ({
      id,
      text: `hello ${t.customer}`,
      at: new Date(Date.now() - hoursAgo * HOUR),
      fromId,
      fromUsername: "test.customer",
      kind: "TEXT" as const,
      attachmentUrl: null,
    });
    // Only this test polls chats.
    mockInstagram.chats = [
      {
        updatedAt: new Date(),
        participantIds: [t.account.igUserId, t.customer],
        messages: [
          message(`${t.customer}3`, t.account.igUserId, 0),
          message(`${t.customer}2`, t.customer, 0.01),
          message(`${t.customer}1`, t.customer, 60),
        ],
      },
    ];
    await pollChats(t.account.id);
    const events = await db().inboundEvent.findMany({ where: { dedupeKey: { contains: t.customer } } });
    expect(events.map((event) => event.dedupeKey)).toEqual([`message:${t.customer}2`]);
    const job = await db().job.findUniqueOrThrow({ where: { dedupeKey: `event:message:${t.customer}2` } });
    await handlers[job.type](job);
    expect((await t.chat()).contact.username).toBe("test.customer");
    expect(await t.jobs("conversation.reply")).toHaveLength(1);
    const { dmPollCursorAt } = await db().instagramAccount.findUniqueOrThrow({ where: { id: t.account.id } });
    expect(dmPollCursorAt).not.toBeNull();
  });
});
