import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { eventSchema } from "@/lib/instagram/normalize";
import { RescheduleJob, type JobHandlers } from "@/lib/jobs/types";
import { sendAlert } from "@/lib/services/alerts";
import { handleComment } from "@/lib/services/comments";
import { handleMessage, handleReaction, loadProfile } from "@/lib/services/conversations";
import { checkTokenDaily, cleanUp } from "@/lib/services/daily";
import { handleEcho } from "@/lib/services/echoes";
import { replyToConversation } from "@/lib/services/reply";
import { pollChats, pollComments } from "@/lib/services/polling";
import { advancePost, sendFirstComment } from "@/lib/services/publishing";
import { reconcileMessage, reconcileReply, sendCommentReply, sendMessage } from "@/lib/services/send";

const replyJob = z.object({ commentEventId: z.string(), text: z.string(), isRetry: z.boolean().optional() });
const reconcileJob = replyJob.extend({ target: z.enum(["public", "dm"]), attemptAt: z.string() });
const chatReconcileJob = z.object({ messageId: z.string(), attemptAt: z.string(), isRetry: z.boolean().optional() });
const sendJob = z.object({ messageId: z.string(), isRetry: z.boolean().optional() });
const accountJob = z.object({ accountId: z.string() });
const postJob = z.object({ postId: z.string() });
const replyToChatJob = z.object({ conversationId: z.string(), messageId: z.string() });

/** Job type to handler. Later phases add theirs here. Types without a handler stay queued. */
export const handlers: JobHandlers = {
  "event.process": async (job) => {
    const { eventId } = z.object({ eventId: z.string() }).parse(job.payload);
    const event = await db().inboundEvent.findUnique({ where: { id: eventId } });
    if (!event || event.processedAt) return;
    try {
      const data = eventSchema.parse(event.payload);
      if (data.kind === "COMMENT") await handleComment(data, event.source);
      else if (data.kind === "MESSAGE") await handleMessage(data);
      else if (data.kind === "ECHO") await handleEcho(data);
      else await handleReaction(data);
    } catch (error) {
      if (error instanceof RescheduleJob) throw error;
      const message = error instanceof Error ? error.message.slice(0, 500) : "Unknown error";
      await db().inboundEvent.update({ where: { id: eventId }, data: { error: message } });
      throw error;
    }
    // updateMany, because handling a deleted message also removes its event.
    await db().inboundEvent.updateMany({ where: { id: eventId }, data: { processedAt: new Date(), error: null } });
  },
  "comment.public_reply": (job) => sendCommentReply("public", replyJob.parse(job.payload)),
  "comment.private_reply": (job) => sendCommentReply("dm", replyJob.parse(job.payload)),
  "conversation.reply": (job) => replyToConversation(job, replyToChatJob.parse(job.payload)),
  "message.send": async (job) => {
    const { messageId, isRetry } = sendJob.parse(job.payload);
    await sendMessage(messageId, isRetry);
  },
  "message.reconcile": (job) => {
    const chat = chatReconcileJob.safeParse(job.payload);
    return chat.success ? reconcileMessage(chat.data) : reconcileReply(reconcileJob.parse(job.payload));
  },
  "contact.profile": (job) => loadProfile(z.object({ contactId: z.string() }).parse(job.payload).contactId),
  "post.advance": (job) => advancePost(postJob.parse(job.payload).postId),
  "post.first_comment": (job) => sendFirstComment(postJob.parse(job.payload).postId),
  "alert.send": sendAlert,
  "token.check": (job) => checkTokenDaily(accountJob.parse(job.payload).accountId),
  "cleanup.daily": cleanUp,
  "poll.comments": (job) => pollComments(accountJob.parse(job.payload).accountId),
  "poll.dms": (job) => pollChats(accountJob.parse(job.payload).accountId),
};
