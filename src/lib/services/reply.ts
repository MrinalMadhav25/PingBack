import "server-only";
import { randomUUID } from "node:crypto";
import { fixedTexts, type Language } from "@/config/business";
import { CHAT, MAX_DM_BYTES } from "@/config/limits";
import type {
  ChatEndReason,
  Contact,
  Conversation,
  Job,
  Lead,
  Message,
  MessagePurpose,
  PauseReason,
  Prisma,
} from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { detectHandover, handoverAfter } from "@/lib/handover";
import { RescheduleJob, RetryJob } from "@/lib/jobs/types";
import { findPhone, hasBadPhone, missingDetails, type LeadValues } from "@/lib/leads";
import type { BotOutput } from "@/lib/llm/schema";
import { LlmError, type Turn } from "@/lib/llm/types";
import { writeReply } from "@/lib/llm/write-reply";
import { queueAlert } from "@/lib/services/alerts";
import { canAnswer, describe } from "@/lib/services/conversations";
import { listEnabledFaqs } from "@/lib/services/faqs";
import { leadValues, saveLeadDetails } from "@/lib/services/leads";
import { sendMessage } from "@/lib/services/send";
import { shortenToBytes } from "@/lib/text";
import { istParts, secondsFromNow } from "@/lib/time";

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
    include: { contact: { include: { account: true, lead: true } } },
  });
  const { account } = conversation.contact;
  if (account.status !== "CONNECTED") return; // Nothing can be sent, so do not ask the AI.
  if (!account.botEnabled || !account.aiRepliesSince) return;
  if (conversation.botPaused) return sendClosingLine(conversationId);

  const waiting = await loadWaiting(conversationId, account.aiRepliesSince);
  const newest = waiting.at(-1);
  if (!newest || shouldLeaveToNewerJob(waiting, messageId)) return;

  const dedupeKey = `reply:${conversationId}:${newest.id}`;
  let draft = await db().message.findUnique({ where: { dedupeKey } });
  if (!draft) {
    let ended = activeEnd(conversation, account.aiRepliesSince);
    if ((ended === "OFF_TOPIC" || ended === "STUCK") && waiting.some(({ text }) => asksToRestart(text))) ended = null;
    // The AI still reads messages after a goodbye, because the customer may ask something new.
    const text = ended && ended !== "FINISHED" ? null : await writeText(job, conversation, waiting, account.aiRepliesSince, ended);
    // Messages may have arrived while the AI was writing. Then one reply should cover them all.
    const now = await loadWaiting(conversationId, account.aiRepliesSince);
    if (!now.some((message) => message.id === newest.id)) return;
    if (shouldLeaveToNewerJob(now, newest.id)) return;
    if (!text) return markHandled(conversationId, newest);
    draft = await saveDraft(conversationId, dedupeKey, text);
    if (!draft) return;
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

/** A chat that was just handed over may still owe the customer its one message, for example after a rate limit. */
async function sendClosingLine(conversationId: string): Promise<void> {
  const line = await db().message.findFirst({
    where: { conversationId, sender: "BOT", status: "PENDING", purpose: { in: ["HANDOVER", "FALLBACK"] } },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  if (line) await sendMessage(line.id);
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
  meta: Prisma.InputJsonObject;
  /** The bot stops in this chat until the owner resumes it. */
  handover?: PauseReason;
  ended?: ChatEndReason;
  unsure?: boolean;
};

type Chat = Conversation & { contact: Contact & { lead: Lead | null } };

/** Returns null when a finished chat needs no further answer. */
async function writeText(
  job: Pick<Job, "attempts" | "maxAttempts">,
  { id: conversationId, contactId, contact, unsureCount }: Chat,
  waiting: Message[],
  aiRepliesSince: Date,
  ended: ChatEndReason | null,
): Promise<Draft | null> {
  const language = await guessLanguage(conversationId, waiting);
  const newText = waiting.map((message) => message.text ?? "").join("\n").trim();
  const handOver = (reason: PauseReason, inLanguage: Language, meta: Prisma.InputJsonObject = {}): Draft => ({
    text: fixedTexts[reason === "BOT_ERROR" ? "fallback" : reason === "ALLERGY" ? "handoverAllergy" : "handover"][inLanguage],
    purpose: reason === "BOT_ERROR" ? "FALLBACK" : "HANDOVER",
    handover: reason,
    meta: { language: inLanguage, ...meta, handover: reason },
  });
  const close = (reason: Exclude<ChatEndReason, "FINISHED">, inLanguage: Language, meta: Prisma.InputJsonObject): Draft => ({
    text: fixedTexts[reason === "ABUSIVE" ? "endAbusive" : reason === "LIMIT" ? "endLimit" : "endUseless"][inLanguage],
    purpose: "CHAT",
    ended: reason,
    meta: { ...meta, ended: reason },
  });

  if (!newText) {
    if (unsureCount > 0) return handOver("BOT_UNSURE", language, { reason: "No text to answer" });
    return { text: fixedTexts.textOnly[language], purpose: "CHAT", unsure: true, meta: { language, reason: "No text to answer" } };
  }

  const clearCase = detectHandover(newText);
  if (clearCase) {
    await saveLeadDetails(contactId, { phone: findPhone(newText) }, newText);
    return handOver(clearCase, language, { reason: "Found by the word list" });
  }

  const stats = await loadReplyStats(conversationId, aiRepliesSince);
  if (stats.replies >= CHAT.maxRepliesPerDay) return close("LIMIT", language, { language, reason: "Daily reply limit" });

  try {
    const [faqs, history] = await Promise.all([listEnabledFaqs(), loadHistory(conversationId)]);
    const savedLead = contact.lead ? leadValues(contact.lead) : {};
    const written = await writeReply({
      faqs,
      turns: history.turns,
      leadState: {
        savedLead: Object.fromEntries(Object.entries(savedLead).filter(([, value]) => value)),
        missingDetails: missingDetails(savedLead, istParts(new Date()).date),
        phoneLooksWrong: hasBadPhone(newText),
      },
    });
    if (!written.ok) {
      console.warn("reply: refused twice", written.problem);
      return handOver("BOT_ERROR", language, { reason: written.problem });
    }
    const { reply, lead, ...rest } = written.output;
    await saveLeadDetails(contactId, withPhone(lead, savedLead, newText, history.customerText), history.customerText);

    const meta = { ...rest, model: written.model, latencyMs: written.latencyMs };
    const end = endReason(rest, stats.uselessTurns);
    if (end === "FINISHED" && ended === "FINISHED") return null; // Goodbye was already said.
    if (end && end !== "FINISHED") return close(end, rest.language, meta);
    const handover = handoverAfter(rest, unsureCount);
    if (handover) return handOver(handover, rest.language, meta);
    return {
      text: reply,
      purpose: "CHAT",
      unsure: rest.unsure,
      ...(end && { ended: end }),
      meta: end ? { ...meta, ended: end } : meta,
    };
  } catch (error) {
    if (!(error instanceof LlmError)) throw error;
    console.warn("reply: AI not available", error.kind);
    if (job.attempts >= job.maxAttempts) return handOver("BOT_ERROR", language, { reason: error.message });
    const waits = CHAT.llmRetrySeconds;
    const seconds = waits[Math.min(job.attempts, waits.length) - 1];
    throw new RetryJob(error.message, seconds * (1 + Math.random() * 0.2));
  }
}

/** Code finds a phone number more reliably than the AI, also one that was split over two messages. */
function withPhone(lead: LeadValues, saved: LeadValues, newText: string, customerText: string): LeadValues {
  const phone = findPhone(newText) ?? (saved.phone ? null : findPhone(customerText.split("\n").slice(-2).join(" ")));
  return phone ? { ...lead, phone } : lead;
}

/** Returns null when a person took over while the AI was writing. */
async function saveDraft(conversationId: string, dedupeKey: string, draft: Draft): Promise<Message | null> {
  const now = new Date();
  return db().$transaction(async (tx) => {
    const [{ botPaused }] = await tx.$queryRaw<{ botPaused: boolean }[]>`
      SELECT "botPaused" FROM "Conversation" WHERE "id" = ${conversationId} FOR UPDATE`;
    if (botPaused) return null;
    // An older draft that was never sent would now be out of place.
    await tx.message.updateMany({
      where: { conversationId, sender: "BOT", purpose: { in: ["CHAT", "FALLBACK", "HANDOVER"] }, status: "PENDING" },
      data: { status: "SKIPPED", error: "Replaced by a newer reply." },
    });
    // The pause is saved with the message, so it holds even if the message cannot be sent.
    const { contactId } = await tx.conversation.update({
      where: { id: conversationId },
      data: {
        aiEndedAt: draft.ended ? now : null,
        aiEndReason: draft.ended ?? null,
        unsureCount: draft.unsure ? { increment: 1 } : 0,
        ...(draft.ended && draft.ended !== "FINISHED" && { needsAttention: true }),
        ...(draft.handover && { botPaused: true, pauseReason: draft.handover, pausedAt: now, needsAttention: true }),
      },
    });
    if (draft.handover) {
      await tx.lead.updateMany({
        where: { contactId, status: { in: ["NEW", "ENGAGED", "QUALIFIED"] } },
        data: { status: "HANDED_OVER" },
      });
      await queueAlert(
        tx,
        { event: "handover", contactId, reason: draft.handover },
        `${conversationId}:${now.getTime()}`,
      );
    }
    return tx.message.create({
      data: {
        conversationId,
        dedupeKey,
        sender: "BOT",
        purpose: draft.purpose,
        text: shortenToBytes(draft.text, MAX_DM_BYTES),
        status: "PENDING",
        llmMeta: draft.meta,
        sentAt: now,
      },
    });
  });
}

/** The recent chat as turns for the AI, and all text that the customer wrote in it. Oldest first. */
async function loadHistory(conversationId: string): Promise<{ turns: Turn[]; customerText: string }> {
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
  for (const [index, message] of messages.entries()) {
    // An old order must not look like part of a new one. The DM that started the chat still gives context.
    const quietMs = index > 0 ? messages[index - 1].sentAt.getTime() - message.sentAt.getTime() : 0;
    if (quietMs > CHAT.newChatAfterMs && message.purpose !== "COMMENT_DM") break;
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
  const written = messages.filter((message) => message.sender === "CUSTOMER" && message.text);
  return { turns: mergeTurns(turns), customerText: written.reverse().map((message) => message.text).join("\n") };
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
