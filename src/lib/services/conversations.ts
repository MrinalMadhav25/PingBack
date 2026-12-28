import "server-only";
import { randomUUID } from "node:crypto";
import { fixedTexts, type Language } from "@/config/business";
import { CHAT, MAX_DM_BYTES } from "@/config/limits";
import type { ChatEndReason, Conversation, Job, Message, MessageKind, MessagePurpose, Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { InstagramError } from "@/lib/instagram/errors";
import type { MessageEventData, ReactionEventData } from "@/lib/instagram/normalize";
import { enqueue } from "@/lib/jobs/enqueue";
import { RescheduleJob, RetryJob } from "@/lib/jobs/types";
import type { BotOutput } from "@/lib/llm/schema";
import { LlmError, type Turn } from "@/lib/llm/types";
import { writeReply } from "@/lib/llm/write-reply";
import { clientFor } from "@/lib/services/accounts";
import { ensureContact } from "@/lib/services/contacts";
import { listEnabledFaqs } from "@/lib/services/faqs";
import { sendMessage } from "@/lib/services/send";
import { shortenToBytes } from "@/lib/text";
import { secondsFromNow } from "@/lib/time";

const attachmentLabels: Record<Exclude<MessageKind, "TEXT">, string> = {
  IMAGE: "sent a photo",
  VIDEO: "sent a video",
  AUDIO: "sent a voice note",
  SHARE: "shared a post",
  UNSUPPORTED: "sent something that cannot be shown here",
};

const describe = (message: Pick<Message, "kind" | "text">) =>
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
      data: { unreadCount: { increment: 1 } },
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
function canAnswer(message: Pick<Message, "sentAt">, aiRepliesSince: Date | null): boolean {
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

type ReplyPayload = { conversationId: string; messageId: string };

/** Answers all waiting messages of a chat with one reply. */
export async function replyToConversation(job: Pick<Job, "attempts" | "maxAttempts">, payload: ReplyPayload) {
  const { conversationId } = payload;
  // One reply at a time per chat. The lease ends by itself if this worker stops.
  const token = randomUUID();
  const { count } = await db().conversation.updateMany({
    where: { id: conversationId, OR: [{ replyLockUntil: null }, { replyLockUntil: { lt: new Date() } }] },
    data: { replyLockToken: token, replyLockUntil: secondsFromNow(CHAT.leaseSeconds) },
  });
  if (count === 0) {
    const exists = await db().conversation.count({ where: { id: conversationId } });
    if (exists) throw new RescheduleJob(secondsFromNow(10));
    return;
  }
  try {
    await answer(job, payload);
  } finally {
    await db().conversation.updateMany({
      where: { id: conversationId, replyLockToken: token },
      data: { replyLockToken: null, replyLockUntil: null },
    });
  }
}

async function answer(job: Pick<Job, "attempts" | "maxAttempts">, { conversationId, messageId }: ReplyPayload) {
  const conversation = await db().conversation.findUniqueOrThrow({
    where: { id: conversationId },
    include: { contact: { include: { account: true } } },
  });
  const { account } = conversation.contact;
  if (account.status !== "CONNECTED") return; // Nothing can be sent, so do not ask the AI.
  if (!account.botEnabled || !account.aiRepliesSince || conversation.botPaused) return;

  const waiting = await loadWaiting(conversationId, account.aiRepliesSince);
  const newest = waiting.at(-1);
  if (!newest || shouldLeaveToNewerJob(waiting, messageId)) return;

  const dedupeKey = `reply:${conversationId}:${newest.id}`;
  let draft = await db().message.findUnique({ where: { dedupeKey } });
  if (!draft) {
    let ended = activeEnd(conversation, account.aiRepliesSince);
    if ((ended === "OFF_TOPIC" || ended === "STUCK") && waiting.some(({ text }) => asksToRestart(text))) ended = null;
    // The AI still reads messages after a goodbye, because the customer may ask something new.
    const text = ended && ended !== "FINISHED" ? null : await writeText(job, conversationId, waiting, account.aiRepliesSince, ended);
    // Messages may have arrived while the AI was writing. Then one reply should cover them all.
    const now = await loadWaiting(conversationId, account.aiRepliesSince);
    if (!now.some((message) => message.id === newest.id)) return;
    if (shouldLeaveToNewerJob(now, newest.id)) return;
    if (!text) return markHandled(conversationId, newest);
    draft = await saveDraft(conversationId, dedupeKey, text);
  }

  const status = await sendMessage(draft.id);
  if (status === "PENDING" || status === "SENDING") return;
  await markHandled(conversationId, newest);
}

async function markHandled(conversationId: string, newest: Message): Promise<void> {
  await db().conversation.updateMany({
    where: { id: conversationId, OR: [{ handledThroughAt: null }, { handledThroughAt: { lt: newest.createdAt } }] },
    data: { handledThroughAt: newest.createdAt },
  });
}

/** Why the AI stays quiet in this chat, or null when the chat is open. Turning AI replies on again reopens it. */
export function activeEnd(
  { aiEndedAt, aiEndReason }: Pick<Conversation, "aiEndedAt" | "aiEndReason">,
  aiRepliesSince: Date,
): ChatEndReason | null {
  if (!aiEndedAt || aiEndedAt < aiRepliesSince) return null;
  return Date.now() - aiEndedAt.getTime() < CHAT.endedForMs ? aiEndReason : null;
}

/** The closing text tells the customer to send START. */
export const asksToRestart = (text: string | null) => /^\W*(?:re)?start\W*$/i.test(text ?? "");

/** Decides from the AI's reading of the chat whether this reply is the last one. */
export function endReason(
  output: Pick<BotOutput, "chatState" | "needsHuman">,
  uselessTurnsBefore: number,
): ChatEndReason | null {
  const { chatState, needsHuman } = output;
  if (chatState === "abusive") return "ABUSIVE";
  if (needsHuman) return null; // The customer is waiting for a person.
  if (chatState === "finished") return "FINISHED";
  if (!isUseless(chatState) || uselessTurnsBefore + 1 < CHAT.uselessTurnsInARow) return null;
  return chatState === "off_topic" ? "OFF_TOPIC" : "STUCK";
}

const isUseless = (state: unknown) => state === "off_topic" || state === "going_in_circles";

/** The AI's replies in the last 24 hours, and how many useless turns came last in a row. */
async function loadReplyStats(conversationId: string, aiRepliesSince: Date) {
  const dayAgo = new Date(Date.now() - 24 * 3_600_000);
  const replies = await db().message.findMany({
    where: {
      conversationId,
      sender: "BOT",
      purpose: { in: ["CHAT", "FALLBACK"] },
      status: { in: ["SENT", "UNKNOWN"] },
      createdAt: { gte: aiRepliesSince > dayAgo ? aiRepliesSince : dayAgo },
    },
    orderBy: { createdAt: "desc" },
    take: CHAT.maxRepliesPerDay,
    select: { llmMeta: true },
  });
  const states = replies.map(({ llmMeta }) => llmMeta as { chatState?: string; ended?: string } | null);
  const firstOther = states.findIndex((meta) => !isUseless(meta?.chatState) || Boolean(meta?.ended));
  return { replies: replies.length, uselessTurns: firstOther === -1 ? states.length : firstOther };
}

/** Customer messages without an answer, oldest first. */
async function loadWaiting(conversationId: string, aiRepliesSince: Date): Promise<Message[]> {
  const { handledThroughAt } = await db().conversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: { handledThroughAt: true },
  });
  const messages = await db().message.findMany({
    where: {
      conversationId,
      sender: "CUSTOMER",
      deletedAt: null,
      ...(handledThroughAt && { createdAt: { gt: handledThroughAt } }),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return messages.filter((message) => canAnswer(message, aiRepliesSince));
}

/** Each message has its own job, and the job of the newest one answers for all. */
function shouldLeaveToNewerJob(waiting: Message[], messageId: string): boolean {
  if (waiting.at(-1)?.id === messageId) return false;
  return Date.now() - waiting[0].createdAt.getTime() < CHAT.maxGroupMs;
}

type Draft = {
  text: string;
  purpose: MessagePurpose;
  needsAttention: boolean;
  ended: ChatEndReason | null;
  meta: Prisma.InputJsonObject;
};

/** Returns null when a finished chat needs no further answer. */
async function writeText(
  job: Pick<Job, "attempts" | "maxAttempts">,
  conversationId: string,
  waiting: Message[],
  aiRepliesSince: Date,
  ended: ChatEndReason | null,
): Promise<Draft | null> {
  const language = await guessLanguage(conversationId, waiting);
  const fixed = (kind: keyof typeof fixedTexts, needsAttention: boolean, reason: string): Draft => ({
    text: fixedTexts[kind][language],
    purpose: kind === "fallback" ? "FALLBACK" : "CHAT",
    needsAttention,
    ended: null,
    meta: { language, reason },
  });
  const closing = (reason: Exclude<ChatEndReason, "FINISHED">, inLanguage: Language, meta: Prisma.InputJsonObject): Draft => ({
    text: fixedTexts[reason === "ABUSIVE" ? "endAbusive" : reason === "LIMIT" ? "endLimit" : "endUseless"][inLanguage],
    purpose: "CHAT",
    needsAttention: true,
    ended: reason,
    meta: { ...meta, ended: reason },
  });
  const stats = await loadReplyStats(conversationId, aiRepliesSince);
  if (stats.replies >= CHAT.maxRepliesPerDay) return closing("LIMIT", language, { language, reason: "Daily reply limit" });
  if (waiting.every((message) => !message.text)) return fixed("textOnly", false, "No text to answer");

  try {
    const [faqs, turns] = await Promise.all([listEnabledFaqs(), loadTurns(conversationId)]);
    const written = await writeReply({ faqs, turns });
    if (!written.ok) {
      console.warn("reply: refused twice", written.problem);
      return fixed("fallback", true, written.problem);
    }
    const { reply, ...rest } = written.output;
    const end = endReason(rest, stats.uselessTurns);
    if (end === "FINISHED" && ended === "FINISHED") return null; // Goodbye was already said.
    const meta = { ...rest, model: written.model, latencyMs: written.latencyMs };
    if (end && end !== "FINISHED") return closing(end, rest.language, meta);
    return {
      text: reply,
      purpose: "CHAT",
      needsAttention: rest.needsHuman || rest.unsure,
      ended: end,
      meta: end ? { ...meta, ended: end } : meta,
    };
  } catch (error) {
    if (!(error instanceof LlmError)) throw error;
    console.warn("reply: AI not available", error.kind);
    if (job.attempts >= job.maxAttempts) return fixed("fallback", true, error.message);
    const waits = CHAT.llmRetrySeconds;
    const seconds = waits[Math.min(job.attempts, waits.length) - 1];
    throw new RetryJob(error.message, seconds * (1 + Math.random() * 0.2));
  }
}

async function saveDraft(conversationId: string, dedupeKey: string, draft: Draft): Promise<Message> {
  return db().$transaction(async (tx) => {
    // An older draft that was never sent would now be out of place.
    await tx.message.updateMany({
      where: { conversationId, sender: "BOT", purpose: { in: ["CHAT", "FALLBACK"] }, status: "PENDING" },
      data: { status: "SKIPPED", error: "Replaced by a newer reply." },
    });
    await tx.conversation.update({
      where: { id: conversationId },
      data: {
        aiEndedAt: draft.ended ? new Date() : null,
        aiEndReason: draft.ended,
        ...(draft.needsAttention && { needsAttention: true }),
      },
    });
    return tx.message.create({
      data: {
        conversationId,
        dedupeKey,
        sender: "BOT",
        purpose: draft.purpose,
        text: shortenToBytes(draft.text, MAX_DM_BYTES),
        status: "PENDING",
        llmMeta: draft.meta,
        sentAt: new Date(),
      },
    });
  });
}

/** The recent chat as turns for the AI, oldest first. */
async function loadTurns(conversationId: string): Promise<Turn[]> {
  const messages = await db().message.findMany({
    where: {
      conversationId,
      deletedAt: null,
      OR: [{ sender: "CUSTOMER" }, { status: { in: ["SENT", "UNKNOWN"] } }],
    },
    orderBy: [{ sentAt: "desc" }, { createdAt: "desc" }],
    take: CHAT.historyMessages,
    include: { commentEvent: { select: { text: true, media: { select: { caption: true } } } } },
  });
  const turns: Turn[] = [];
  let characters = 0;
  for (const message of messages) {
    const own: Turn[] = [{ role: message.sender === "CUSTOMER" ? "customer" : "business", text: describe(message) }];
    if (message.commentEvent) {
      const caption = message.commentEvent.media?.caption?.slice(0, 100);
      const place = caption ? `post "${caption}"` : "post";
      own.unshift({ role: "customer", text: `(Comment on your ${place}) ${message.commentEvent.text}` });
    }
    characters += own.reduce((sum, turn) => sum + turn.text.length, 0);
    if (turns.length > 0 && characters > CHAT.historyChars) break;
    turns.unshift(...own);
  }
  return mergeTurns(turns);
}

export function mergeTurns(turns: Turn[]): Turn[] {
  const merged: Turn[] = [];
  for (const turn of turns) {
    const last = merged.at(-1);
    if (last?.role === turn.role) last.text += `\n${turn.text}`;
    else merged.push({ ...turn });
  }
  return merged;
}

/** For texts that the AI does not write. */
async function guessLanguage(conversationId: string, waiting: Message[]): Promise<Language> {
  const text = waiting.map((message) => message.text ?? "").join(" ");
  if (text.trim()) return detectLanguage(text);
  const last = await db().message.findFirst({
    where: { conversationId, sender: "CUSTOMER", text: { not: null } },
    orderBy: { sentAt: "desc" },
    select: { text: true },
  });
  return detectLanguage(last?.text ?? "");
}

export function detectLanguage(text: string): Language {
  if (/\p{Script=Devanagari}/u.test(text)) return "hi";
  const hinglish = /\b(?:kya|hai|hain|ka|ki|ke|ko|nahi|aap|mujhe|chahiye|kitna|kitne|kab|kaise|karo|haan|bhi)\b/gi;
  return (text.match(hinglish)?.length ?? 0) >= 2 ? "hinglish" : "en";
}
