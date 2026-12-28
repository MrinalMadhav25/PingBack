import type { PauseReason } from "@/generated/prisma/enums";
import type { BotOutput } from "@/lib/llm/schema";

/** The bot gives up when it is unsure this many times in a row. */
const MAX_UNSURE = 2;

const ALLERGY =
  /\ballerg|\b(?:nut|peanut|gluten|dairy|lactose)[\s-]*free\b|\bc(?:o)?eliac\b|\blactose intoleran|एलर्जी|ऐलर्जी/iu;
const REFUND = /\brefund|\bmoney back\b|\bpais[ae]\s+w[ao]pa?s\b|रिफ(?:ं|़ं|ण्)ड|पैसे?\s+वापस/iu;
/** "What is your refund policy?" is a normal question. */
const ABOUT_POLICY = /\bpolicy\b|\brules?\b|\bif\b|\bagar\b|पॉलिसी|अगर/iu;
const COMPLAINT = /\bcomplain|\bworst\b|\brotten\b|\bstale\b|\bshikayat\b|\bkharab\s+(?:tha|thi|nikla|nikli)\b|शिकायत/iu;
const ASKED_HUMAN = [
  /\b(?:talk|speak|connect|chat)\b.{0,20}\b(?:human|person|owner|manager|someone|somebody|team)\b/iu,
  /\b(?:insaan|insan|owner|malik|manager|team|kisi)\s+se\s+baa?t\b/iu,
  /(?:मालिक|इंसान|मैनेजर|ओनर|टीम|किसी)\s+से\s+बात/u,
];

/**
 * Finds clear cases without the AI, so an allergy question never depends on it.
 * Everything less clear is left to needsHuman.
 */
export function detectHandover(text: string): PauseReason | null {
  if (ALLERGY.test(text)) return "ALLERGY";
  if (REFUND.test(text) && !ABOUT_POLICY.test(text)) return "REFUND";
  if (COMPLAINT.test(text)) return "COMPLAINT";
  if (ASKED_HUMAN.some((pattern) => pattern.test(text))) return "ASKED_HUMAN";
  return null;
}

/** The AI's own request for a person, or too much doubt. */
export function handoverAfter(
  { needsHuman, unsure, intent }: Pick<BotOutput, "needsHuman" | "unsure" | "intent">,
  unsureBefore: number,
): PauseReason | null {
  if (needsHuman) {
    if (intent === "allergy") return "ALLERGY";
    if (intent === "refund") return "REFUND";
    if (intent === "complaint") return "COMPLAINT";
    return "ASKED_HUMAN";
  }
  return unsure && unsureBefore + 1 >= MAX_UNSURE ? "BOT_UNSURE" : null;
}
