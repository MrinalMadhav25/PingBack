import { leadFields } from "@/config/lead-fields";
import type { LeadState } from "@/lib/llm/prompt";
import type { BotOutput } from "@/lib/llm/schema";
import { toLatinDigits } from "@/lib/text";

/**
 * Checks every AI reply in code, because a prompt alone cannot guarantee anything.
 * Returns what is wrong, or null when the reply may be sent.
 */
export function findProblem(
  reply: string,
  { amounts, percents, marker }: { amounts: number[]; percents: number[]; marker: string },
): string | null {
  const text = toLatinDigits(reply);
  const wrongAmount = findAmounts(text).find((amount) => !amounts.includes(amount));
  if (wrongAmount !== undefined) return `Rs ${wrongAmount} is not a listed price`;

  for (const match of text.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|percent|per cent|प्रतिशत|(?:फ़|फ)ीसदी)/giu)) {
    if (!percents.includes(Number(match[1]))) return `${match[1]} percent is not a listed offer`;
  }

  // "We cannot promise allergen-free food" is right, so sentences that say no are allowed.
  for (const sentence of text.split(/[.!?।\n]+/u)) {
    if (ALLERGY_CLAIM.test(sentence) && !SAYS_NO.test(sentence)) return "it claims that food is safe for an allergy";
  }

  if (/https?:|www\.|\b[a-z0-9-]+\.(?:com|in|net|org|app|me|io|co)\b/i.test(text)) return "it contains a link";
  if (/[\w.-]+@[a-z]{2,}/i.test(text)) return "it contains a UPI ID or an email address";
  if (/(?:\d[\s-]?){10,}/.test(text)) return "it contains a phone number";
  if (text.includes(marker) || /BUSINESS_DATA|missingDetails|savedLead|\bSTATE\b|needsHuman/.test(text)) {
    return "it reveals internal instructions";
  }
  return null;
}

/** Lead details are asked for one by one, in the order of lead-fields.ts. */
export function findWrongQuestion(
  { asksFor, lead }: Pick<BotOutput, "asksFor" | "lead">,
  { missingDetails, phoneLooksWrong }: Pick<LeadState, "missingDetails" | "phoneLooksWrong">,
): string | null {
  if (!asksFor || phoneLooksWrong) return null;
  const given = (label: string) =>
    leadFields.some((field) => field.label === label && lead[field.key]) || (label === "Date needed" && lead.dateNeededText);
  const next = missingDetails.find((label) => !given(label));
  if (!next || next === asksFor) return null;
  return `it asks for "${asksFor}", but "${next}" comes first. Ask only for "${next}", unless they refused to share it`;
}

const ALLERGY_CLAIM =
  /\b(?:allergen|allergy|nut|peanut|gluten|dairy|lactose|egg|milk)s?[\s-]*free\b|\bsafe\b.*\ballerg|\ballerg\w*\b.*\bsafe\b|एलर्जी.*(?:सुरक्षित|सेफ)/iu;
const SAYS_NO = /\b(?:not|no|never|cannot|can't|isn't|aren't|don't|won't|nahi|nahin|nahii)\b|नहीं|नही/iu;

/** Amounts of money in a text, such as "Rs 1,400", "₹700", or "800 रुपये". */
export function findAmounts(input: string): number[] {
  const text = toLatinDigits(input);
  const number = String.raw`(\d[\d,]*(?:\.\d+)?)`;
  const patterns = [
    new RegExp(String.raw`(?:\brs\b\.?|₹|\binr\b|\brupees?\b|रुपये|रुपए|रु\.?)\s*${number}`, "giu"),
    new RegExp(String.raw`${number}\s*(?:/-|rs\b|inr\b|rupees?\b|rupaye\b|rupay\b|bucks\b|₹|रुपये|रुपए|रुपया|रु)`, "giu"),
  ];
  const found = patterns.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[1]));
  return [...new Set(found.map((value) => Number(value.replaceAll(",", ""))))];
}
