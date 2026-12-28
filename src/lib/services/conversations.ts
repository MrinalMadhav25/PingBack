import "server-only";
import { CHAT } from "@/config/limits";
import type { Message, MessageKind, Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api-error";
import { db } from "@/lib/db";
import { InstagramError } from "@/lib/instagram/errors";
import type { MessageEventData, ReactionEventData } from "@/lib/instagram/normalize";
import { enqueue } from "@/lib/jobs/enqueue";
import { clientFor, requireAccount } from "@/lib/services/accounts";
import { ensureContact } from "@/lib/services/contacts";
import { secondsFromNow } from "@/lib/time";

const attachmentLabels: Record<Exclude<MessageKind, "TEXT">, string> = {
  IMAGE: "sent a photo",
  VIDEO: "sent a video",
  AUDIO: "sent a voice note",
  SHARE: "shared a post",
  UNSUPPORTED: "sent something that cannot be shown here",
};

export const describe = (message: Pick<Message, "kind" | "text">) =>
  message.text ?? (message.kind === "TEXT" ? "" : `(${attachmentLabels[message.kind]})`);

/** Saves a customer's message, and queues a reply when the AI may answer. */
export async function handleMessage(event: MessageEventData): Promise<void> {
  const account = await db().instagramAccount.findUnique({ where: { igUserId: event.igAccountId } });
  if (!account || event.fromId === account.igUserId) return;
  if (event.deleted) return deleteMessage(event.messageId);

  const at = new Date(event.at);
  await db().$transaction(async (tx) => {
    const { contactId, conversationId } = await ensureContact(tx, {
      accountId: account.id,
      igsid: event.fromId,
      username: event.username,
      at,
      lead: { source: "DM" },
    });
    if (await isRepeat(tx, conversationId, event)) return;
    const [message] = await tx.message.createManyAndReturn({
      data: {
        conversationId,
        igMessageId: event.messageId,
        sender: "CUSTOMER",
        kind: event.type,
        text: event.text,
        attachmentUrl: event.attachmentUrl,
        sentAt: at,
        createdAt: new Date(),
      },
      skipDuplicates: true,
    });
    if (!message) return; // Seen before, by webhook or by polling.

    const conversation = await tx.conversation.update({
      where: { id: conversationId },
      data: { unreadCount: { increment: 1 }, ...(event.threadId && { igConversationId: event.threadId }) },
      include: { contact: { select: { username: true } } },
    });
    // Messages can arrive out of order, and these times never move backwards.
    await tx.conversation.updateMany({
      where: { id: conversationId, OR: [{ lastInboundAt: null }, { lastInboundAt: { lt: at } }] },
      data: { lastInboundAt: at },
    });
    await tx.conversation.updateMany({
      where: { id: conversationId, OR: [{ lastMessageAt: null }, { lastMessageAt: { lt: at } }] },
      data: { lastMessageAt: at, lastMessagePreview: describe(message).slice(0, 120) },
    });
    await tx.lead.updateMany({ where: { contactId, status: "NEW" }, data: { status: "ENGAGED" } });

    if (!conversation.contact.username) {
      await enqueue({ type: "contact.profile", payload: { contactId }, dedupeKey: `profile:${contactId}` }, tx);
    }
    if (account.botEnabled && !conversation.botPaused && canAnswer(message, account.aiRepliesSince)) {
      await enqueue(
        {
          type: "conversation.reply",
          payload: { conversationId, messageId: message.id },
          dedupeKey: `reply:${conversationId}:${message.id}`,
          runAt: secondsFromNow(CHAT.groupSeconds),
          priority: 40,
        },
        tx,
      );
    }
  });
}

/** Only messages sent after the AI was switched on, and still inside the 24-hour window. */
export function canAnswer(message: Pick<Message, "sentAt">, aiRepliesSince: Date | null): boolean {
  if (!aiRepliesSince) return false;
  // Polled times have no milliseconds.
  const since = Math.floor(aiRepliesSince.getTime() / 1000) * 1000;
  const sentAt = message.sentAt.getTime();
  return sentAt >= since && Date.now() - sentAt < CHAT.windowMs;
}

/** If Instagram changes its ID format, the webhook and polling IDs of one message differ (D36). */
async function isRepeat(tx: Prisma.TransactionClient, conversationId: string, event: MessageEventData) {
  if (/^\d+$/.test(event.messageId)) return false;
  const at = Date.parse(event.at);
  const same = await tx.message.findFirst({
    where: {
      conversationId,
      sender: "CUSTOMER",
      text: event.text,
      sentAt: { gte: new Date(at - 2000), lte: new Date(at + 2000) },
    },
    select: { id: true },
  });
  return same !== null;
}

/** The customer unsent a message, so its content is removed here too. */
async function deleteMessage(igMessageId: string): Promise<void> {
  const message = await db().message.findUnique({ where: { igMessageId } });
  if (!message) return;
  await db().$transaction([
    db().message.update({
      where: { id: message.id },
      data: { deletedAt: new Date(), text: null, attachmentUrl: null },
    }),
    db().conversation.updateMany({
      where: { id: message.conversationId, lastMessageAt: message.sentAt },
      data: { lastMessagePreview: "Message deleted" },
    }),
    db().inboundEvent.deleteMany({ where: { dedupeKey: `message:${igMessageId}` } }),
  ]);
}

/** Reactions are shown on the message. They never get a reply. */
export async function handleReaction(event: ReactionEventData): Promise<void> {
  await db().message.updateMany({ where: { igMessageId: event.messageId }, data: { reaction: event.emoji } });
}

/** Message webhooks carry only an ID, so the username is looked up once. */
export async function loadProfile(contactId: string): Promise<void> {
  const contact = await db().contact.findUnique({ where: { id: contactId }, include: { account: true } });
  if (!contact || contact.username || contact.account.status !== "CONNECTED") return;
  try {
    const { username, name } = await clientFor(contact.account).getProfile(contact.igsid);
    await db().contact.update({ where: { id: contactId }, data: { username, displayName: name } });
  } catch (error) {
    // The chat works without a name.
    if (!(error instanceof InstagramError) || error.kind === "unknown") throw error;
    console.warn("profile: not available", error.code);
  }
}

/** Opens the chat on instagram.com, or the profile when the chat's number is not known yet. */
function instagramUrl(threadId: string | null, username: string | null): string | null {
  if (threadId) return `https://www.instagram.com/direct/t/${encodeURIComponent(threadId)}/`;
  return username ? `https://www.instagram.com/${encodeURIComponent(username)}/` : null;
}

/** Chats where a person should look, newest first. */
export async function listWaitingChats() {
  const account = await requireAccount();
  const items = await db().conversation.findMany({
    where: { contact: { accountId: account.id }, OR: [{ botPaused: true }, { needsAttention: true }] },
    orderBy: { lastMessageAt: { sort: "desc", nulls: "last" } },
    take: 50,
    select: {
      id: true,
      botPaused: true,
      pauseReason: true,
      aiEndReason: true,
      igConversationId: true,
      contact: { select: { username: true, displayName: true } },
      messages: {
        where: { deletedAt: null, status: { not: "SKIPPED" } },
        orderBy: [{ sentAt: "desc" }, { createdAt: "desc" }],
        take: 6,
        select: { id: true, sender: true, kind: true, text: true, status: true, sentAt: true },
      },
    },
  });
  return {
    items: items.map(({ igConversationId, messages, ...chat }) => ({
      ...chat,
      instagramUrl: instagramUrl(igConversationId, chat.contact.username),
      messages: messages.reverse().map((message) => ({ ...message, text: describe(message) })),
    })),
  };
}

export type WaitingChat = Awaited<ReturnType<typeof listWaitingChats>>["items"][number];

/** Lets the bot answer this chat again, but only new messages (D18). */
export async function resumeChat(accountId: string, id: string): Promise<void> {
  const { count } = await db().conversation.updateMany({
    where: { id, contact: { accountId } },
    data: {
      botPaused: false,
      pausedAt: null,
      needsAttention: false,
      unsureCount: 0,
      aiEndedAt: null,
      aiEndReason: null,
      handledThroughAt: new Date(),
    },
  });
  if (count === 0) throw new ApiError("NOT_FOUND", "This chat no longer exists.");
}
