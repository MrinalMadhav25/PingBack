import { leadFields } from "@/config/lead-fields";
import type { LlmProvider, LlmResult, Turn } from "@/lib/llm/types";

type Input = { system: string; turns: Turn[] };

const globalForMock = globalThis as unknown as { mockLlm?: { answer: ((input: Input) => unknown) | null } };

/** Tests set `answer` to choose the output, or throw from it to test a failure. */
export const mockLlm = (globalForMock.mockLlm ??= { answer: null });

/** Predictable answers without any network call. */
export class MockLlmProvider implements LlmProvider {
  readonly name = "mock";

  async generate(input: Input): Promise<LlmResult> {
    const json = mockLlm.answer ? await mockLlm.answer(input) : defaultAnswer(input.turns.at(-1)?.text ?? "");
    return { json, model: "mock", latencyMs: 0 };
  }
}

export function defaultAnswer(text: string) {
  const isPrice = /price|rate|kitna|कीमत/i.test(text);
  return {
    reply: isPrice ? "Red velvet is Rs 800 per half kg." : "Hi! How can I help you today?",
    language: "en",
    intent: isPrice ? "price_question" : "greeting",
    lead: Object.fromEntries(leadFields.map(({ key }) => [key, null])),
    asksFor: null,
    chatState: "continue",
    unsure: false,
    needsHuman: false,
    reason: "mock",
  };
}
