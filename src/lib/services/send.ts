import "server-only";
import { CHAT, MAX_DM_BYTES, PRIVATE_REPLY_DAYS, RATE_LIMIT_WAIT_SECONDS } from "@/config/limits";
import type {
  CommentEvent,
  Conversation,
  DeliveryStatus,
  InstagramAccount,
  Message,
  Prisma,
} from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { InstagramError } from "@/lib/instagram/errors";
import { messageKey } from "@/lib/instagram/message-key";
import type { InstagramMessage } from "@/lib/instagram/types";
import { enqueue } from "@/lib/jobs/enqueue";
import { RescheduleJob } from "@/lib/jobs/types";
import { clientFor, stopIfRefused } from "@/lib/services/accounts";
import { ensureContact } from "@/lib/services/contacts";
import { byteLength } from "@/lib/text";
import { secondsFromNow } from "@/lib/time";

export type ReplyTarget = "public" | "dm";
export type ReplyJob = { commentEventId: string; text: string; isRetry?: boolean };
export type ReconcileJob = ReplyJob & { target: ReplyTarget; attemptAt: string };

/** Routes end after 60 seconds, so a reply still SENDING after this long has lost its worker. */
const LOST_AFTER_MS = 150_000;
const RECONCILE_AFTER_SECONDS = 30;
const NOT_CONFIRMED = "Instagram did not confirm this. Check in Instagram whether it was sent.";

const JOB_TYPE = { public: "comment.public_reply", dm: "comment.private_reply" } as const;

const statusOf = (comment: CommentEvent, target: ReplyTarget): DeliveryStatus =>
  target === "public" ? comment.publicReplyStatus : comment.dmStatus;

/** The two replies have their own columns, so a change to one never touches the other. */
function patch(target: ReplyTarget, status: DeliveryStatus, error: string | null = null) {
  return target === "public"
    ? { publicReplyStatus: status, publicReplyError: error }
    : { dmStatus: status, dmError: error };
}
const whereStatus = (id: string, target: ReplyTarget, status: DeliveryStatus) =>
  target === "public" ? { id, publicReplyStatus: status } : { id, dmStatus: status };

/** Sends one reply to a comment, publicly or by DM, at most once. */
export async function sendCommentReply(target: ReplyTarget, job: ReplyJob): Promise<void> {
  const comment = await db().commentEvent.findUnique({
    where: { id: job.commentEventId },
    include: { account: true, contact: { select: { igsid: true } } },
  });
  if (!comment) return;
  const { account } = comment;
  if (account.rateLimitedUntil && account.rateLimitedUntil > new Date()) {
    throw new RescheduleJob(account.rateLimitedUntil);
  }

  // Before the claim: if the token cannot be read, nothing is left half sent.
  const client = clientFor(account);
  const claim = await claimReply(target, comment.id);
  if (claim === "busy") throw new RescheduleJob(secondsFromNow(180));
  if (claim === "lost") return markUnknown(target, comment, job, comment.updatedAt);
  if (claim === "stop") return;

  const attemptAt = new Date();
  let result: { recipientId: string | null; igId: string | null };
  try {
    if (target === "public") {
      result = { recipientId: null, igId: await client.replyToComment(comment.igCommentId, job.text) };
    } else {
      const sent = await client.sendPrivateReply(account.igUserId, comment.igCommentId, job.text);
      result = { recipientId: sent.recipientId, igId: sent.messageId };
    }
  } catch (error) {
    if (!(error instanceof InstagramError)) throw error;
    return handleSendError(target, comment, account, job, attemptAt, error);
  }
  await markSent(target, comment.id, { ...result, text: job.text, sentAt: attemptAt });
}

/** The last checks before sending. They run under a lock, so a pause that came first always wins. */
async function claimReply(target: ReplyTarget, id: string): Promise<"send" | "stop" | "busy" | "lost"> {
  return db().$transaction(async (tx) => {
    if (target === "dm") {
      await tx.$queryRaw`
        SELECT c."id" FROM "Conversation" c JOIN "CommentEvent" e ON e."contactId" = c."contactId"
        WHERE e."id" = ${id} FOR UPDATE OF c`;
    }
    const comment = await tx.commentEvent.findUniqueOrThrow({
      where: { id },
      include: { account: true, contact: { include: { conversation: true } } },
    });
    const status = statusOf(comment, target);
    if (status === "SENDING") {
      return Date.now() - comment.updatedAt.getTime() > LOST_AFTER_MS ? "lost" : "busy";
    }
    if (status !== "PENDING") return "stop";

    const reason = skipReason(target, comment);
    const { count } = await tx.commentEvent.updateMany({
      where: whereStatus(id, target, "PENDING"),
      data: reason ? patch(target, "SKIPPED", reason) : patch(target, "SENDING"),
    });
    return count === 1 && !reason ? "send" : "stop";
  });
}

type CommentWithChat = Prisma.CommentEventGetPayload<{
  include: { account: true; contact: { include: { conversation: true } } };
}>;

function skipReason(target: ReplyTarget, comment: CommentWithChat): string | null {
  if (!comment.account.botEnabled) return "The bot was paused.";
  if (comment.account.status !== "CONNECTED") return "Instagram was not connected.";
  if (target === "public") return null;
  if (comment.contact?.conversation?.botPaused) return "The bot is paused in this chat.";
  if (Date.now() - comment.commentedAt.getTime() > PRIVATE_REPLY_DAYS * 86_400_000) {
    return `Instagram allows a DM only within ${PRIVATE_REPLY_DAYS} days of the comment.`;
  }
  return null;
}

async function handleSendError(
  target: ReplyTarget,
  comment: CommentEvent,
  account: InstagramAccount,
  job: ReplyJob,
  attemptAt: Date,
  error: InstagramError,
): Promise<void> {
  if (error.kind === "unknown") return markUnknown(target, comment, job, attemptAt);

  const sending = whereStatus(comment.id, target, "SENDING");
  if (error.kind === "rate_limited") {
    const until = await pauseForRateLimit(account.id, error);
    await db().commentEvent.updateMany({
      where: sending,
      data: patch(target, "PENDING", "Instagram's limit was reached. Waiting to try again."),
    });
    throw new RescheduleJob(until);
  }
  await stopIfRefused(account.id, error);
  await db().commentEvent.updateMany({ where: sending, data: patch(target, "FAILED", error.message.slice(0, 500)) });
}

/** The reply may have been sent, so look for it before trying again. */
async function markUnknown(target: ReplyTarget, comment: CommentEvent, job: ReplyJob, attemptAt: Date) {
  await db().$transaction(async (tx) => {
    const { count } = await tx.commentEvent.updateMany({
      where: whereStatus(comment.id, target, "SENDING"),
      data: patch(target, "UNKNOWN", "No clear answer from Instagram. Checking whether it was sent."),
    });
    if (count === 0) return;
    const payload: ReconcileJob = { ...job, target, attemptAt: attemptAt.toISOString() };
    await enqueue(
      {
        type: "message.reconcile",
        payload,
        dedupeKey: `reconcile:${target}:${comment.igCommentId}:${job.isRetry ? 2 : 1}`,
        runAt: secondsFromNow(RECONCILE_AFTER_SECONDS),
        priority: 60,
      },
      tx,
    );
  });
}

/** After an unclear answer: found means sent, clearly missing means one more try. */
export async function reconcileReply(job: ReconcileJob): Promise<void> {
  const { target, text } = job;
  const comment = await db().commentEvent.findUnique({
    where: { id: job.commentEventId },
    include: { account: true, contact: { select: { igsid: true } } },
  });
  if (!comment || statusOf(comment, target) !== "UNKNOWN") return;
  const { account } = comment;
  // Instagram rounds times down to a second, and clocks differ a little.
  const since = Date.parse(job.attemptAt) - 60_000;

  let found: { igId: string } | null | "cannot_tell";
  try {
    const client = clientFor(account);
    const list =
      target === "public"
        ? await client.listReplies(comment.igCommentId)
        : comment.contact && (await client.listRecentMessages(account.igUserId, comment.contact.igsid));
    if (!list) found = "cannot_tell";
    else {
      const match = list.find(
        (item) => item.fromId === account.igUserId && item.text === text && item.at.getTime() >= since,
      );
      found = match ? { igId: match.id } : null;
    }
  } catch (error) {
    if (!(error instanceof InstagramError)) throw error;
    if (error.kind === "rate_limited") throw new RescheduleJob(await pauseForRateLimit(account.id, error));
    if (error.kind === "unknown") throw error; // The job tries again later.
    await stopIfRefused(account.id, error);
    found = "cannot_tell";
  }

  if (found && found !== "cannot_tell") {
    await markSent(target, comment.id, {
      recipientId: null,
      igId: found.igId,
      text,
      sentAt: new Date(job.attemptAt),
    });
    return;
  }
  if (found === null && !job.isRetry) {
    await db().$transaction(async (tx) => {
      const { count } = await tx.commentEvent.updateMany({
        where: whereStatus(comment.id, target, "UNKNOWN"),
        data: patch(target, "PENDING"),
      });
      if (count === 0) return;
      const payload: ReplyJob = { commentEventId: comment.id, text, isRetry: true };
      await enqueue(
        { type: JOB_TYPE[target], payload, dedupeKey: `${JOB_TYPE[target]}:${comment.igCommentId}:retry`, priority: 60 },
        tx,
      );
    });
    return;
  }
  // A missed reply is better than a repeated one, so leave this to the owner.
  await db().commentEvent.updateMany({
    where: whereStatus(comment.id, target, "UNKNOWN"),
    data: patch(target, "UNKNOWN", NOT_CONFIRMED),
  });
  if (comment.contactId) {
    await db().conversation.updateMany({ where: { contactId: comment.contactId }, data: { needsAttention: true } });
  }
}

type Sent = { recipientId: string | null; igId: string | null; text: string; sentAt: Date };

async function markSent(target: ReplyTarget, id: string, { recipientId, igId, text, sentAt }: Sent): Promise<void> {
  if (target === "public") {
    await db().commentEvent.update({ where: { id }, data: { ...patch("public", "SENT"), publicReplyIgId: igId } });
    return;
  }
  await db().$transaction(async (tx) => {
    const comment = await tx.commentEvent.findUniqueOrThrow({
      where: { id },
      include: { contact: { select: { igsid: true } }, media: { select: { igMediaId: true } } },
    });
    // Some comments arrive without the sender's ID. Then the answer to our DM tells us who it is.
    const igsid = comment.contact?.igsid ?? recipientId;
    if (!igsid) {
      await tx.commentEvent.update({ where: { id }, data: patch("dm", "SENT") });
      return;
    }
    const { contactId, conversationId } = await ensureContact(tx, {
      accountId: comment.accountId,
      igsid,
      username: comment.username,
      at: comment.commentedAt,
      lead: {
        source: "COMMENT",
        sourceMediaId: comment.media?.igMediaId ?? null,
        triggerKeyword: comment.matchedKeyword,
      },
    });
    const key = `comment:${comment.igCommentId}`;
    const message = await tx.message.upsert({
      where: { dedupeKey: key },
      create: {
        conversationId,
        igMessageId: igId && messageKey(igId),
        dedupeKey: key,
        sender: "BOT",
        purpose: "COMMENT_DM",
        text,
        status: "SENT",
        sentAt,
      },
      update: { status: "SENT" },
      select: { id: true },
    });
    await tx.conversation.updateMany({
      where: { id: conversationId, OR: [{ lastMessageAt: null }, { lastMessageAt: { lt: sentAt } }] },
      data: { lastMessageAt: sentAt, lastMessagePreview: text.slice(0, 120) },
    });
    await tx.commentEvent.update({
      where: { id },
      data: { ...patch("dm", "SENT"), contactId, dmMessageId: message.id },
    });
  });
}

/** Stops all sending and polling for a while. Returns when it may continue. */
export async function pauseForRateLimit(accountId: string, error: InstagramError): Promise<Date> {
  const rateLimitedUntil = secondsFromNow(error.retryAfterSeconds ?? RATE_LIMIT_WAIT_SECONDS);
  await db().instagramAccount.update({ where: { id: accountId }, data: { rateLimitedUntil } });
  console.warn("instagram: rate limit reached, waiting until", rateLimitedUntil.toISOString());
  return rateLimitedUntil;
}

export type ChatReconcileJob = { messageId: string; attemptAt: string; isRetry?: boolean };

/** The only way to send a chat message. Sends it at most once and returns its new status. */
export async function sendMessage(messageId: string, isRetry = false): Promise<DeliveryStatus> {
  const message = await db().message.findUniqueOrThrow({
    where: { id: messageId },
    include: { conversation: { include: { contact: { include: { account: true } } } } },
  });
  const { contact } = message.conversation;
  const { account } = contact;
  if (message.status === "PENDING" && account.rateLimitedUntil && account.rateLimitedUntil > new Date()) {
    throw new RescheduleJob(account.rateLimitedUntil);
  }

  // Before the claim: if the token cannot be read, nothing is left half sent.
  const client = clientFor(account);
  const attemptAt = new Date();
  const claim = await claimMessage(messageId, attemptAt);
  if (claim === "busy") throw new RescheduleJob(secondsFromNow(180));
  if (claim === "lost") return markMessageUnknown(messageId, message.sentAt, isRetry);
  if (claim !== "send") return claim;

  let igId: string | null;
  try {
    igId = await client.sendMessage(account.igUserId, contact.igsid, message.text ?? "");
  } catch (error) {
    if (!(error instanceof InstagramError)) throw error;
    if (error.kind === "unknown") return markMessageUnknown(messageId, attemptAt, isRetry);
    if (error.kind === "rate_limited") {
      const until = await pauseForRateLimit(account.id, error);
      await db().message.updateMany({
        where: { id: messageId, status: "SENDING" },
        data: { status: "PENDING", error: "Instagram's limit was reached. Waiting to try again." },
      });
      throw new RescheduleJob(until);
    }
    await stopIfRefused(account.id, error);
    await db().$transaction([
      db().message.updateMany({
        where: { id: messageId, status: "SENDING" },
        data: { status: "FAILED", error: error.message.slice(0, 500) },
      }),
      db().conversation.update({ where: { id: message.conversationId }, data: { needsAttention: true } }),
    ]);
    return "FAILED";
  }
  await markMessageSent(messageId, igId);
  return "SENT";
}

/** The last checks, under a lock on the chat, so a pause that came first always wins. */
async function claimMessage(
  id: string,
  attemptAt: Date,
): Promise<"send" | "busy" | "lost" | Exclude<DeliveryStatus, "PENDING" | "SENDING">> {
  return db().$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT c."id" FROM "Conversation" c JOIN "Message" m ON m."conversationId" = c."id"
      WHERE m."id" = ${id} FOR UPDATE OF c`;
    const message = await tx.message.findUniqueOrThrow({
      where: { id },
      include: { conversation: { include: { contact: { include: { account: true } } } } },
    });
    // While a message is SENDING, sentAt is the time of the attempt.
    if (message.status === "SENDING") {
      return Date.now() - message.sentAt.getTime() > LOST_AFTER_MS ? "lost" : "busy";
    }
    if (message.status !== "PENDING") return message.status;

    const { conversation } = message;
    const reason = chatSkipReason(message, conversation, conversation.contact.account);
    await tx.message.update({
      where: { id },
      data: reason ? { status: "SKIPPED", error: reason } : { status: "SENDING", error: null, sentAt: attemptAt },
    });
    return reason ? "SKIPPED" : "send";
  });
}

/** A handover pauses the chat first, so its one message must still get through. */
function explainsPause({ purpose }: Message, { pauseReason }: Conversation): boolean {
  const byOwner = pauseReason === "MANUAL" || pauseReason === "HUMAN_REPLY";
  return !byOwner && (purpose === "HANDOVER" || purpose === "FALLBACK");
}

function chatSkipReason(message: Message, conversation: Conversation, account: InstagramAccount): string | null {
  if (account.status !== "CONNECTED") return "Instagram was not connected.";
  if (message.sender === "BOT") {
    if (!account.botEnabled) return "The bot was paused.";
    if (!account.aiRepliesSince) return "AI replies were off.";
    if (conversation.botPaused && !explainsPause(message, conversation)) return "The bot is paused in this chat.";
  }
  if (!conversation.lastInboundAt || Date.now() - conversation.lastInboundAt.getTime() >= CHAT.windowMs) {
    return "The 24-hour window for replies is closed.";
  }
  if (!message.text?.trim()) return "The message is empty.";
  if (byteLength(message.text) > MAX_DM_BYTES) return `The message is longer than ${MAX_DM_BYTES} bytes.`;
  return null;
}

export async function markMessageSent(id: string, igId: string | null): Promise<void> {
  await db().$transaction(async (tx) => {
    const message = await tx.message.update({
      where: { id },
      data: { status: "SENT", error: null, igMessageId: igId && messageKey(igId) },
    });
    await tx.conversation.updateMany({
      where: {
        id: message.conversationId,
        OR: [{ lastMessageAt: null }, { lastMessageAt: { lt: message.sentAt } }],
      },
      data: { lastMessageAt: message.sentAt, lastMessagePreview: message.text?.slice(0, 120) },
    });
  });
}

async function markMessageUnknown(id: string, attemptAt: Date, isRetry: boolean): Promise<"UNKNOWN"> {
  await db().$transaction(async (tx) => {
    const { count } = await tx.message.updateMany({
      where: { id, status: "SENDING" },
      data: { status: "UNKNOWN", error: "No clear answer from Instagram. Checking whether it was sent." },
    });
    if (count === 0) return;
    const payload: ChatReconcileJob = { messageId: id, attemptAt: attemptAt.toISOString(), isRetry };
    await enqueue(
      {
        type: "message.reconcile",
        payload,
        dedupeKey: `reconcile:message:${id}:${isRetry ? 2 : 1}`,
        runAt: secondsFromNow(RECONCILE_AFTER_SECONDS),
        priority: 60,
      },
      tx,
    );
  });
  return "UNKNOWN";
}

/** Like reconcileReply, for a chat message. */
export async function reconcileMessage(job: ChatReconcileJob): Promise<void> {
  const message = await db().message.findUnique({
    where: { id: job.messageId },
    include: { conversation: { include: { contact: { include: { account: true } } } } },
  });
  if (!message || message.status !== "UNKNOWN") return;
  const { contact } = message.conversation;
  const { account } = contact;
  const since = Date.parse(job.attemptAt) - 60_000;

  let list: InstagramMessage[] | null = null;
  try {
    list = await clientFor(account).listRecentMessages(account.igUserId, contact.igsid);
  } catch (error) {
    if (!(error instanceof InstagramError)) throw error;
    if (error.kind === "rate_limited") throw new RescheduleJob(await pauseForRateLimit(account.id, error));
    if (error.kind === "unknown") throw error; // The job tries again later.
    await stopIfRefused(account.id, error);
  }
  const match = list?.find(
    (item) => item.fromId === account.igUserId && item.text === message.text && item.at.getTime() >= since,
  );
  if (match) {
    await markMessageSent(message.id, match.id);
    return;
  }

  // Send again only if it is clearly missing and still the latest thing we would say.
  const newerReply = await db().message.count({
    where: { conversationId: message.conversationId, sender: { not: "CUSTOMER" }, createdAt: { gt: message.createdAt } },
  });
  if (list && !job.isRetry && newerReply === 0) {
    const { count } = await db().message.updateMany({
      where: { id: message.id, status: "UNKNOWN" },
      data: { status: "PENDING" },
    });
    if (count === 1) {
      await enqueue({
        type: "message.send",
        payload: { messageId: message.id, isRetry: true },
        dedupeKey: `message.send:${message.id}:retry`,
        priority: 40,
      });
    }
    return;
  }
  await db().$transaction([
    db().message.updateMany({ where: { id: message.id, status: "UNKNOWN" }, data: { error: NOT_CONFIRMED } }),
    db().conversation.update({ where: { id: message.conversationId }, data: { needsAttention: true } }),
  ]);
}
