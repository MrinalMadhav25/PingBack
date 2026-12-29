import "server-only";
import { leadFields, type LeadField, type LeadKey } from "@/config/lead-fields";
import type { Lead, Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { findLeadChanges, isComplete, qualify, type LeadValues } from "@/lib/leads";
import { queueAlert } from "@/lib/services/alerts";
import { istParts } from "@/lib/time";

const fields: readonly LeadField[] = leadFields;

/** A lead as plain text values, whatever column they are stored in. */
export function leadValues(lead: Lead): LeadValues {
  const custom = lead.customFields as Record<string, string | null>;
  const values: Record<string, string | null> = {};
  for (const { key, column } of fields) {
    const value = column ? (lead[key as keyof Lead] as string | Date | null) : (custom[key] ?? null);
    values[key] = value instanceof Date ? value.toISOString().slice(0, 10) : value;
  }
  return values;
}

/**
 * Every contact has a lead row, so that no detail is lost. It counts as a lead once the customer
 * names a product or leaves a phone number or email, or once the owner decides the outcome.
 */
export const showsInterest = {
  OR: [
    { productInterest: { not: null } },
    { phone: { not: null } },
    { email: { not: null } },
    { qualifiedAt: { not: null } },
    { status: { in: ["WON", "LOST"] } },
  ],
} satisfies Prisma.LeadWhereInput;

/** The opposite of leadValues, for the values that change. */
export function leadColumns(lead: Pick<Lead, "customFields">, changes: LeadValues): Prisma.LeadUpdateInput {
  const data: Prisma.LeadUpdateInput = {};
  const custom: Record<string, string | null> = {};
  for (const { key, column, type } of fields) {
    const value = changes[key as LeadKey];
    if (value === undefined) continue;
    if (column) Object.assign(data, { [key]: value && type === "date" ? new Date(value) : value });
    else custom[key] = value;
  }
  if (Object.keys(custom).length > 0) data.customFields = { ...(lead.customFields as Prisma.JsonObject), ...custom };
  return data;
}

/** Saves what the customer just told us, and qualifies the lead when it is complete. */
export async function saveLeadDetails(contactId: string, extracted: LeadValues, customerText: string): Promise<LeadValues> {
  return db().$transaction(async (tx) => {
    // The owner may be editing the same lead.
    await tx.$queryRaw`SELECT "id" FROM "Lead" WHERE "contactId" = ${contactId} FOR UPDATE`;
    const lead = await tx.lead.findUniqueOrThrow({ where: { contactId } });
    const now = new Date();
    const current = leadValues(lead);
    const changes = findLeadChanges({
      extracted,
      current,
      lockedFields: lead.lockedFields,
      customerText,
      today: istParts(now).date,
    });
    const values = { ...current, ...changes };
    const data = {
      ...leadColumns(lead, changes),
      ...qualify(lead.status, lead.qualifiedAt, isComplete(values), now),
    };
    if (Object.keys(data).length > 0) await tx.lead.update({ where: { id: lead.id }, data });
    if ("qualifiedAt" in data) await queueAlert(tx, { event: "qualified", contactId }, contactId);
    return values;
  });
}
