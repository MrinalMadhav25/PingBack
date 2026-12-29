import { z } from "zod";

export const MAX_ENABLED_FAQS = 40;
export const MAX_QUESTION_CHARS = 200;
export const MAX_ANSWER_CHARS = 600;

export const faqInput = z.object({
  question: z.string().trim().min(1, "Enter a question.").max(MAX_QUESTION_CHARS, `Use at most ${MAX_QUESTION_CHARS} characters.`),
  answer: z.string().trim().min(1, "Enter an answer.").max(MAX_ANSWER_CHARS, `Use at most ${MAX_ANSWER_CHARS} characters.`),
  enabled: z.boolean(),
  alwaysHandover: z.boolean(),
});
export type FaqInput = z.infer<typeof faqInput>;

export const faqPatch = faqInput.partial().extend({ move: z.enum(["up", "down"]).optional() });
export type FaqPatch = z.infer<typeof faqPatch>;
