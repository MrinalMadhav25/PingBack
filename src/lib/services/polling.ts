import "server-only";
import { COMMENT_POLL } from "@/config/limits";
import type { InstagramAccount, InstagramMedia, Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { InstagramError } from "@/lib/instagram/errors";
import { threadKey } from "@/lib/instagram/message-key";
import { normalizePolledChat, normalizePolledComment, type NormalizedEvent } from "@/lib/instagram/normalize";
import type { InstagramChat, InstagramClient } from "@/lib/instagram/types";
import { enqueue } from "@/lib/jobs/enqueue";
import { clientFor, stopIfRefused } from "@/lib/services/accounts";
import { ingestEvents } from "@/lib/services/ingest";
import { syncMedia } from "@/lib/services/media";
import { pauseForRateLimit } from "@/lib/services/send";
import { secondsFromNow } from "@/lib/time";

const MINUTE_MS = 60_000;

/** Queues the comment and chat checks that are due. */
export async function queueDuePolls(): Promise<void> {
  const now = new Date();
  const accounts = await db().instagramAccount.findMany({
    where: {
      status: "CONNECTED",
      AND: [
        { OR: [{ rateLimitedUntil: null }, { rateLimitedUntil: { lte: now } }] },
        {
          OR: [
            { commentPollEnabled: true, nextCommentPollAt: { lte: now }, rules: { some: { enabled: true } } },
            { dmPollEnabled: true, nextDmPollAt: { lte: now } },
          ],
        },
      ],
    },
    include: { rules: { where: { enabled: true }, select: { id: true }, take: 1 } },
  });
  for (const account of accounts) {
    if (account.commentPollEnabled && account.nextCommentPollAt <= now && account.rules.length > 0) {
      await queuePoll("poll.comments", account.id, account.nextCommentPollAt, (tx) =>
        tx.instagramAccount.updateMany({
          where: { id: account.id, nextCommentPollAt: account.nextCommentPollAt },
          data: { nextCommentPollAt: secondsFromNow(account.commentPollSeconds, now) },
        }),
      );
    }
    if (account.dmPollEnabled && account.nextDmPollAt <= now) {
      await queuePoll("poll.dms", account.id, account.nextDmPollAt, (tx) =>
        tx.instagramAccount.updateMany({
          where: { id: account.id, nextDmPollAt: account.nextDmPollAt },
          data: { nextDmPollAt: secondsFromNow(account.dmPollSeconds, now) },
        }),
      );
    }
  }
}

/** Only one tick can move the time forward, so a check is queued once. */
async function queuePoll(
  type: string,
  accountId: string,
  dueAt: Date,
  moveForward: (tx: Prisma.TransactionClient) => Promise<{ count: number }>,
): Promise<void> {
  await db().$transaction(async (tx) => {
    const { count } = await moveForward(tx);
    if (count === 0) return;
    await enqueue(
      {
        type,
        payload: { accountId },
        dedupeKey: `${type}:${accountId}:${dueAt.getTime()}`,
        // The next check does the same work, so a failed one is not repeated.
        maxAttempts: 1,
      },
      tx,
    );
  });
}

/** Finds comments that no webhook delivered. */
export async function pollComments(accountId: string): Promise<void> {
  const account = await db().instagramAccount.findUnique({ where: { id: accountId } });
  if (!account || account.status !== "CONNECTED") return;
  if (account.rateLimitedUntil && account.rateLimitedUntil > new Date()) return;
  const rules = await db().automationRule.findMany({
    where: { accountId, enabled: true, activatedAt: { not: null } },
    select: { allMedia: true, activatedAt: true, targets: { select: { mediaId: true } } },
  });
  if (rules.length === 0) return;

  const client = clientFor(account);
  try {
    const media = await syncMedia(account, client);
    const covered = media.filter((post) =>
      rules.some((rule) => rule.allMedia || rule.targets.some((target) => target.mediaId === post.id)),
    );
    const oldestActivation = new Date(Math.min(...rules.map((rule) => rule.activatedAt!.getTime())));
    for (const post of pickPosts(covered, new Date())) {
      await pollPost(client, account, post, oldestActivation);
    }
    if (client.usage.percent >= COMMENT_POLL.highUsagePercent) {
      console.warn("poll: Instagram usage is high, slowing down", client.usage.percent);
      await db().instagramAccount.update({
        where: { id: accountId },
        data: { nextCommentPollAt: secondsFromNow(account.commentPollSeconds * 2) },
      });
    }
  } catch (error) {
    await handlePollError(accountId, error);
  }
}

type PolledPost = Pick<InstagramMedia, "postedAt" | "commentsCount" | "lastPolledCount" | "lastFullSweepAt">;

/** Posts whose comment count changed, or that were not checked for a while. */
export function pickPosts<Post extends PolledPost>(posts: Post[], now: Date): Post[] {
  const oldest = now.getTime() - COMMENT_POLL.maxPostAgeDays * 24 * 60 * MINUTE_MS;
  const sweepBefore = now.getTime() - COMMENT_POLL.fullSweepMinutes * MINUTE_MS;
  return posts
    .filter((post) => post.postedAt.getTime() >= oldest)
    .sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime())
    .slice(0, COMMENT_POLL.maxPosts)
    .filter(
      (post) =>
        post.commentsCount !== post.lastPolledCount ||
        !post.lastFullSweepAt ||
        post.lastFullSweepAt.getTime() < sweepBefore,
    );
}

async function pollPost(
  client: InstagramClient,
  account: InstagramAccount,
  post: InstagramMedia,
  oldestActivation: Date,
): Promise<void> {
  const events: NormalizedEvent[] = [];
  try {
    let after: string | undefined;
    for (let page = 0; page < COMMENT_POLL.maxPagesPerPost; page++) {
      const { comments, next } = await client.listComments(post.igMediaId, after);
      // Older comments can never match, so they are not saved.
      const recent = comments.filter((comment) => comment.at >= oldestActivation);
      events.push(...recent.map((comment) => normalizePolledComment(comment, account.igUserId, post.igMediaId)));
      if (!next || recent.length < comments.length) break;
      after = next;
    }
  } catch (error) {
    // One post that cannot be read, such as a deleted one, must not stop the others.
    if (!(error instanceof InstagramError) || error.kind !== "rejected") throw error;
    console.warn("poll: comments not available for a post", error.code);
    return;
  }
  await ingestEvents(events, "POLLING");
  await db().instagramMedia.update({
    where: { id: post.id },
    data: { lastPolledCount: post.commentsCount, lastFullSweepAt: new Date() },
  });
}

/** Finds customer messages that no webhook delivered. One call reads the latest chats. */
export async function pollChats(accountId: string): Promise<void> {
  const account = await db().instagramAccount.findUnique({ where: { id: accountId } });
  if (!account || account.status !== "CONNECTED") return;
  if (account.rateLimitedUntil && account.rateLimitedUntil > new Date()) return;
  try {
    const chats = await clientFor(account).listChats(account.igUserId);
    // A little overlap, because a chat can change while it is being read.
    const changedAfter = (account.dmPollCursorAt?.getTime() ?? 0) - 2 * MINUTE_MS;
    const changed = chats.filter((chat) => chat.updatedAt.getTime() > changedAfter);
    // Events are kept for 14 days. Older messages could come back after a cleanup or a deletion.
    const oldest = Math.max(account.connectedAt.getTime(), Date.now() - 7 * 24 * 60 * MINUTE_MS);
    const events = changed
      .flatMap((chat) => normalizePolledChat(chat, account.igUserId))
      .filter((event) => Date.parse(event.at) >= oldest);
    await ingestEvents(events, "POLLING");
    await fillChatNumbers(accountId, chats);
    if (changed.length > 0) {
      const dmPollCursorAt = new Date(Math.max(...changed.map((chat) => chat.updatedAt.getTime())));
      await db().instagramAccount.update({ where: { id: accountId }, data: { dmPollCursorAt } });
    }
  } catch (error) {
    await handlePollError(accountId, error);
  }
}

/** Older chats have no chat number yet, and "Open in Instagram" needs it (D53). */
async function fillChatNumbers(accountId: string, chats: InstagramChat[]): Promise<void> {
  const missing = await db().conversation.findMany({
    where: {
      igConversationId: null,
      contact: { accountId, igsid: { in: chats.flatMap((chat) => chat.participantIds) } },
    },
    select: { id: true, contact: { select: { igsid: true } } },
  });
  for (const { id, contact } of missing) {
    const chat = chats.find((item) => item.participantIds.includes(contact.igsid));
    const number = chat?.messages.map((message) => threadKey(message.id)).find(Boolean);
    if (number) await db().conversation.update({ where: { id }, data: { igConversationId: number } });
  }
}

async function handlePollError(accountId: string, error: unknown): Promise<void> {
  if (!(error instanceof InstagramError)) throw error;
  if (error.kind === "rate_limited") await pauseForRateLimit(accountId, error);
  else if (error.kind === "invalid_token" || error.kind === "blocked") await stopIfRefused(accountId, error);
  else if (error.kind === "unknown") console.warn("poll: no clear answer from Instagram");
  else throw error;
}
