import "server-only";
import { leadFields } from "@/config/lead-fields";
import { CHAT, MAX_DM_BYTES } from "@/config/limits";
import type { Conversation, InstagramAccount, Message, Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api-error";
import { db } from "@/lib/db";
import { RescheduleJob } from "@/lib/jobs/types";
import { enqueue } from "@/lib/jobs/enqueue";
import { describe } from "@/lib/services/conversations";
import { humanTookOver } from "@/lib/services/echoes";
import { leadValues } from "@/lib/services/leads";
import { activeEnd } from "@/lib/services/reply";
import { sendMessage } from "@/lib/services/send";
import { byteLength } from "@/lib/text";
import { secondsFromNow } from "@/lib/time";

export const CHAT_FILTERS = ["all", "bot", "human", "attention"] as const;
export type ChatFilter = (typeof CHAT_FILTERS)[number];

const MAX_CHATS = 100;
const MAX_MESSAGES = 60;

const filterWhere: Record<ChatFilter, Prisma.ConversationWhereInput> = {
  all: {},
  bot: { botPaused: false },
  human: { botPaused: true },
  attention: { needsAttention: true },
};

const chatFields = {
  id: true,
  botPaused: true,
  pauseReason: true,
  aiEndedAt: true,
  aiEndReason: true,
  needsAttention: true,
  unreadCount: true,
  lastInboundAt: true,
  lastMessageAt: true,
  lastMessagePreview: true,
  igConversationId: true,
  contact: { select: { username: true, displayName: true } },
} satisfies Prisma.ConversationSelect;
type ChatRow = Prisma.ConversationGetPayload<{ select: typeof chatFields }>;

function toChat(chat: ChatRow, aiRepliesSince: Date | null) {
  const { contact, igConversationId, aiEndedAt, aiEndReason, lastInboundAt, ...rest } = chat;
  const ended = aiRepliesSince && activeEnd({ aiEndedAt, aiEndReason }, aiRepliesSince);
  return {
    ...rest,
    ...contact,
    // After a normal goodbye the bot still answers a new question.
    closedReason: ended === "FINISHED" ? null : ended,
    windowClosesAt: lastInboundAt && new Date(lastInboundAt.getTime() + CHAT.windowMs),
    instagramUrl: instagramUrl(igConversationId, contact.username),
  };
}

/** Opens the chat on instagram.com, or the profile when the chat's number is not known yet (D53). */
function instagramUrl(threadId: string | null, username: string | null): string | null {
  if (threadId) return `https://www.instagram.com/direct/t/${encodeURIComponent(threadId)}/`;
  return username ? `https://www.instagram.com/${encodeURIComponent(username)}/` : null;
}

type Account = Pick<InstagramAccount, "id" | "aiRepliesSince">;

export async function listChats(account: Account, { filter, q, take = MAX_CHATS }: { filter: ChatFilter; q: string; take?: number }) {
  const contains = { contains: q, mode: "insensitive" as const };
  const items = await db().conversation.findMany({
    where: {
      ...filterWhere[filter],
      contact: { accountId: account.id, ...(q && { OR: [{ username: contains }, { displayName: contains }] }) },
    },
    orderBy: { lastMessageAt: { sort: "desc", nulls: "last" } },
    take,
    select: chatFields,
  });
  return { items: items.map((chat) => toChat(chat, account.aiRepliesSince)) };
}
export type ChatListItem = Awaited<ReturnType<typeof listChats>>["items"][number];

export async function getChat(account: Account, id: string) {
  const chat = await db().conversation.findFirst({
    where: { id, contact: { accountId: account.id } },
    select: {
      ...chatFields,
      contact: { select: { username: true, displayName: true, lead: true } },
      messages: {
        // Drafts that the bot never sent are of no use here.
        where: { NOT: { sender: "BOT", status: "SKIPPED" } },
        orderBy: [{ sentAt: "desc" }, { createdAt: "desc" }],
        take: MAX_MESSAGES,
      },
    },
  });
  if (!chat) throw notFound();
  const { messages, contact, ...rest } = chat;
  const { lead, ...person } = contact;
  const values = lead ? leadValues(lead) : {};
  return {
    conversation: toChat({ ...rest, contact: person }, account.aiRepliesSince),
    lead: lead && {
      id: lead.id,
      status: lead.status,
      details: leadFields.flatMap(({ key, label }) => (values[key] ? [{ label, value: values[key] }] : [])),
    },
    messages: messages.reverse().map(toMessage),
  };
}
export type ChatThread = Awaited<ReturnType<typeof getChat>>;

function toMessage(message: Message) {
  const { id, sender, purpose, attachmentUrl, reaction, status, error, sentAt, deletedAt } = message;
  const text = deletedAt ? "(message deleted)" : describe(message);
  return { id, sender, purpose, text, attachmentUrl, reaction, status, error, sentAt };
}

const notFound = () => new ApiError("NOT_FOUND", "This chat no longer exists.");

async function updateChat(accountId: string, id: string, data: Prisma.ConversationUpdateManyMutationInput) {
  const { count } = await db().conversation.updateMany({ where: { id, contact: { accountId } }, data });
  if (count === 0) throw notFound();
}

/** Takes effect at once: the bot checks the pause again just before it sends. */
export async function pauseChat(accountId: string, id: string): Promise<void> {
  const { count } = await db().conversation.updateMany({
    where: { id, contact: { accountId }, botPaused: false },
    data: { botPaused: true, pauseReason: "MANUAL", pausedAt: new Date() },
  });
  // A chat that is already paused keeps its reason.
  if (count === 0) await updateChat(accountId, id, { botPaused: true });
}

/** Lets the bot answer this chat again, but only new messages (D18). */
export const resumeChat = (accountId: string, id: string) =>
  updateChat(accountId, id, {
    botPaused: false,
    pausedAt: null,
    needsAttention: false,
    unsureCount: 0,
    aiEndedAt: null,
    aiEndReason: null,
    handledThroughAt: new Date(),
  });

export const markRead = (accountId: string, id: string) => updateChat(accountId, id, { unreadCount: 0 });
export const clearAttention = (accountId: string, id: string) => updateChat(accountId, id, { needsAttention: false });

/** Sends the owner's own reply and pauses the bot in this chat. The same clientId never sends twice. */
export async function sendManualReply(
  accountId: string,
  conversationId: string,
  { text, clientId }: { text: string; clientId: string },
) {
  const dedupeKey = `manual:${clientId}`;
  const { message, isNew } = await db().$transaction(async (tx) => {
    // The lock makes the pause and the bot's last check take turns.
    await tx.$queryRaw`SELECT "id" FROM "Conversation" WHERE "id" = ${conversationId} FOR UPDATE`;
    const conversation = await tx.conversation.findFirst({
      where: { id: conversationId, contact: { accountId } },
      include: { contact: { select: { account: { select: { status: true } } } } },
    });
    if (!conversation) throw notFound();
    const existing = await tx.message.findUnique({ where: { dedupeKey } });
    if (existing?.conversationId === conversationId) return { message: existing, isNew: false };
    if (existing) throw new ApiError("CONFLICT", "This reply belongs to another chat.");

    assertCanSend(conversation, conversation.contact.account.status === "CONNECTED", text);
    const now = new Date();
    const created = await tx.message.create({
      data: { conversationId, dedupeKey, sender: "HUMAN", purpose: "MANUAL", text, status: "PENDING", sentAt: now },
    });
    await tx.conversation.update({ where: { id: conversationId }, data: humanTookOver(now) });
    // Finishes the work if this request stops halfway or meets a rate limit.
    await enqueue(
      {
        type: "message.send",
        payload: { messageId: created.id },
        dedupeKey: `message.send:${created.id}`,
        runAt: secondsFromNow(60),
        priority: 30,
      },
      tx,
    );
    return { message: created, isNew: true };
  });

  if (isNew) {
    try {
      await sendMessage(message.id);
    } catch (error) {
      if (!(error instanceof RescheduleJob)) throw error;
    }
  }
  return toMessage(await db().message.findUniqueOrThrow({ where: { id: message.id } }));
}

function assertCanSend({ lastInboundAt }: Conversation, isConnected: boolean, text: string): void {
  if (!isConnected) throw new ApiError("CONFLICT", "Instagram is not connected. See Settings.");
  if (byteLength(text) > MAX_DM_BYTES) {
    throw new ApiError("VALIDATION", `Instagram allows ${MAX_DM_BYTES} bytes. Shorten the message.`);
  }
  if (!lastInboundAt || Date.now() - lastInboundAt.getTime() >= CHAT.windowMs) {
    throw new ApiError("WINDOW_CLOSED", "Instagram allows replies only within 24 hours of the customer's last message.");
  }
}
