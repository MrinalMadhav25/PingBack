import "server-only";
import { randomUUID } from "node:crypto";
import type { InstagramAccount } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api-error";
import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs/enqueue";
import type { ReplyJob, ReplyTarget } from "@/lib/services/send";

/** Runs a failed job again. Safe, because every send checks its own saved status first. */
export async function retryJob(id: string): Promise<void> {
  const { count } = await db().job.updateMany({
    where: { id, status: "FAILED" },
    data: { status: "QUEUED", attempts: 0, runAt: new Date(), finishedAt: null, lastError: null },
  });
  if (count === 0) throw new ApiError("CONFLICT", "Only a failed job can be tried again.");
}

/** Sends one failed reply to a comment again. The other reply is not touched. */
export async function retryCommentReply(
  account: Pick<InstagramAccount, "id" | "status" | "botEnabled">,
  id: string,
  target: ReplyTarget,
): Promise<void> {
  if (account.status !== "CONNECTED") throw new ApiError("CONFLICT", "Instagram is not connected. See Settings.");
  if (!account.botEnabled) throw new ApiError("CONFLICT", "The bot is completely paused. End the pause first.");
  const comment = await db().commentEvent.findFirst({
    where: { id, accountId: account.id },
    include: { rule: { select: { dmText: true } } },
  });
  if (!comment) throw new ApiError("NOT_FOUND", "This comment no longer exists.");

  const type = target === "public" ? "comment.public_reply" : "comment.private_reply";
  // The text of the first try, even if the rule has changed since then.
  const first = await db().job.findUnique({ where: { dedupeKey: `${type}:${comment.igCommentId}` } });
  const text =
    (first?.payload as ReplyJob | undefined)?.text ?? (target === "public" ? comment.publicReplyText : comment.rule?.dmText);
  if (!text) throw new ApiError("CONFLICT", "The text of this reply is no longer saved.");

  await db().$transaction(async (tx) => {
    const { count } = await tx.commentEvent.updateMany({
      where: { id, ...(target === "public" ? { publicReplyStatus: "FAILED" } : { dmStatus: "FAILED" }) },
      data:
        target === "public"
          ? { publicReplyStatus: "PENDING", publicReplyError: null }
          : { dmStatus: "PENDING", dmError: null },
    });
    if (count === 0) throw new ApiError("CONFLICT", "Only a failed reply can be sent again.");
    const payload: ReplyJob = { commentEventId: id, text };
    await enqueue({ type, payload, dedupeKey: `${type}:${comment.igCommentId}:${randomUUID()}`, priority: 30 }, tx);
  });
}
