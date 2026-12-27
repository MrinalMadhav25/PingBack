import { z } from "zod";

export const INTENTS = [
  "greeting",
  "product_question",
  "price_question",
  "order_enquiry",
  "delivery",
  "policy",
  "giving_details",
  "allergy",
  "complaint",
  "refund",
  "ask_human",
  "off_topic",
  "other",
] as const;

/** Where the chat stands after the customer's latest message. Code decides when to end it. */
export const CHAT_STATES = ["continue", "finished", "off_topic", "going_in_circles", "abusive"] as const;

/** Phase 4 adds the lead fields. */
export const botOutput = z.object({
  reply: z.string().trim().min(1).max(600),
  language: z.enum(["en", "hi", "hinglish"]),
  intent: z.enum(INTENTS),
  chatState: z.enum(CHAT_STATES),
  unsure: z.boolean(),
  needsHuman: z.boolean(),
  reason: z.string().transform((text) => text.slice(0, 200)),
});
export type BotOutput = z.infer<typeof botOutput>;

export function botOutputJsonSchema(): Record<string, unknown> {
  const schema: Record<string, unknown> = { ...z.toJSONSchema(botOutput, { io: "input" }) };
  delete schema.$schema; // Gemini does not need it.
  return schema;
}
