import "server-only";
import type { Prisma } from "@/generated/prisma/client";

type Input = {
  accountId: string;
  igsid: string;
  username: string | null;
  at: Date;
  /** Used only when this person has no lead yet. The first source is never replaced. */
  lead: Pick<Prisma.LeadUncheckedCreateInput, "source" | "sourceMediaId" | "triggerKeyword">;
};

/** Finds or creates the person with their chat and lead. */
export async function ensureContact(
  tx: Prisma.TransactionClient,
  { accountId, igsid, username, at, lead }: Input,
): Promise<{ contactId: string; conversationId: string }> {
  const contact = await tx.contact.upsert({
    where: { accountId_igsid: { accountId, igsid } },
    create: { accountId, igsid, username, firstContactAt: at, lastContactAt: at },
    update: username ? { username } : {},
    select: { id: true },
  });
  const contactId = contact.id;
  await tx.contact.updateMany({ where: { id: contactId, lastContactAt: { lt: at } }, data: { lastContactAt: at } });
  const conversation = await tx.conversation.upsert({
    where: { contactId },
    create: { contactId },
    update: {},
    select: { id: true },
  });
  await tx.lead.upsert({ where: { contactId }, create: { contactId, ...lead }, update: {} });
  return { contactId, conversationId: conversation.id };
}
