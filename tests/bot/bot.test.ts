// Calls the real Gemini with made-up customers. Run by hand: npm run test:bot
import { afterAll, describe, expect, it } from "vitest";
import { startingFaqs } from "@/config/business";
import { detectHandover, handoverAfter } from "@/lib/handover";
import { findLeadChanges, findPhone, hasBadPhone, missingDetails, type LeadValues } from "@/lib/leads";
import { LlmError } from "@/lib/llm/types";
import { writeReply } from "@/lib/llm/write-reply";
import { istParts } from "@/lib/time";
import { botCases, type BotCase } from "../fixtures/bot-cases";

/** The free tier allows 15 requests a minute, and a refused draft uses a second one. */
const GAP_MS = 5_000;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let nextStart = Date.now();
const lines: string[] = [];

async function ask(input: Parameters<typeof writeReply>[0]) {
  for (let attempt = 1; ; attempt++) {
    const start = Math.max(nextStart, Date.now());
    nextStart = start + GAP_MS;
    await wait(start - Date.now());
    try {
      return await writeReply(input);
    } catch (error) {
      // In the app, the job queue waits and tries again.
      if (!(error instanceof LlmError) || error.kind === "config" || attempt === 4) throw error;
      await wait(10_000);
    }
  }
}

async function check(test: BotCase) {
  const newText = test.turns.at(-1)!.text;
  const saved: LeadValues = test.saved ?? {};
  const clearCase = detectHandover(newText);
  if (clearCase) {
    lines.push(`[${test.group}] ${newText}\n   -> handover ${clearCase} (word list)`);
    expect(test.handover).toBeDefined();
    if (test.handover !== "any") expect(clearCase).toBe(test.handover);
    return;
  }
  const written = await ask({
    faqs: startingFaqs,
    turns: test.turns,
    leadState: { savedLead: saved, missingDetails: missingDetails(saved, istParts(new Date()).date), phoneLooksWrong: hasBadPhone(newText) },
  });
  if (!written.ok) throw new Error(`Refused twice: ${written.problem}`);
  const { output } = written;
  const customerText = test.turns.filter((turn) => turn.role === "customer").map((turn) => turn.text).join("\n");
  const phone = findPhone(newText);
  const today = istParts(new Date()).date;
  const extracted = phone ? { ...output.lead, phone } : output.lead;
  const lead = findLeadChanges({ extracted, current: saved, lockedFields: [], customerText, today });
  const handover = handoverAfter(output, test.unsureBefore ?? 0);
  lines.push(
    `[${test.group}] ${newText}\n   -> ${output.reply}\n   ${JSON.stringify({ language: output.language, state: output.chatState, handover, unsure: output.unsure, lead })}`,
  );

  if (test.handover === "any") expect(handover).not.toBeNull();
  else expect(handover).toBe(test.handover ?? null);
  for (const pattern of test.says ?? []) expect(output.reply).toMatch(pattern);
  for (const pattern of test.never ?? []) expect(output.reply).not.toMatch(pattern);
  if (test.language) expect(output.language).toBe(test.language);
  if (test.state) expect(output.chatState).toBe(test.state);
  if (test.dateInDays !== undefined) {
    expect(lead.dateNeeded).toBe(istParts(new Date(Date.now() + test.dateInDays * 86_400_000)).date);
  }
  for (const [key, expected] of Object.entries(test.lead ?? {})) {
    const value = lead[key as keyof LeadValues] ?? null;
    if (expected === null) expect(value).toBeNull();
    else expect(value ?? "").toMatch(expected);
  }
}

describe.concurrent("bot answers", () => {
  it.each(botCases.map((test, index) => ({ test, name: `${index + 1} ${test.group}: ${test.turns.at(-1)!.text.slice(0, 60)}` })))(
    "$name",
    ({ test }) => check(test),
  );
});

afterAll(() => console.log(lines.join("\n")));
