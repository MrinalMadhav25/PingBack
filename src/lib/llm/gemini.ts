import "server-only";
import { GoogleGenAI } from "@google/genai";
import { LlmError, type LlmProvider, type LlmResult, type Turn } from "@/lib/llm/types";

/** Two tries and the send must fit in the time a route has left. */
const TIMEOUT_MS = 12_000;

export class GeminiProvider implements LlmProvider {
  readonly name = "gemini";
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model: string,
  ) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async generate(input: { system: string; turns: Turn[]; schema: Record<string, unknown> }): Promise<LlmResult> {
    const startedAt = Date.now();
    let text: string | undefined;
    try {
      const result = await this.client.interactions.create(
        {
          model: this.model,
          store: false,
          system_instruction: input.system,
          input: input.turns.map((turn) => ({
            type: turn.role === "customer" ? ("user_input" as const) : ("model_output" as const),
            content: [{ type: "text" as const, text: turn.text }],
          })),
          response_format: { type: "text", mime_type: "application/json", schema: input.schema },
        },
        // The job queue retries, so the SDK must not.
        { timeout_ms: TIMEOUT_MS, retries: { strategy: "none" } },
      );
      text = result.output_text;
    } catch (error) {
      throw toLlmError(error);
    }
    try {
      return { json: JSON.parse(text ?? ""), model: this.model, latencyMs: Date.now() - startedAt };
    } catch {
      throw new LlmError("bad_output", "Gemini did not answer with JSON.");
    }
  }
}

/** Keeps only the kind and status, because SDK messages can repeat the customer's text. */
export function toLlmError(error: unknown): LlmError {
  const status = (error as { status?: unknown } | null)?.status;
  if (status === 429) return new LlmError("rate_limit", "Gemini's free limit was reached.");
  if (status === 408 || (error instanceof Error && /timeout/i.test(error.name))) {
    return new LlmError("timeout", "Gemini took too long.");
  }
  if (typeof status === "number" && status >= 400 && status < 500) {
    return new LlmError("config", `Gemini refused the request (status ${status}). Check the key and the model name.`);
  }
  return new LlmError("unavailable", "Gemini is not available right now.");
}
