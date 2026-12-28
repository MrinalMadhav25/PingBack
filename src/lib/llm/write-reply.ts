import "server-only";
import { randomBytes } from "node:crypto";
import { allowedPercents, businessAmounts } from "@/config/business";
import { MAX_DM_BYTES } from "@/config/limits";
import { createLlm } from "@/lib/llm/client";
import { findAmounts, findProblem } from "@/lib/llm/guards";
import { buildSystemPrompt, emptyLeadState, type Faq, type LeadState } from "@/lib/llm/prompt";
import { botOutput, botOutputJsonSchema, type BotOutput } from "@/lib/llm/schema";
import { LlmError, type LlmProvider, type Turn } from "@/lib/llm/types";
import { shortenToBytes } from "@/lib/text";

export type WrittenReply =
  | { ok: true; output: BotOutput; model: string; latencyMs: number }
  | { ok: false; problem: string };

/** Asks the AI for a reply and checks it. One bad answer gets one more try with a correction. */
export async function writeReply(
  {
    faqs,
    turns,
    leadState = emptyLeadState,
    now = new Date(),
  }: { faqs: Faq[]; turns: Turn[]; leadState?: LeadState; now?: Date },
  llm: LlmProvider = createLlm(),
): Promise<WrittenReply> {
  const marker = randomBytes(6).toString("hex");
  const system = buildSystemPrompt({ faqs, now, marker, leadState });
  const amounts = [...businessAmounts, ...faqs.flatMap((faq) => findAmounts(faq.answer))];
  const schema = botOutputJsonSchema();

  let problem = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const correction = problem && `\n\nYour last draft was refused because ${problem}. Write a new reply without that.`;
    try {
      const result = await llm.generate({ system: system + correction, turns, schema });
      const parsed = botOutput.safeParse(result.json);
      if (!parsed.success) {
        problem = "it did not match the schema";
        continue;
      }
      const found = findProblem(parsed.data.reply, { amounts, percents: allowedPercents, marker });
      if (found) {
        problem = found;
        continue;
      }
      const output = { ...parsed.data, reply: shortenToBytes(parsed.data.reply, MAX_DM_BYTES) };
      return { ok: true, output, model: result.model, latencyMs: result.latencyMs };
    } catch (error) {
      // Other errors go to the job queue, which tries again later.
      if (!(error instanceof LlmError) || error.kind !== "bad_output") throw error;
      problem = "it was not valid JSON";
    }
  }
  return { ok: false, problem };
}
