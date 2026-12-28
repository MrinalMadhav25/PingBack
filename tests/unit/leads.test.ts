import { describe, expect, it } from "vitest";
import { detectHandover, handoverAfter } from "@/lib/handover";
import { findLeadChanges, findPhone, hasBadPhone, isComplete, missingDetails, normalizePhone, qualify, type LeadValues } from "@/lib/leads";

describe("phone numbers", () => {
  it.each(["098765 43210", "+91-9876543210", "९८७६५४३२१०", "91 98765 43210", "9876543210"])("accepts %s", (value) =>
    expect(normalizePhone(value)).toBe("+919876543210"),
  );
  it.each(["12345", "1234567890", "98765432101", "", "abc"])("rejects %s", (value) =>
    expect(normalizePhone(value)).toBeNull(),
  );
  it.each([
    ["my number is 98765 43210, call after 6", "+919876543210"],
    ["9876543210", "+919876543210"],
    ["2 cakes, 9876543210 for 25-12-2026", "+919876543210"],
    ["old 9876543210 new 9123456789", "+919123456789"],
    ["98765 43210", "+919876543210"],
    ["for 25-12-2026, budget 1500", null],
    ["pin code 400076", null],
  ])("finds the number in: %s", (text, phone) => expect(findPhone(text)).toBe(phone));
  it("knows a wrong number from a date or an amount", () => {
    expect(hasBadPhone("my number is 98765432")).toBe(true);
    expect(hasBadPhone("987654321012")).toBe(true);
    for (const text of ["for 25-12-2026", "Rs 1500 for 2 kg", "400076", "9876543210", ""]) expect(hasBadPhone(text)).toBe(false);
  });
});

describe("lead details", () => {
  const changes = (extracted: LeadValues, more: { current?: LeadValues; lockedFields?: string[]; customerText?: string } = {}) =>
    findLeadChanges({ extracted, current: {}, lockedFields: [], customerText: "", today: "2026-12-28", ...more });

  it("ignores empty and placeholder values", () => {
    expect(changes({ name: "", area: "unknown", notes: "N/A", occasion: null, budget: " - " })).toEqual({});
  });
  it("keeps good values and edits by the owner, and accepts corrections", () => {
    const current = { name: "Riya", phone: "+919876543210" };
    expect(changes({ name: null, phone: "123" }, { current })).toEqual({});
    expect(changes({ name: "Priya" }, { current })).toEqual({ name: "Priya" });
    expect(changes({ name: "Priya" }, { current, lockedFields: ["name"] })).toEqual({});
  });
  it("saves a phone or email only when the customer wrote it", () => {
    const lead = { phone: "9876543210", email: "Riya@Example.com" };
    expect(changes(lead)).toEqual({});
    const customerText = "98765\n43210, riya@example.com";
    expect(changes(lead, { customerText })).toEqual({ phone: "+919876543210", email: "riya@example.com" });
  });
  it("accepts real dates from today on", () => {
    expect(changes({ dateNeeded: "2026-12-28" })).toEqual({ dateNeeded: "2026-12-28" });
    for (const dateNeeded of ["2026-12-27", "2027-02-30", "tomorrow"]) expect(changes({ dateNeeded })).toEqual({});
  });
  it("accepts only listed options", () => {
    expect(changes({ fulfilment: "Pickup" })).toEqual({ fulfilment: "pickup" });
    expect(changes({ fulfilment: "drone" })).toEqual({});
  });
  it("lists what is missing, in order", () => {
    const missing = (lead: LeadValues) => missingDetails(lead, "2026-12-28");
    expect(missing({})).toEqual(["Product", "Date needed", "Name", "Phone"]);
    expect(missing({ productInterest: "cake", dateNeededText: "next week" })).toEqual(["Name", "Phone"]);
    expect(missing({ name: "R", phone: "1", productInterest: "cake", dateNeeded: "2026-12-28" })).toEqual([]);
    // The date of an older order
    expect(missing({ name: "R", phone: "1", productInterest: "cake", dateNeeded: "2026-12-27", dateNeededText: "Sunday" })).toEqual(["Date needed"]);
  });
  it("qualifies once, and never moves a status backwards", () => {
    const now = new Date();
    expect(isComplete({ name: "R", phone: "+919876543210", productInterest: "cake" })).toBe(true);
    expect(isComplete({ name: "R", phone: "+919876543210" })).toBe(false);
    expect(qualify("ENGAGED", null, true, now)).toEqual({ status: "QUALIFIED", qualifiedAt: now });
    expect(qualify("HANDED_OVER", null, true, now)).toEqual({ qualifiedAt: now });
    expect(qualify("WON", now, true, now)).toEqual({});
    expect(qualify("NEW", null, false, now)).toEqual({});
  });
});

describe("handover", () => {
  it.each([
    ["Is it safe for a nut allergy?", "ALLERGY"],
    ["do you have gluten free cake", "ALLERGY"],
    ["मूंगफली से एलर्जी है", "ALLERGY"],
    ["I want a refund", "REFUND"],
    ["mera paisa wapas karo", "REFUND"],
    ["मुझे रिफंड चाहिए", "REFUND"],
    ["The cake was stale", "COMPLAINT"],
    ["cake kharab nikla", "COMPLAINT"],
    ["Can I talk to a real person?", "ASKED_HUMAN"],
    ["owner se baat karao", "ASKED_HUMAN"],
    ["मालिक से बात करनी है", "ASKED_HUMAN"],
  ])("%s is %s", (text, reason) => expect(detectHandover(text)).toBe(reason));

  it.each([
    "What is your cancellation policy?",
    "What is your refund policy?",
    "If I cancel, do I get a refund?",
    "Do you have eggless cakes?",
    "You can call me on 9876543210",
    "Call me Riya",
    "Chocolate cake with nuts please",
    "kya kal delivery ho jayegi?",
  ])("answers normally: %s", (text) => expect(detectHandover(text)).toBeNull());

  it("follows the AI, and gives up after two unsure answers", () => {
    const after = (needsHuman: boolean, unsure: boolean, before: number, intent: "refund" | "other" = "other") =>
      handoverAfter({ needsHuman, unsure, intent }, before);
    expect(after(true, false, 0, "refund")).toBe("REFUND");
    expect(after(true, false, 0)).toBe("ASKED_HUMAN");
    expect(after(false, true, 0)).toBeNull();
    expect(after(false, true, 1)).toBe("BOT_UNSURE");
    expect(after(false, false, 1)).toBeNull();
  });
});
