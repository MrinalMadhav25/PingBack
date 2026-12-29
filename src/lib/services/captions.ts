import "server-only";
import { randomBytes } from "node:crypto";
import { allowedPercents, businessAmounts } from "@/config/business";
import { ApiError } from "@/lib/api-error";
import type { CaptionInput } from "@/lib/caption-input";
import { buildCaptionPrompt, captionJsonSchema, readCaptions, type CaptionOption } from "@/lib/llm/captions";
import { createLlm } from "@/lib/llm/client";
import { findAmounts, findProblem } from "@/lib/llm/guards";
import type { Faq } from "@/lib/llm/prompt";
import { LlmError, type LlmProvider } from "@/lib/llm/types";

const RETRY_AFTER_MS = 2_000;

/** Asks the AI for captions and checks each one like a bot reply. A bad answer gets one more try. */
export async function suggestCaptions(
  { input, faqs }: { input: CaptionInput; faqs: Faq[] },
  provider?: LlmProvider,
): Promise<CaptionOption[]> {
  const marker = randomBytes(6).toString("hex");
  const system = buildCaptionPrompt({ faqs, input, marker });
  const rules = {
    amounts: [...businessAmounts, ...faqs.flatMap((faq) => findAmounts(faq.answer))],
    percents: allowedPercents,
    marker,
  };

  let problem = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const correction = problem && `\n\nYour last captions were refused because ${problem}. Write new ones without that.`;
    try {
      const llm = provider ?? createLlm();
      const { json } = await llm.generate({
        system: system + correction,
        turns: [{ role: "customer", text: input.description }],
        schema: captionJsonSchema(),
      });
      const options = readCaptions(json);
      if (!options) {
        problem = "they did not match the schema";
        continue;
      }
      const found = options
        .map(({ caption, hashtags }) => findProblem(`${caption}\n${hashtags.join(" ")}`, rules))
        .find(Boolean);
      if (!found) return options;
      problem = found;
    } catch (error) {
      if (!(error instanceof LlmError)) throw error;
      if (error.kind === "unavailable" && attempt === 1) {
        // Often over in seconds, and there is no job queue here that would try again.
        await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
        continue;
      }
      if (error.kind !== "bad_output") throw toApiError(error);
      problem = "they were not valid JSON";
    }
  }
  throw new ApiError(
    "AI_ERROR",
    "The AI did not write usable captions. Try other words, and leave out prices and offers that are not in your FAQs.",
  );
}

function toApiError({ kind }: LlmError): ApiError {
  if (kind === "rate_limit") return new ApiError("RATE_LIMITED", "Free limit reached, try again shortly.");
  if (kind === "config") return new ApiError("AI_ERROR", "The AI is not set up correctly. Check the Gemini key and model.");
  return new ApiError("AI_ERROR", "The AI is not answering right now. Try again shortly.");
}
