export type LeadField = {
  key: string;
  /** false = stored in the customFields column, so a new field needs no database change. */
  column: boolean;
  label: string;
  type: "text" | "phone" | "email" | "date" | "enum";
  options?: readonly [string, ...string[]];
  /** A lead is qualified when it has all required fields. */
  required: boolean;
  /** The bot asks for these, in this order. All others are saved only when offered. */
  askFor: boolean;
  /** Tells the AI what to put here. */
  hint: string;
};

/** What the bot collects. Change this list to collect something else. */
export const leadFields = [
  { key: "productInterest", column: true, label: "Product", type: "text", required: true, askFor: true, hint: "What they want, such as chocolate truffle cake, eggless" },
  { key: "dateNeeded", column: true, label: "Date needed", type: "date", required: false, askFor: true, hint: "YYYY-MM-DD, worked out from today in STATE" },
  { key: "name", column: true, label: "Name", type: "text", required: true, askFor: true, hint: "The customer's own name, not the name on a cake" },
  { key: "phone", column: true, label: "Phone", type: "phone", required: true, askFor: true, hint: "Indian mobile number with 10 digits" },
  { key: "dateNeededText", column: true, label: "Date in their words", type: "text", required: false, askFor: false, hint: "The customer's own words for the date" },
  { key: "email", column: true, label: "Email", type: "email", required: false, askFor: false, hint: "Email address" },
  { key: "area", column: true, label: "Area", type: "text", required: false, askFor: false, hint: "Where they live or want delivery" },
  { key: "occasion", column: true, label: "Occasion", type: "text", required: false, askFor: false, hint: "Such as birthday or anniversary" },
  { key: "quantity", column: true, label: "Quantity or size", type: "text", required: false, askFor: false, hint: "Such as 1 kg or 12 cupcakes" },
  { key: "budget", column: true, label: "Budget", type: "text", required: false, askFor: false, hint: "Only if they name a budget" },
  { key: "fulfilment", column: true, label: "Delivery or pickup", type: "enum", options: ["delivery", "pickup"], required: false, askFor: false, hint: "Only if they chose one" },
  { key: "preferredContactTime", column: true, label: "Best time to call", type: "text", required: false, askFor: false, hint: "When the team may call" },
  { key: "notes", column: true, label: "Notes", type: "text", required: false, askFor: false, hint: "Other wishes, such as the design or the text on the cake" },
] as const satisfies readonly LeadField[];

export type LeadKey = (typeof leadFields)[number]["key"];
