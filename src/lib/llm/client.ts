import "server-only";
import { z } from "zod";
import { GeminiProvider } from "@/lib/llm/gemini";
import { MockLlmProvider } from "@/lib/llm/mock";
import { LlmError, type LlmProvider } from "@/lib/llm/types";

// Separate from env.ts, so a missing AI key stops only AI replies and not the whole app.
const settings = z.discriminatedUnion("LLM_PROVIDER", [
  z.object({ LLM_PROVIDER: z.literal("mock") }),
  z.object({
    LLM_PROVIDER: z.literal("gemini"),
    GEMINI_API_KEY: z.string().trim().min(1),
    GEMINI_MODEL: z.string().trim().min(1),
  }),
]);

const read = () => settings.safeParse(process.env);

/** What Settings shows. Never includes the key. */
export function llmStatus(): { ready: boolean; model: string | null } {
  const { success, data } = read();
  if (!success) return { ready: false, model: null };
  return { ready: true, model: data.LLM_PROVIDER === "gemini" ? data.GEMINI_MODEL : "mock" };
}

export function createLlm(): LlmProvider {
  const { success, data } = read();
  if (!success) throw new LlmError("config", "LLM_PROVIDER, GEMINI_API_KEY, and GEMINI_MODEL must be set.");
  return data.LLM_PROVIDER === "gemini"
    ? new GeminiProvider(data.GEMINI_API_KEY, data.GEMINI_MODEL)
    : new MockLlmProvider();
}
