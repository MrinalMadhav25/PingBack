import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { commentEventSchema } from "@/lib/instagram/normalize";
import type { JobHandlers } from "@/lib/jobs/types";
import { handleComment } from "@/lib/services/comments";
import { pollComments } from "@/lib/services/polling";
import { reconcileReply, sendCommentReply } from "@/lib/services/send";

const replyJob = z.object({ commentEventId: z.string(), text: z.string(), isRetry: z.boolean().optional() });
const reconcileJob = replyJob.extend({ target: z.enum(["public", "dm"]), attemptAt: z.string() });

/** Job type to handler. Later phases add theirs here. Types without a handler stay queued. */
export const handlers: JobHandlers = {
  "event.process": async (job) => {
    const { eventId } = z.object({ eventId: z.string() }).parse(job.payload);
    const event = await db().inboundEvent.findUnique({ where: { id: eventId } });
    if (!event || event.processedAt) return;
    try {
      await handleComment(commentEventSchema.parse(event.payload), event.source);
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 500) : "Unknown error";
      await db().inboundEvent.update({ where: { id: eventId }, data: { error: message } });
      throw error;
    }
    await db().inboundEvent.update({ where: { id: eventId }, data: { processedAt: new Date(), error: null } });
  },
  "comment.public_reply": (job) => sendCommentReply("public", replyJob.parse(job.payload)),
  "comment.private_reply": (job) => sendCommentReply("dm", replyJob.parse(job.payload)),
  "message.reconcile": (job) => reconcileReply(reconcileJob.parse(job.payload)),
  "poll.comments": (job) => pollComments(z.object({ accountId: z.string() }).parse(job.payload).accountId),
};
