import "server-only";
import type { CommentOutcome, EventSource, InstagramAccount } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { InstagramError } from "@/lib/instagram/errors";
import type { CommentEventData } from "@/lib/instagram/normalize";
import { enqueue } from "@/lib/jobs/enqueue";
import { chooseRule } from "@/lib/matching";
import { clientFor } from "@/lib/services/accounts";
import { ensureContact } from "@/lib/services/contacts";
import { saveMedia } from "@/lib/services/media";

/** Decides once what to do with a comment, and queues the public reply and the DM separately. */
export async function handleComment(event: CommentEventData, source: EventSource): Promise<void> {
  const account = await db().instagramAccount.findUnique({ where: { igUserId: event.igAccountId } });
  if (!account) return;

  await db().commentEvent.createMany({
    data: {
      accountId: account.id,
      igCommentId: event.commentId,
      username: event.username,
      text: event.text,
      commentedAt: new Date(event.at),
      source,
    },
    skipDuplicates: true,
  });
  const comment = await db().commentEvent.findUniqueOrThrow({ where: { igCommentId: event.commentId } });
  if (comment.outcome !== "PENDING") return;

  const mediaId = await findMediaId(account, event.mediaId);
  const settle = (outcome: CommentOutcome) =>
    db().commentEvent.updateMany({ where: { id: comment.id, outcome: "PENDING" }, data: { outcome, mediaId } });

  if (event.fromId === account.igUserId || event.username?.toLowerCase() === account.username.toLowerCase()) {
    await settle("IGNORED_OWN");
    return;
  }
  if (event.parentId) {
    await settle("IGNORED_REPLY");
    return;
  }
  if (!account.botEnabled) {
    await settle("SKIPPED_BOT_OFF");
    return;
  }

  const rules = await db().automationRule.findMany({
    where: { accountId: account.id, enabled: true },
    orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
    include: { targets: { select: { mediaId: true } } },
  });
  const choice = chooseRule(
    rules.map((rule) => ({ ...rule, mediaIds: rule.targets.map((target) => target.mediaId) })),
    { text: comment.text, mediaId, commentedAt: comment.commentedAt },
  );
  if (choice.outcome !== "MATCHED") {
    await settle(choice.outcome);
    return;
  }

  const { rule, keyword } = choice;
  const publicReplyText = rule.publicReplies[Math.floor(Math.random() * rule.publicReplies.length)];
  await db().$transaction(async (tx) => {
    // Only one worker can move the comment out of PENDING, so replies are queued once.
    const { count } = await tx.commentEvent.updateMany({
      where: { id: comment.id, outcome: "PENDING" },
      data: {
        outcome: "MATCHED",
        mediaId,
        ruleId: rule.id,
        matchedKeyword: keyword,
        publicReplyText,
        publicReplyStatus: "PENDING",
        dmStatus: "PENDING",
      },
    });
    if (count === 0) return;
    if (event.fromId) {
      const { contactId } = await ensureContact(tx, {
        accountId: account.id,
        igsid: event.fromId,
        username: event.username,
        at: comment.commentedAt,
        lead: { source: "COMMENT", sourceMediaId: event.mediaId, triggerKeyword: keyword },
      });
      await tx.commentEvent.update({ where: { id: comment.id }, data: { contactId } });
    }
    // The texts travel with the jobs, so editing the rule does not change replies already waiting.
    await enqueue(
      [
        {
          type: "comment.public_reply",
          payload: { commentEventId: comment.id, text: publicReplyText },
          dedupeKey: `comment.public_reply:${event.commentId}`,
          priority: 60,
        },
        {
          type: "comment.private_reply",
          payload: { commentEventId: comment.id, text: rule.dmText },
          dedupeKey: `comment.private_reply:${event.commentId}`,
          priority: 60,
        },
      ],
      tx,
    );
  });
}

/** Looks up a post, and asks Instagram once when it is new to us. */
async function findMediaId(account: InstagramAccount, igMediaId: string | null): Promise<string | null> {
  if (!igMediaId) return null;
  const known = await db().instagramMedia.findUnique({ where: { igMediaId }, select: { id: true } });
  if (known) return known.id;
  try {
    const [saved] = await saveMedia(account.id, [await clientFor(account).getMedia(igMediaId)]);
    return saved.id;
  } catch (error) {
    if (!(error instanceof InstagramError)) throw error;
    // Rules for all posts still work without the post details.
    console.warn("comment: post details not available", error.kind);
    return null;
  }
}
