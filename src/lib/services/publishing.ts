import "server-only";
import type { DeliveryStatus, Prisma, PublishStep } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { InstagramError } from "@/lib/instagram/errors";
import { publishProblem } from "@/lib/instagram/publish-errors";
import type { InstagramClient, NewContainer } from "@/lib/instagram/types";
import { enqueue } from "@/lib/jobs/enqueue";
import { RescheduleJob } from "@/lib/jobs/types";
import { clientFor, stopIfRefused } from "@/lib/services/accounts";
import { queueAlert } from "@/lib/services/alerts";
import { saveMedia } from "@/lib/services/media";
import { startJob } from "@/lib/services/posts";
import { pauseForRateLimit } from "@/lib/services/send";
import { secondsFromNow } from "@/lib/time";

/** One run does as many steps as fit in this time. The next run continues. */
const RUN_MS = 12_000;
const QUICK_WAIT_MS = 2_500;
const CHECK_SECONDS = 45;
/** Meta suggests 5 minutes. Large videos can need longer. */
const MAX_CHECKS = 15;
/** An unclear publish call may still finish within this time. */
const PUBLISH_SETTLE_MS = 90_000;
const STUCK_AFTER_MS = 30 * 60_000;
const QUOTA_WAIT_SECONDS = 3600;

const include = {
  account: true,
  items: { orderBy: { position: "asc" as const }, include: { asset: true } },
} satisfies Prisma.ScheduledPostInclude;
type Post = Prisma.ScheduledPostGetPayload<{ include: typeof include }>;

/** Each tick starts the posts that are due, and wakes any that a crash left behind. */
export async function queueDuePosts(): Promise<void> {
  const now = new Date();
  const due = await db().scheduledPost.findMany({
    where: { status: "SCHEDULED", scheduledAt: { lte: now } },
    orderBy: { scheduledAt: "asc" },
    take: 20,
    select: { id: true, scheduledAt: true },
  });
  await enqueue(due.map(startJob));

  const stuck = await db().scheduledPost.findMany({
    where: { status: "PROCESSING", updatedAt: { lt: new Date(now.getTime() - STUCK_AFTER_MS) } },
    take: 20,
    select: { id: true, updatedAt: true },
  });
  for (const { id, updatedAt } of stuck) {
    const open = await db().job.count({
      where: { type: "post.advance", status: { in: ["QUEUED", "RUNNING"] }, dedupeKey: { startsWith: `post:${id}:` } },
    });
    if (open > 0) continue;
    const dedupeKey = `post:${id}:resume:${updatedAt.getTime()}`;
    await enqueue({ type: "post.advance", payload: { postId: id }, dedupeKey, priority: 40 });
  }
}

/** Changes a post only while it is being published, so a finished one stays as it is. */
async function save(id: string, data: Prisma.ScheduledPostUpdateManyMutationInput): Promise<boolean> {
  return (await db().scheduledPost.updateMany({ where: { id, status: "PROCESSING" }, data })).count === 1;
}

/** Moves a post forward. Every result is saved at once, so any later run can continue from it. */
export async function advancePost(postId: string): Promise<void> {
  await db().scheduledPost.updateMany({
    where: { id: postId, status: "SCHEDULED", scheduledAt: { lte: new Date() } },
    data: { status: "PROCESSING", step: "NONE", error: null, checkCount: 0, containerId: null, publishAttemptAt: null },
  });
  const deadline = Date.now() + RUN_MS;
  for (;;) {
    const post = await db().scheduledPost.findUnique({ where: { id: postId }, include });
    if (!post || post.status !== "PROCESSING") return;
    if (post.account.status !== "CONNECTED") return fail(post, "Instagram is not connected. Check Settings, then try again.");
    if (Date.now() > deadline) throw new RescheduleJob(secondsFromNow(1));
    try {
      await steps[post.step](post, clientFor(post.account), deadline);
    } catch (error) {
      if (!(error instanceof InstagramError)) throw error;
      await handleError(post, error);
    }
  }
}

type Step = (post: Post, client: InstagramClient, deadline: number) => Promise<void>;

const steps: Record<PublishStep, Step> = {
  NONE: async (post, client) => {
    const { used, total } = await client.getPublishingQuota(post.account.igUserId);
    if (total > 0 && used >= total) {
      await save(post.id, {
        status: "SCHEDULED",
        scheduledAt: secondsFromNow(QUOTA_WAIT_SECONDS),
        error: `Instagram's daily limit of ${total} posts is reached. Trying again in an hour.`,
      });
      return;
    }
    await save(post.id, { step: post.type === "CAROUSEL" ? "CREATE_CHILDREN" : "CREATE_PARENT" });
  },

  CREATE_CHILDREN: async (post, client, deadline) => {
    for (const item of post.items) {
      if (item.childContainerId) continue;
      if (Date.now() > deadline) throw new RescheduleJob(secondsFromNow(1));
      const { publicUrl: url, kind } = item.asset;
      const childContainerId = await client.createContainer(post.account.igUserId, { type: "CAROUSEL_ITEM", url, kind });
      await db().postItem.update({ where: { id: item.id }, data: { childContainerId } });
    }
    await save(post.id, { step: "WAIT_CHILDREN", checkCount: 0 });
  },

  WAIT_CHILDREN: async (post, client, deadline) => {
    const ids = post.items.map((item) => item.childContainerId!);
    if (await areReady(post, client, ids, deadline)) await save(post.id, { step: "CREATE_PARENT", checkCount: 0 });
  },

  CREATE_PARENT: async (post, client) => {
    const containerId = await client.createContainer(post.account.igUserId, parentOf(post));
    await save(post.id, { containerId, containerAt: new Date(), step: "WAIT_PARENT", checkCount: 0 });
  },

  WAIT_PARENT: async (post, client, deadline) => {
    if (await areReady(post, client, [post.containerId!], deadline)) await save(post.id, { step: "PUBLISH" });
  },

  PUBLISH: async (post, client) => {
    // Saved before the call. Of two workers, only one gets past this line.
    const { count } = await db().scheduledPost.updateMany({
      where: { id: post.id, status: "PROCESSING", step: "PUBLISH" },
      data: { step: "CONFIRM", publishAttemptAt: new Date() },
    });
    if (count === 0) throw new RescheduleJob(secondsFromNow(CHECK_SECONDS));
    try {
      await markPublished(post, await client.publishContainer(post.account.igUserId, post.containerId!), client);
    } catch (error) {
      if (!(error instanceof InstagramError)) throw error;
      // Clearly not published yet, so the step can be repeated.
      if (error.subcode === 2207027) {
        await save(post.id, { step: "WAIT_PARENT", publishAttemptAt: null });
        await waitLonger(post);
        return;
      }
      if (error.kind === "rate_limited") await save(post.id, { step: "PUBLISH", publishAttemptAt: null });
      if (error.kind === "unknown") throw new RescheduleJob(secondsFromNow(20));
      throw error;
    }
  },

  /** Reached only when the answer to the publish call was lost. */
  CONFIRM: async (post, client) => {
    const { status, detail } = await client.getContainer(post.containerId!);
    if (status === "PUBLISHED") return markPublished(post, await findPublished(post, client), client);
    if (status === "EXPIRED") return startOver(post);
    if (status === "ERROR") {
      await save(post.id, { publishAttemptAt: null });
      return fail(post, publishProblem(detail));
    }
    const isSettled = Date.now() - (post.publishAttemptAt?.getTime() ?? 0) > PUBLISH_SETTLE_MS;
    if (status === "FINISHED" && isSettled) {
      await save(post.id, { step: "PUBLISH", publishAttemptAt: null });
      return;
    }
    await waitLonger(post);
  },

  DONE: async () => {
    throw new Error("A finished post is still marked as processing.");
  },
};

function parentOf(post: Post): NewContainer {
  const caption = post.caption ?? "";
  if (post.type === "CAROUSEL") return { type: "CAROUSEL", children: post.items.map((item) => item.childContainerId!), caption };
  const { publicUrl: url, kind } = post.items[0].asset;
  return post.type === "STORY" ? { type: "STORY", url, kind } : { type: post.type, url, caption };
}

async function areReady(post: Post, client: InstagramClient, ids: string[], deadline: number): Promise<boolean> {
  const waitsForVideo = post.items.some((item) => item.asset.kind === "VIDEO");
  for (;;) {
    let isWaiting = false;
    for (const id of ids) {
      const { status, detail } = await client.getContainer(id);
      if (status === "ERROR") {
        await fail(post, publishProblem(detail));
        return false;
      }
      if (status === "EXPIRED") {
        await startOver(post);
        return false;
      }
      if (status === "IN_PROGRESS") {
        isWaiting = true;
        break;
      }
    }
    if (!isWaiting) return true;
    // Photos are ready within seconds. Videos take minutes, so free the worker.
    if (waitsForVideo || Date.now() + QUICK_WAIT_MS > deadline) return waitLonger(post);
    await new Promise((resolve) => setTimeout(resolve, QUICK_WAIT_MS));
  }
}

async function waitLonger(post: Post): Promise<false> {
  if (post.checkCount + 1 >= MAX_CHECKS) {
    await fail(post, "Instagram took too long to prepare the post. Try again.");
    return false;
  }
  await save(post.id, { checkCount: { increment: 1 } });
  throw new RescheduleJob(secondsFromNow(CHECK_SECONDS));
}

/** Containers live for 24 hours, so this cannot repeat quickly. */
async function startOver(post: Post): Promise<void> {
  await db().postItem.updateMany({ where: { postId: post.id }, data: { childContainerId: null } });
  await save(post.id, { step: "NONE", containerId: null, containerAt: null, publishAttemptAt: null, checkCount: 0 });
}

async function handleError(post: Post, error: InstagramError): Promise<void> {
  if (error.kind === "rate_limited") throw new RescheduleJob(await pauseForRateLimit(post.account.id, error));
  // No clear answer while preparing. Doing the step again cannot publish twice.
  if (error.kind === "unknown") {
    await waitLonger(post);
    return;
  }
  await stopIfRefused(post.account.id, error);
  const refused = error.kind === "blocked" || error.kind === "invalid_token";
  await fail(post, refused ? "Instagram refused PingBack. Check Settings, then try again." : publishProblem(error.message, error.subcode));
}

async function fail(post: Post, message: string): Promise<void> {
  await db().$transaction(async (tx) => {
    const { count } = await tx.scheduledPost.updateMany({
      where: { id: post.id, status: "PROCESSING" },
      data: { status: "FAILED", error: message.slice(0, 500) },
    });
    if (count === 1) await queueAlert(tx, { event: "post", postId: post.id }, `${post.id}:${Date.now()}`);
  });
}

/** Stories are not in the list of posts, so for them the ID stays unknown. */
async function findPublished(post: Post, client: InstagramClient): Promise<string | null> {
  if (post.type === "STORY") return null;
  const since = (post.publishAttemptAt?.getTime() ?? 0) - 60_000;
  const recent = await client.listMedia(post.account.igUserId, 10);
  const matches = recent.filter(
    (item) => item.postedAt.getTime() >= since && (item.caption ?? "").trim() === (post.caption ?? "").trim(),
  );
  for (const { id } of matches) {
    if (!(await db().scheduledPost.findUnique({ where: { igMediaId: id }, select: { id: true } }))) return id;
  }
  return null;
}

async function markPublished(post: Post, igMediaId: string | null, client: InstagramClient): Promise<void> {
  const hasComment = Boolean(post.firstComment) && post.type !== "STORY";
  const firstComment: { firstCommentStatus: DeliveryStatus; firstCommentError?: string } | null = !hasComment
    ? null
    : igMediaId
      ? { firstCommentStatus: "PENDING" }
      : { firstCommentStatus: "FAILED", firstCommentError: "PingBack could not find the post. Add the comment in Instagram." };
  await db().$transaction(async (tx) => {
    const { count } = await tx.scheduledPost.updateMany({
      where: { id: post.id, status: "PROCESSING" },
      data: { status: "PUBLISHED", step: "DONE", publishedAt: new Date(), igMediaId, error: null, ...firstComment },
    });
    if (count === 1 && hasComment && igMediaId) {
      await enqueue(
        { type: "post.first_comment", payload: { postId: post.id }, dedupeKey: `post:${post.id}:first-comment`, priority: 60 },
        tx,
      );
    }
  });
  if (!igMediaId) return;
  // The post is live. The link and the rule picker can do without this.
  try {
    const media = await client.getMedia(igMediaId);
    await db().scheduledPost.update({ where: { id: post.id }, data: { permalink: media.permalink } });
    if (post.type !== "STORY") await saveMedia(post.account.id, [media]);
  } catch (error) {
    console.warn("publish: details of the new post not available", error instanceof InstagramError ? error.code : "");
  }
}

const MAX_COMMENT_ATTEMPTS = 3;

/** Tracked apart from the post, so a retry can never publish the post again. */
export async function sendFirstComment(postId: string): Promise<void> {
  const post = await db().scheduledPost.findUnique({ where: { id: postId }, include });
  if (!post?.igMediaId || !post.firstComment || post.status !== "PUBLISHED") return;
  const { account, igMediaId, firstComment: text } = post;
  const set = (from: DeliveryStatus[], data: Prisma.ScheduledPostUpdateManyMutationInput) =>
    db().scheduledPost.updateMany({ where: { id: postId, firstCommentStatus: { in: from } }, data });
  if (account.status !== "CONNECTED") {
    await set(["PENDING", "UNKNOWN", "SENDING"], { firstCommentStatus: "FAILED", firstCommentError: "Instagram is not connected." });
    return;
  }
  const client = clientFor(account);

  try {
    // SENDING at this point means that an earlier worker stopped in the middle.
    if (post.firstCommentStatus === "SENDING" || post.firstCommentStatus === "UNKNOWN") {
      const { comments } = await client.listComments(igMediaId);
      const ours = comments.find(
        (item) => (item.fromId === account.igUserId || item.username === account.username) && item.text.trim() === text.trim(),
      );
      if (ours) {
        await set(["SENDING", "UNKNOWN"], { firstCommentStatus: "SENT", firstCommentIgId: ours.id, firstCommentError: null });
        return;
      }
      if (post.firstCommentAttempts >= MAX_COMMENT_ATTEMPTS) {
        await set(["SENDING", "UNKNOWN"], { firstCommentStatus: "FAILED", firstCommentError: "Instagram gave no clear answer." });
        return;
      }
      await set(["SENDING", "UNKNOWN"], { firstCommentStatus: "PENDING" });
    }
    const { count } = await set(["PENDING"], { firstCommentStatus: "SENDING", firstCommentAttempts: { increment: 1 } });
    if (count === 0) return;
    const firstCommentIgId = await client.commentOnMedia(igMediaId, text);
    await set(["SENDING"], { firstCommentStatus: "SENT", firstCommentIgId, firstCommentError: null });
  } catch (error) {
    if (!(error instanceof InstagramError)) throw error;
    if (error.kind === "unknown") {
      await set(["SENDING"], { firstCommentStatus: "UNKNOWN", firstCommentError: "No clear answer. Checking whether it was posted." });
      throw new RescheduleJob(secondsFromNow(30));
    }
    if (error.kind === "rate_limited") {
      await set(["SENDING"], { firstCommentStatus: "PENDING", firstCommentAttempts: { decrement: 1 } });
      throw new RescheduleJob(await pauseForRateLimit(account.id, error));
    }
    await stopIfRefused(account.id, error);
    await set(["SENDING", "UNKNOWN"], { firstCommentStatus: "FAILED", firstCommentError: error.message.slice(0, 500) });
  }
}
