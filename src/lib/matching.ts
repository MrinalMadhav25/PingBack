export type MatchableRule = {
  matchType: "CONTAINS" | "EXACT_WORD" | "ANY";
  keywords: string[];
  allMedia: boolean;
  mediaIds: string[];
  activatedAt: Date | null;
};

export type RuleChoice<Rule> =
  | { outcome: "MATCHED"; rule: Rule; keyword: string | null }
  | { outcome: "IGNORED_OLD" | "NO_MATCH" };

export function normalizeText(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
}

/** Combining marks stay inside words, which keeps Hindi vowel signs attached. */
export function toWords(text: string): string[] {
  return normalizeText(text).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
}

/** The keyword that matched, null for a rule that takes any comment, or undefined for no match. */
export function findKeyword(
  rule: Pick<MatchableRule, "matchType" | "keywords">,
  text: string,
): string | null | undefined {
  if (rule.matchType === "ANY") return null;
  if (rule.matchType === "CONTAINS") {
    const comment = normalizeText(text);
    return rule.keywords.find((keyword) => normalizeText(keyword) !== "" && comment.includes(normalizeText(keyword)));
  }
  const comment = ` ${toWords(text).join(" ")} `;
  return rule.keywords.find((keyword) => {
    const words = toWords(keyword);
    return words.length > 0 && comment.includes(` ${words.join(" ")} `);
  });
}

/** Rules must be sorted already. The first match wins. */
export function chooseRule<Rule extends MatchableRule>(
  rules: Rule[],
  comment: { text: string; mediaId: string | null; commentedAt: Date },
): RuleChoice<Rule> {
  let onlyTooOld = false;
  for (const rule of rules) {
    if (!rule.allMedia && !(comment.mediaId && rule.mediaIds.includes(comment.mediaId))) continue;
    const keyword = findKeyword(rule, comment.text);
    if (keyword === undefined) continue;
    if (!rule.activatedAt || comment.commentedAt < rule.activatedAt) {
      onlyTooOld = true;
      continue;
    }
    return { outcome: "MATCHED", rule, keyword };
  }
  return { outcome: onlyTooOld ? "IGNORED_OLD" : "NO_MATCH" };
}
