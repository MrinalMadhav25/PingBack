import "server-only";
import { db } from "@/lib/db";
import type { EchoEventData } from "@/lib/instagram/normalize";
import { RescheduleJob } from "@/lib/jobs/types";
import { ensureContact } from "@/lib/services/contacts";
import { describe } from "@/lib/services/conversations";
import { markMessageSent } from "@/lib/services/send";
import { secondsFromNow } from "@/lib/time";

const RECHECK_SECONDS = 20;
/** One of our own sends has a clear result well before this. */
const MAX_WAIT_MS = 180_000;
/** An older reply is only saved. The chat has moved on since then. */
const PAUSES_FOR_MS = 3_600_000;

/**
 * Instagram reports every message that our account sends. The ones that PingBack did not send were
 * written by a person in the Instagram app, so the bot steps back in that chat.
 */
export async function handleEcho(event: EchoEventData): Promise<void> {
  const account = await db().instagramAccount.findUnique({ where: { igUserId: event.igAccountId } });
  const at = new Date(event.at);
  if (!account || at < account.connectedAt) return;
  if (await db().message.count({ where: { igMessageId: event.messageId } })) return;

  // The echo can arrive before the answer to our own request, so its ID may not be saved yet.
  const isRecent = Date.now() - at.getTime() < MAX_WAIT_MS;
  const own = await db().message.findMany({
    where: {
      conversation: { contact: { accountId: account.id, igsid: event.customerId } },
      sender: { not: "CUSTOMER" },
      OR: [
        { status: { in: ["SENDING", "UNKNOWN"] } },
        {
          status: "SENT",
          // IDs in an unknown format cannot be compared (D36).
          ...(/^\d+$/.test(event.messageId) && { igMessageId: null }),
          sentAt: { gte: new Date(at.getTime() - MAX_WAIT_MS), lte: new Date(at.getTime() + MAX_WAIT_MS) },
        },
      ],
    },
    select: { id: true, text: true, status: true, sentAt: true },
  });
  const same = own.find((message) => message.text?.trim() === event.text?.trim());
  if (same) return markMessageSent(same.id, event.messageId);

  const openComment = await db().commentEvent.count({
    where: {
      accountId: account.id,
      dmStatus: { in: ["SENDING", "UNKNOWN"] },
      updatedAt: { gte: new Date(Date.now() - MAX_WAIT_MS) },
    },
  });
  const isOpen = openComment > 0 || own.some((message) => message.status !== "SENT");
  if (isRecent && isOpen) throw new RescheduleJob(secondsFromNow(RECHECK_SECONDS));

  await db().$transaction(async (tx) => {
    const { conversationId } = await ensureContact(tx, {
      accountId: account.id,
      igsid: event.customerId,
      username: null,
      at,
      lead: { source: "DM" },
    });
    await tx.$queryRaw`SELECT "id" FROM "Conversation" WHERE "id" = ${conversationId} FOR UPDATE`;
    const [message] = await tx.message.createManyAndReturn({
      data: {
        conversationId,
        igMessageId: event.messageId,
        sender: "HUMAN",
        purpose: "MANUAL",
        kind: event.type,
        text: event.text,
        attachmentUrl: event.attachmentUrl,
        status: "SENT",
        sentAt: at,
      },
      skipDuplicates: true,
    });
    if (!message) return;
    const conversation = await tx.conversation.findUniqueOrThrow({ where: { id: conversationId } });
    const isLatest = !conversation.lastMessageAt || conversation.lastMessageAt <= at;
    // After a resume, a late report about an older reply must not pause the chat again.
    const wasHandled = conversation.handledThroughAt !== null && conversation.handledThroughAt > at;
    const pauses = !wasHandled && Date.now() - at.getTime() < PAUSES_FOR_MS;
    await tx.conversation.update({
      where: { id: conversationId },
      data: {
        ...(event.threadId && { igConversationId: event.threadId }),
        ...(isLatest && { lastMessageAt: at, lastMessagePreview: describe(message).slice(0, 120) }),
        ...(pauses && humanTookOver()),
      },
    });
  });
}

/** A person answered this chat, so everything up to now is dealt with. */
export function humanTookOver(now = new Date()) {
  return {
    botPaused: true,
    pauseReason: "HUMAN_REPLY" as const,
    pausedAt: now,
    handledThroughAt: now,
    needsAttention: false,
    unreadCount: 0,
  };
}
