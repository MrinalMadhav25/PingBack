import { leadFields, type LeadField, type LeadKey } from "@/config/lead-fields";
import type { LeadStatus } from "@/generated/prisma/enums";
import { toLatinDigits } from "@/lib/text";

export type LeadValues = Partial<Record<LeadKey, string | null>>;

const fields: readonly LeadField[] = leadFields;
const MAX_VALUE_CHARS = 200;
const MAX_OWNER_CHARS = 500;
const PLACEHOLDER = /^(?:unknown|n\/?a|none|null|undefined|nil|not (?:given|provided|specified|stated|mentioned|sure)|-+|\?+)$/i;

const onlyDigits = (text: string) => toLatinDigits(text).replace(/\D/g, "");

/** An Indian mobile number as +91 and 10 digits, or null. */
export function normalizePhone(value: string): string | null {
  const digits = onlyDigits(value).replace(/^0*(?:91(?=\d{10}$))?/, "");
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

// Digits with the usual separators between them, but not dates such as 25-12-2026.
const DATE = /\b\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}\b/g;
const numberGroups = (text: string) =>
  toLatinDigits(text).replace(DATE, "|").match(/\+?\d(?:[ \t().-]{0,3}\d){6,14}/g) ?? [];

/** The last valid phone number in a text. */
export function findPhone(text: string): string | null {
  const exact = [...toLatinDigits(text).matchAll(/(?<!\d)(?:\+?91|0)?([6-9]\d{9})(?!\d)/g)].at(-1);
  if (exact) return `+91${exact[1]}`;
  return numberGroups(text).map(normalizePhone).findLast(Boolean) ?? null;
}

/** True when the customer tried to give a phone number that cannot be right. */
export const hasBadPhone = (text: string) => numberGroups(text).length > 0 && !findPhone(text);

const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(text);
const isRealDate = (text: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(text) && Boolean(new Date(`${text}T00:00:00Z`).toJSON()?.startsWith(text));

/** Checks a value that the owner typed. Empty text clears the field. */
export function parseLeadValue(field: LeadField, raw: string): { value: string | null } | { error: string } {
  const value = raw.trim();
  if (!value) return { value: null };
  switch (field.type) {
    case "phone": {
      const phone = normalizePhone(value);
      return phone ? { value: phone } : { error: "Enter an Indian mobile number with 10 digits." };
    }
    case "email":
      return isEmail(value.toLowerCase()) ? { value: value.toLowerCase() } : { error: "Enter a full email address." };
    case "date":
      return isRealDate(value) ? { value } : { error: "Enter a real date." };
    case "enum":
      return field.options?.includes(value) ? { value } : { error: "Choose one of the options." };
    case "text":
      return value.length <= MAX_OWNER_CHARS ? { value } : { error: `Use at most ${MAX_OWNER_CHARS} characters.` };
  }
}

function cleanValue(field: LeadField, raw: string, customerText: string, today: string): string | null {
  const value = raw.trim().replace(/\s+/g, " ").slice(0, MAX_VALUE_CHARS);
  if (!value || PLACEHOLDER.test(value)) return null;
  switch (field.type) {
    case "phone": {
      // The digits must come from the customer, so the AI cannot invent a number.
      const phone = normalizePhone(value);
      return phone && onlyDigits(customerText).includes(phone.slice(3)) ? phone : null;
    }
    case "email": {
      const email = value.toLowerCase();
      return isEmail(email) && customerText.toLowerCase().includes(email) ? email : null;
    }
    case "date":
      return isRealDate(value) && value >= today ? value : null;
    case "enum":
      return field.options?.includes(value.toLowerCase()) ? value.toLowerCase() : null;
    case "text":
      return value;
  }
}

/** Only new, valid values. A good value is never replaced by an empty or invalid one. */
export function findLeadChanges(input: {
  extracted: LeadValues;
  current: LeadValues;
  lockedFields: readonly string[];
  customerText: string;
  today: string;
}): LeadValues {
  const { extracted, current, lockedFields, customerText, today } = input;
  const changes: LeadValues = {};
  for (const field of fields) {
    const key = field.key as LeadKey;
    const raw = extracted[key];
    if (!raw || lockedFields.includes(key)) continue;
    const value = cleanValue(field, raw, customerText, today);
    if (value && value !== current[key]) changes[key] = value;
  }
  return changes;
}

const has = (lead: LeadValues, key: string): boolean =>
  Boolean(lead[key as LeadKey]) || (key === "dateNeeded" && Boolean(lead.dateNeededText));

export const isComplete = (lead: LeadValues) =>
  fields.filter((field) => field.required).every((field) => has(lead, field.key));

/** What the bot may still ask for, in order. A date that has passed belongs to an older order. */
export const missingDetails = (lead: LeadValues, today: string) =>
  fields
    .filter((field) => field.askFor && (!has(lead, field.key) || (field.type === "date" && isPast(lead, field.key, today))))
    .map((field) => field.label);

function isPast(lead: LeadValues, key: string, today: string): boolean {
  const date = lead[key as LeadKey];
  return Boolean(date) && date! < today;
}

/** Status only moves forward here. WON and LOST belong to the owner. */
export function qualify(status: LeadStatus, qualifiedAt: Date | null, complete: boolean, now: Date) {
  if (!complete) return {};
  return {
    ...(!qualifiedAt && { qualifiedAt: now }),
    ...((status === "NEW" || status === "ENGAGED") && { status: "QUALIFIED" as const }),
  };
}
