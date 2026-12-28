import { z } from "zod";
import { leadFields, type LeadField, type LeadKey } from "@/config/lead-fields";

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

// Built from the list, so its keys are known only to us and not to TypeScript.
const leadShape: unknown = Object.fromEntries(
  (leadFields as readonly LeadField[]).map(({ key, type, options, hint }) => {
    const value = type === "enum" && options ? z.enum(options) : z.string();
    return [key, value.nullable().describe(hint)];
  }),
);

const askLabels = leadFields.filter((field) => field.askFor).map((field) => field.label);

// The AI writes the fields in this order, so it reads the message first and then writes the reply.
export const botOutput = z.object({
  language: z.enum(["en", "hi", "hinglish"]),
  intent: z.enum(INTENTS),
  /** Only what the latest message adds. Checked again in lib/leads.ts before it is saved. */
  lead: z.object(leadShape as Record<LeadKey, z.ZodNullable<z.ZodString>>),
  asksFor: z.enum(askLabels).nullable().describe("The one missing detail that the reply asks for, or null"),
  reply: z.string().trim().min(1).max(600),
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
