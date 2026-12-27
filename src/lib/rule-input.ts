import { z } from "zod";
import { MAX_DM_BYTES, MAX_KEYWORDS, MAX_PUBLIC_REPLIES, MAX_PUBLIC_REPLY_CHARS } from "@/config/limits";
import { normalizeText, toWords } from "@/lib/matching";
import { byteLength } from "@/lib/text";

const fields = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(80, "Use at most 80 characters."),
  enabled: z.boolean(),
  allMedia: z.boolean(),
  mediaIds: z.array(z.string().min(1)).max(50, "Choose at most 50 posts."),
  matchType: z.enum(["CONTAINS", "EXACT_WORD", "ANY"]),
  keywords: z
    .array(z.string().trim().min(1).max(60, "A keyword can have at most 60 characters."))
    .max(MAX_KEYWORDS, `Use at most ${MAX_KEYWORDS} keywords.`)
    .transform((keywords) => [...new Map(keywords.map((word) => [normalizeText(word), word])).values()]),
  publicReplies: z
    .array(
      z.string().trim().min(1).max(MAX_PUBLIC_REPLY_CHARS, `A reply can have at most ${MAX_PUBLIC_REPLY_CHARS} characters.`),
    )
    .min(1, "Enter at least one public reply.")
    .max(MAX_PUBLIC_REPLIES, `Use at most ${MAX_PUBLIC_REPLIES} replies.`),
  dmText: z
    .string()
    .trim()
    .min(1, "Enter the DM text.")
    .refine((text) => byteLength(text) <= MAX_DM_BYTES, `Instagram allows at most ${MAX_DM_BYTES} bytes.`),
  priority: z.number().int().min(1, "Use 1 or more.").max(999, "Use 999 or less."),
});

export const ruleInput = fields.superRefine((rule, context) => {
  if (rule.matchType !== "ANY" && rule.keywords.length === 0) {
    context.addIssue({ code: "custom", path: ["keywords"], message: "Enter at least one keyword." });
  }
  if (rule.matchType === "EXACT_WORD" && rule.keywords.some((keyword) => toWords(keyword).length === 0)) {
    context.addIssue({ code: "custom", path: ["keywords"], message: "Whole-word keywords need letters or numbers." });
  }
  if (!rule.allMedia && rule.mediaIds.length === 0) {
    context.addIssue({ code: "custom", path: ["mediaIds"], message: "Choose at least one post." });
  }
});

export const rulePatch = fields.partial();

export type RuleInput = z.infer<typeof ruleInput>;
export type RulePatch = z.infer<typeof rulePatch>;
