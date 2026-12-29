import { leadFields } from "@/config/lead-fields";
import type { LlmProvider, LlmResult, Turn } from "@/lib/llm/types";

type Input = { system: string; turns: Turn[]; schema: Record<string, unknown> };

const globalForMock = globalThis as unknown as { mockLlm?: { answer: ((input: Input) => unknown) | null } };

/** Tests set `answer` to choose the output, or throw from it to test a failure. */
export const mockLlm = (globalForMock.mockLlm ??= { answer: null });

/** Predictable answers without any network call. */
export class MockLlmProvider implements LlmProvider {
  readonly name = "mock";

  async generate(input: Input): Promise<LlmResult> {
    const text = input.turns.at(-1)?.text ?? "";
    const wantsCaptions = "options" in (input.schema.properties as object);
    const json = wantsCaptions ? defaultCaptions(text) : mockLlm.answer ? await mockLlm.answer(input) : defaultAnswer(text);
    return { json, model: "mock", latencyMs: 0 };
  }
}

const defaultCaptions = (text: string) => ({
  options: [1, 2, 3].map((number) => ({ caption: `Caption ${number}: ${text}`, hashtags: ["SugarloomBakes", `Cake${number}`] })),
});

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
