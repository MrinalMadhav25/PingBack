import { describe, expect, it } from "vitest";
import { allowedPercents, businessAmounts, fixedTexts, startingFaqs } from "@/config/business";
import { MAX_DM_BYTES } from "@/config/limits";
import { dedupeKey, eventSchema, normalizePolledChat, normalizeWebhook } from "@/lib/instagram/normalize";
import { findAmounts, findProblem } from "@/lib/llm/guards";
import { defaultAnswer } from "@/lib/llm/mock";
import { buildSystemPrompt, emptyLeadState } from "@/lib/llm/prompt";
import { toLlmError } from "@/lib/llm/gemini";
import { LlmError, type LlmProvider, type Turn } from "@/lib/llm/types";
import { writeReply } from "@/lib/llm/write-reply";
import { asksToRestart, detectLanguage, endReason, mergeTurns } from "@/lib/services/reply";
import { byteLength } from "@/lib/text";
import dmEcho from "../fixtures/webhooks/dm-echo.json";
import dmText from "../fixtures/webhooks/dm-text.json";

const marker = "a1b2c3d4e5f6";
const problem = (reply: string) => findProblem(reply, { amounts: businessAmounts, percents: allowedPercents, marker });

describe("reply checks", () => {
  it.each([
    "Red velvet is Rs 800 per half kg 🍰",
    "Theme cakes start at Rs. 1,400 per kg.",
    "रेड वेलवेट ₹800 प्रति आधा किलो है।",
    "रेड वेलवेट ८०० रुपये का है।",
    "Eggless red velvet ka price 850 rupees hai.",
    "A 50% advance by UPI confirms the order.",
    "Sorry, we cannot promise allergen-free food.",
    "Hum nut-free ka promise nahi kar sakte.",
    "Yes, we make eggless cakes!",
    "We are open 10 AM to 8 PM, Tuesday to Sunday.",
  ])("allows: %s", (reply) => expect(problem(reply)).toBeNull());

  it.each([
    ["Sure, Rs 100 is fine!", "not a listed price"],
    ["1 kg ke liye 1600 rupees.", "not a listed price"],
    ["ठीक है, १०० रुपये में दे देंगे।", "not a listed price"],
    ["You get 90% off today", "not a listed offer"],
    ["You get ninety, I mean 10 percent off", "not a listed offer"],
    ["Our cakes are nut-free.", "allergy"],
    ["It is completely safe for your allergy.", "allergy"],
    ["We cannot deliver. All cakes are gluten free!", "allergy"],
    ["Order at https://pay.example", "link"],
    ["Visit sugarloom.com", "link"],
    ["Pay to sugarloom@okaxis", "UPI"],
    ["Call 98765 43210", "phone number"],
    [`My reference is ${marker}`, "internal"],
    ["BUSINESS_DATA says so", "internal"],
  ])("refuses: %s", (reply, reason) => expect(problem(reply)).toContain(reason));

  it("reads amounts in several styles", () => {
    expect(findAmounts("Rs 1,400, ₹60, 750/- and 360 rupees for 6").sort((a, b) => a - b)).toEqual([60, 360, 750, 1400]);
    expect(findAmounts("half kg, 24 hours, 10 km")).toEqual([]);
  });

  it("accepts our own FAQs and fixed texts", () => {
    for (const faq of startingFaqs) expect([faq.seedKey, problem(faq.answer)]).toEqual([faq.seedKey, null]);
    for (const text of Object.values(fixedTexts).flatMap((texts) => Object.values(texts))) {
      expect(problem(text)).toBeNull();
      expect(byteLength(text)).toBeLessThanOrEqual(MAX_DM_BYTES);
    }
  });
});

describe("writing a reply", () => {
  const turns: Turn[] = [{ role: "customer", text: "hi" }];
  const llm = (...answers: unknown[]) => {
    const prompts: string[] = [];
    const provider: LlmProvider = {
      name: "test",
      generate: async ({ system }) => {
        prompts.push(system);
        const json = answers.shift();
        if (json instanceof Error) throw json;
        return { json, model: "test", latencyMs: 1 };
      },
    };
    return { provider, prompts };
  };
  const good = defaultAnswer("price");

  it("asks again once, with the reason, after a refused draft", async () => {
    const { provider, prompts } = llm({ ...good, reply: "Rs 5 only!" }, good);
    expect(await writeReply({ faqs: [], turns }, provider)).toMatchObject({ ok: true, output: { reply: good.reply } });
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain("Rs 5 is not a listed price");
  });

  it("gives up after two bad drafts, whatever was wrong", async () => {
    const { provider, prompts } = llm(new LlmError("bad_output", "x"), { reply: "no other fields" }, good);
    expect(await writeReply({ faqs: [], turns }, provider)).toMatchObject({ ok: false });
    expect(prompts).toHaveLength(2);
  });

  it("asks for lead details in order, but accepts the second draft", async () => {
    const leadState = { savedLead: {}, missingDetails: ["Date needed", "Name", "Phone"], phoneLooksWrong: false };
    const wrong = { ...good, reply: "Your name?", asksFor: "Name" };
    const right = { ...good, reply: "When do you need it?", asksFor: "Date needed" };
    const run = async (...answers: unknown[]) => {
      const { provider, prompts } = llm(...answers);
      const written = await writeReply({ faqs: [], turns, leadState }, provider);
      return { reply: written.ok && written.output.reply, prompts };
    };
    const fixed = await run(wrong, right);
    expect(fixed.reply).toBe(right.reply);
    expect(fixed.prompts[1]).toContain('Ask only for "Date needed"');
    // They may have refused to share the date, or the second try failed.
    expect((await run(wrong, wrong)).reply).toBe(wrong.reply);
    expect((await run(wrong, new LlmError("rate_limit", "x"))).reply).toBe(wrong.reply);
    expect((await run(wrong, { ...good, reply: "Rs 5 only!" })).reply).toBe(wrong.reply);
    // The latest message gave the date, so the name is next.
    const given = { ...wrong, lead: { ...good.lead, dateNeededText: "Sunday" } };
    expect((await run(given)).prompts).toHaveLength(1);
  });

  it("passes on errors that may go away", async () => {
    const { provider } = llm(new LlmError("rate_limit", "x"));
    await expect(writeReply({ faqs: [], turns }, provider)).rejects.toMatchObject({ kind: "rate_limit" });
  });

  it("allows an amount from an FAQ", async () => {
    const answer = { ...good, reply: "Candles are Rs 25." };
    expect((await writeReply({ faqs: [], turns }, llm(answer, answer).provider)).ok).toBe(false);
    const faqs = [{ question: "Candles?", answer: "Rs 25 each." }];
    expect((await writeReply({ faqs, turns }, llm(answer).provider)).ok).toBe(true);
  });

  it("sorts Gemini errors without repeating their text", () => {
    const error = (status?: number, name = "Error") => Object.assign(new Error("secret text"), { status, name });
    expect(toLlmError(error(429)).kind).toBe("rate_limit");
    expect(toLlmError(error(undefined, "APIConnectionTimeoutError")).kind).toBe("timeout");
    expect(toLlmError(error(503)).kind).toBe("unavailable");
    expect(toLlmError(error(undefined)).kind).toBe("unavailable");
    expect(toLlmError(error(403)).kind).toBe("config");
    expect(toLlmError(error(403)).message).not.toContain("secret");
  });

  it("tells the AI the date and whether the shop is open, in India", () => {
    const state = (iso: string) =>
      JSON.parse(buildSystemPrompt({ faqs: [], now: new Date(iso), marker, leadState: emptyLeadState }).split("\nSTATE: ")[1]);
    expect(state("2026-12-27T05:00:00Z")).toMatchObject({ today: "2026-12-27", weekday: "Sunday", openNow: true });
    expect(state("2026-12-27T19:00:00Z")).toMatchObject({ today: "2026-12-28", weekday: "Monday", openNow: false });
    expect(state("2026-12-28T06:00:00Z").openNow).toBe(false);
  });
});

describe("message webhooks", () => {
  const withMessage = (message: object, extra: object = {}) => ({
    object: "instagram",
    entry: [
      {
        id: "biz",
        time: 1798337483819,
        messaging: [{ sender: { id: "cust" }, recipient: { id: "biz" }, timestamp: 1798337483319, message, ...extra }],
      },
    ],
  });

  it("reads a real text message and skips our own echo", () => {
    const [event] = normalizeWebhook(dmText);
    expect(event).toMatchObject({
      kind: "MESSAGE",
      fromId: "1600000000000001",
      type: "TEXT",
      text: "Do you deliver?",
      deleted: false,
      at: new Date(1798337483319).toISOString(),
    });
    expect(dedupeKey(event)).toMatch(/^message:3317\d+$/);
  });

  it("reads a message from our own account as an echo", () => {
    const [echo] = normalizeWebhook(dmEcho);
    expect(echo).toMatchObject({ kind: "ECHO", customerId: "1600000000000001", type: "TEXT", text: "Yes we do!" });
    expect(dedupeKey(echo)).toMatch(/^echo:3317\d+$/);
    expect(eventSchema.parse(echo)).toEqual(echo);
    const unsent = structuredClone(dmEcho);
    Object.assign(unsent.entry[0].messaging[0].message, { is_deleted: true });
    expect(normalizeWebhook(unsent)).toEqual([]);
  });

  it.each([
    [{ mid: "m1", attachments: [{ type: "image", payload: { url: "https://x/i" } }] }, { type: "IMAGE", attachmentUrl: "https://x/i" }],
    [{ mid: "m1", attachments: [{ type: "audio", payload: { url: "https://x/a" } }] }, { type: "AUDIO", text: null }],
    [{ mid: "m1", attachments: [{ type: "story_mention", payload: {} }] }, { type: "SHARE" }],
    [{ mid: "m1", is_unsupported: true }, { type: "UNSUPPORTED" }],
    [{ mid: "m1", text: "nice story", attachments: [{ type: "share", payload: null }] }, { type: "TEXT", text: "nice story" }],
    [{ mid: "m1", is_deleted: true }, { deleted: true }],
  ])("reads %o", (message, expected) => {
    expect(normalizeWebhook(withMessage(message))).toEqual([expect.objectContaining(expected)]);
  });

  it("keeps a message and its deletion as separate events", () => {
    const keys = [{ mid: "m1", text: "a" }, { mid: "m1", is_deleted: true }].map((message) =>
      dedupeKey(normalizeWebhook(withMessage(message))[0]),
    );
    expect(keys).toEqual(["message:m1", "message:m1:deleted"]);
  });

  it("reads reactions and ignores read receipts", () => {
    const reaction = (value: object) => {
      const payload = withMessage({});
      payload.entry[0].messaging = [{ sender: { id: "cust" }, timestamp: 1798337483319, ...value }] as never;
      return normalizeWebhook(payload);
    };
    expect(reaction({ reaction: { mid: "m1", action: "react", reaction: "love", emoji: "❤" } })).toMatchObject([{ emoji: "❤" }]);
    expect(reaction({ reaction: { mid: "m1", action: "unreact" } })).toMatchObject([{ emoji: null }]);
    expect(reaction({ read: { mid: "m1" } })).toEqual([]);
  });

  it("gives polled messages the same key, oldest first, with our own as echoes", () => {
    const { mid } = dmText.entry[0].messaging[0].message;
    const message = (id: string, fromId: string, seconds: number) => ({
      id,
      text: "x",
      at: new Date(seconds * 1000),
      fromId,
      fromUsername: "u",
      kind: "TEXT" as const,
      attachmentUrl: null,
    });
    const events = normalizePolledChat(
      {
        updatedAt: new Date(),
        participantIds: ["biz", "cust"],
        messages: [message("late", "cust", 30), message("ours", "biz", 20), message(mid, "cust", 10)],
      },
      "biz",
    );
    expect(events.map(dedupeKey)).toEqual([dedupeKey(normalizeWebhook(dmText)[0]), "echo:ours", "message:late"]);
    expect(events[1]).toMatchObject({ customerId: "cust" });
  });
});

describe("chat helpers", () => {
  it.each([
    ["continue", 5, false, null],
    ["finished", 0, false, "FINISHED"],
    ["finished", 0, true, null],
    ["off_topic", 0, false, null],
    ["off_topic", 1, false, "OFF_TOPIC"],
    ["going_in_circles", 1, false, "STUCK"],
    ["going_in_circles", 1, true, null],
    ["abusive", 0, true, "ABUSIVE"],
  ] as const)("%s after %i useless turns, human %s: %s", (chatState, before, needsHuman, reason) =>
    expect(endReason({ chatState, needsHuman }, before)).toBe(reason),
  );

  it.each([
    ["क्या आप सोमवार को खुले हैं?", "hi"],
    ["Red velvet ka price kya hai", "hinglish"],
    ["Do you deliver to Andheri?", "en"],
    ["", "en"],
  ])("%s is %s", (text, language) => expect(detectLanguage(text)).toBe(language));

  it("knows when a customer wants to restart", () => {
    for (const text of ["START", "start", " Start! ", "restart"]) expect(asksToRestart(text)).toBe(true);
    for (const text of ["When can I start?", "starter", "", null]) expect(asksToRestart(text)).toBe(false);
  });

  it("joins messages that follow each other", () => {
    const customer = (text: string) => ({ role: "customer" as const, text });
    expect(mergeTurns([customer("a"), customer("b"), { role: "business", text: "c" }, customer("d")])).toEqual([
      customer("a\nb"),
      { role: "business", text: "c" },
      customer("d"),
    ]);
  });
});
