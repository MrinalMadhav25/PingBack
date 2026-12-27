import type { RuleInput } from "@/lib/rule-input";

/** Fills the new-rule form. Nothing is active until the owner saves it switched on. */
export const starterRule: RuleInput = {
  name: "Price enquiries",
  enabled: false,
  allMedia: true,
  mediaIds: [],
  matchType: "EXACT_WORD",
  keywords: ["price", "prices", "cake", "cakes", "order", "rate", "rates", "कीमत"],
  publicReplies: [
    "Thanks for asking! We have sent you the details in a DM.",
    "Hi! Please check your DMs, we have shared our prices there.",
    "Thank you! The details are in your DMs 🍰",
  ],
  dmText: [
    "Hi! Thanks for your interest in Sugarloom Bakes 🍰",
    "",
    "Our cakes, per half kg:",
    "Butterscotch: Rs 600",
    "Chocolate truffle: Rs 700",
    "Fresh fruit: Rs 750",
    "Red velvet: Rs 800",
    "Eggless: Rs 50 extra per half kg",
    "",
    "Theme cakes start at Rs 1,400 per kg.",
    "",
    "Which cake would you like, and for what date?",
  ].join("\n"),
  priority: 100,
};
