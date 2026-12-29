import "server-only";
import { z } from "zod";
import { leadFields, type LeadField, type LeadKey } from "@/config/lead-fields";
import type { InstagramAccount, Prisma } from "@/generated/prisma/client";
import { LeadStatus } from "@/generated/prisma/enums";
import { ApiError } from "@/lib/api-error";
import { db } from "@/lib/db";
import { leadsToCsv } from "@/lib/lead-csv";
import { isComplete, parseLeadValue, qualify, type LeadValues } from "@/lib/leads";
import { leadColumns, leadValues, showsInterest } from "@/lib/services/leads";
import { toLatinDigits } from "@/lib/text";

const MAX_EXPORT = 5000;
const fields: readonly LeadField[] = leadFields;

export const leadQuery = z.object({
  q: z.string().trim().max(100).default(""),
  status: z.enum(LeadStatus).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
type LeadQuery = z.infer<typeof leadQuery>;

const leadKeys = fields.map((field) => field.key) as [LeadKey, ...LeadKey[]];
export const leadPatch = z.object({
  status: z.enum(LeadStatus).optional(),
  values: z.partialRecord(z.enum(leadKeys), z.string().max(1000)).optional(),
});
type LeadPatch = z.infer<typeof leadPatch>;

const include = {
  contact: {
    select: {
      id: true,
      username: true,
      displayName: true,
      firstContactAt: true,
      lastContactAt: true,
      conversation: { select: { id: true } },
    },
  },
} satisfies Prisma.LeadInclude;
type LeadRow = Prisma.LeadGetPayload<{ include: typeof include }>;

function toLead(row: LeadRow) {
  const { conversation, id: contactId, ...person } = row.contact;
  return {
    id: row.id,
    contactId,
    conversationId: conversation?.id ?? null,
    ...person,
    status: row.status,
    qualifiedAt: row.qualifiedAt,
    values: leadValues(row),
    lockedFields: row.lockedFields,
    source: row.source,
    triggerKeyword: row.triggerKeyword,
  };
}
export type LeadItem = ReturnType<typeof toLead>;

function searchWhere(accountId: string, { q, status }: Pick<LeadQuery, "q" | "status">): Prisma.LeadWhereInput {
  const contains = { contains: q, mode: "insensitive" as const };
  const digits = toLatinDigits(q).replace(/\D/g, "");
  return {
    status,
    contact: { accountId },
    AND: showsInterest,
    ...(q && {
      OR: [
        { contact: { username: contains } },
        { contact: { displayName: contains } },
        { name: contains },
        { email: contains },
        { area: contains },
        { productInterest: contains },
        // "98765 43210" must find +919876543210.
        ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
      ],
    }),
  };
}

export async function listLeads(accountId: string, query: LeadQuery) {
  const rows = await db().lead.findMany({
    where: searchWhere(accountId, query),
    orderBy: [{ contact: { lastContactAt: "desc" } }, { id: "asc" }],
    take: query.limit + 1,
    include,
  });
  return { items: rows.slice(0, query.limit).map(toLead), hasMore: rows.length > query.limit };
}

const notFound = () => new ApiError("NOT_FOUND", "This lead no longer exists.");

export async function getLead(accountId: string, id: string) {
  const row = await db().lead.findFirst({ where: { id, contact: { accountId } }, include });
  if (!row) throw notFound();
  const media = row.sourceMediaId
    ? await db().instagramMedia.findUnique({ where: { igMediaId: row.sourceMediaId }, select: { permalink: true, caption: true } })
    : null;
  return { ...toLead(row), sourcePost: media };
}
export type LeadDetail = Awaited<ReturnType<typeof getLead>>;

/** Saves the owner's changes. The bot never replaces a value that the owner wrote. */
export async function updateLead(account: Pick<InstagramAccount, "id">, id: string, patch: LeadPatch): Promise<LeadDetail> {
  const changes: LeadValues = {};
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const key = field.key as LeadKey;
    const raw = patch.values?.[key];
    if (raw === undefined) continue;
    const parsed = parseLeadValue(field, raw);
    if ("error" in parsed) errors[key] = parsed.error;
    else changes[key] = parsed.value;
  }
  if (Object.keys(errors).length > 0) {
    throw new ApiError("VALIDATION", "Check the highlighted fields.", { fields: errors });
  }

  await db().$transaction(async (tx) => {
    // The bot may be saving details to the same lead.
    await tx.$queryRaw`SELECT "id" FROM "Lead" WHERE "id" = ${id} FOR UPDATE`;
    const lead = await tx.lead.findFirst({ where: { id, contact: { accountId: account.id } } });
    if (!lead) throw notFound();
    const locked = new Set(lead.lockedFields);
    for (const [key, value] of Object.entries(changes)) {
      // An emptied field is open again, because the bot will ask for it.
      if (value) locked.add(key);
      else locked.delete(key);
    }
    const complete = isComplete({ ...leadValues(lead), ...changes });
    await tx.lead.update({
      where: { id },
      data: {
        ...leadColumns(lead, changes),
        ...qualify(lead.status, lead.qualifiedAt, complete, new Date()),
        ...(patch.status && { status: patch.status }),
        lockedFields: [...locked],
      },
    });
  });
  return getLead(account.id, id);
}

export async function exportLeads(accountId: string, query: Pick<LeadQuery, "q" | "status">): Promise<string> {
  const rows = await db().lead.findMany({
    where: searchWhere(accountId, query),
    orderBy: [{ contact: { lastContactAt: "desc" } }, { id: "asc" }],
    take: MAX_EXPORT,
    include,
  });
  const media = await db().instagramMedia.findMany({
    where: { igMediaId: { in: rows.flatMap((row) => row.sourceMediaId ?? []) } },
    select: { igMediaId: true, permalink: true },
  });
  const links = new Map(media.map((item) => [item.igMediaId, item.permalink]));
  return leadsToCsv(
    rows.map((row) => ({ ...toLead(row), sourcePost: row.sourceMediaId && (links.get(row.sourceMediaId) ?? row.sourceMediaId) })),
  );
}

/**
 * Removes a customer and everything they wrote. Comment rows stay without their content, because
 * otherwise polling would find the comment again and answer it a second time.
 */
export async function deleteContact(accountId: string, id: string): Promise<void> {
  const contact = await db().contact.findFirst({
    where: { id, accountId },
    include: {
      conversation: { select: { id: true, messages: { where: { status: { not: "SENT" } }, select: { id: true } } } },
    },
  });
  if (!contact) throw new ApiError("NOT_FOUND", "This customer no longer exists.");
  const { igsid, username, conversation } = contact;
  const ids = [id, ...(conversation ? [conversation.id, ...conversation.messages.map((message) => message.id)] : [])];
  // Comments that matched no rule are not linked to the contact, but they carry the username.
  const theirs: Prisma.CommentEventWhereInput = {
    accountId,
    OR: [{ contactId: id }, ...(username ? [{ username: { equals: username, mode: "insensitive" as const } }] : [])],
  };
  await db().$transaction(async (tx) => {
    const comments = await tx.commentEvent.findMany({ where: theirs, select: { igCommentId: true } });
    await tx.inboundEvent.updateMany({
      where: {
        OR: [
          { dedupeKey: { in: comments.map((comment) => `comment:${comment.igCommentId}`) } },
          { payload: { path: ["fromId"], equals: igsid } },
          { payload: { path: ["customerId"], equals: igsid } },
        ],
      },
      data: { payload: {}, processedAt: new Date(), error: null },
    });
    await tx.commentEvent.updateMany({ where: theirs, data: { username: null, text: "" } });
    await tx.job.deleteMany({
      where: { status: { in: ["QUEUED", "FAILED"] }, OR: ids.map((value) => ({ dedupeKey: { contains: value } })) },
    });
    await tx.contact.delete({ where: { id } });
  });
}
