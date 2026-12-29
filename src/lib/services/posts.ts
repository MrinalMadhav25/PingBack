import "server-only";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { MediaAsset, Prisma, PostStatus, ScheduledPost } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api-error";
import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs/enqueue";
import { countProblem, isPast, mediaProblem, textProblems, type newPostInput, type PostInput } from "@/lib/post-rules";

const MAX_POSTS = 100;
const EDITABLE: PostStatus[] = ["DRAFT", "SCHEDULED"];
const DELETABLE: PostStatus[] = ["DRAFT", "SCHEDULED", "CANCELLED", "FAILED"];

const include = {
  items: { orderBy: { position: "asc" as const }, include: { asset: true } },
} satisfies Prisma.ScheduledPostInclude;
type PostRow = Prisma.ScheduledPostGetPayload<{ include: typeof include }>;

function toPost(post: PostRow) {
  return {
    id: post.id,
    type: post.type,
    status: post.status,
    step: post.step,
    caption: post.caption ?? "",
    scheduledAt: post.scheduledAt,
    publishedAt: post.publishedAt,
    permalink: post.permalink,
    error: post.error,
    firstComment: post.firstComment ?? "",
    firstCommentStatus: post.firstCommentStatus,
    firstCommentError: post.firstCommentError,
    media: post.items.map(({ asset }) => ({
      assetId: asset.id,
      // Files are deleted some days after publishing.
      url: asset.deletedAt ? null : asset.publicUrl,
      kind: asset.kind,
      sizeBytes: asset.sizeBytes,
      width: asset.width,
      height: asset.height,
      durationSec: asset.durationSec,
    })),
  };
}
export type PostItem = ReturnType<typeof toPost>;

export async function listPosts(accountId: string): Promise<PostItem[]> {
  const posts = await db().scheduledPost.findMany({
    where: { accountId },
    orderBy: [{ updatedAt: "desc" }],
    take: MAX_POSTS,
    include,
  });
  return posts.map(toPost);
}

const notFound = () => new ApiError("NOT_FOUND", "This post no longer exists.");

export async function getPost(accountId: string, id: string): Promise<PostItem> {
  const post = await db().scheduledPost.findFirst({ where: { id, accountId }, include });
  if (!post) throw notFound();
  return toPost(post);
}

type Content = Pick<PostInput, "type" | "caption" | "firstComment">;

/** A draft may be incomplete. Anything that will be published must follow Instagram's rules. */
function assertPublishable({ type, caption, firstComment }: Content, assets: MediaAsset[]): void {
  const fields: Record<string, string> = textProblems({ caption, firstComment });
  const media = countProblem(type, assets.length) ?? assets.map((asset) => mediaProblem(type, asset)).find(Boolean);
  if (media) fields.media = media;
  const first = Object.values(fields)[0];
  if (first) throw new ApiError("VALIDATION", first, { fields });
}

function planFor(input: Pick<PostInput, "action" | "scheduledAt">): Pick<ScheduledPost, "status" | "scheduledAt"> {
  if (input.action === "publish") return { status: "SCHEDULED", scheduledAt: new Date() };
  const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
  if (input.action === "draft") return { status: "DRAFT", scheduledAt };
  if (!scheduledAt || isPast(scheduledAt)) {
    const message = scheduledAt ? "This time is in the past." : "Choose a date and time.";
    throw new ApiError("VALIDATION", message, { fields: { scheduledAt: message } });
  }
  return { status: "SCHEDULED", scheduledAt };
}

async function prepare(input: PostInput) {
  const ids = [...new Set(input.assetIds)];
  const found = await db().mediaAsset.findMany({ where: { id: { in: ids }, uploadedAt: { not: null }, deletedAt: null } });
  const assets = ids.flatMap((id) => found.find((asset) => asset.id === id) ?? []);
  if (assets.length !== ids.length) {
    throw new ApiError("VALIDATION", "A file is no longer stored. Upload it again.", { fields: { media: "Upload this file again." } });
  }
  const isStory = input.type === "STORY"; // Instagram shows neither text with a story.
  const content = {
    type: input.type,
    caption: isStory ? "" : input.caption,
    firstComment: isStory ? "" : input.firstComment,
  };
  if (input.action !== "draft") assertPublishable(content, assets);
  return {
    data: { type: content.type, caption: content.caption || null, firstComment: content.firstComment || null, ...planFor(input), error: null },
    items: assets.map((asset, position) => ({ assetId: asset.id, position })),
  };
}

/** Saved now, so that "Publish now" does not wait for the next tick. */
async function queueIfDue(post: Pick<ScheduledPost, "id" | "status" | "scheduledAt">, tx: Prisma.TransactionClient) {
  if (post.status === "SCHEDULED" && post.scheduledAt && post.scheduledAt <= new Date()) await enqueue(startJob(post), tx);
}

/** A changed time gives a new key, so the post starts once for each planned time. */
export const startJob = (post: Pick<ScheduledPost, "id" | "scheduledAt">) => ({
  type: "post.advance",
  payload: { postId: post.id },
  dedupeKey: `post:${post.id}:start:${post.scheduledAt!.getTime()}`,
  priority: 40,
});

export async function createPost(accountId: string, { id, ...input }: z.infer<typeof newPostInput>): Promise<PostItem> {
  const { data, items } = await prepare(input);
  await db().$transaction(async (tx) => {
    const { count } = await tx.scheduledPost.createMany({ data: { id, accountId, ...data }, skipDuplicates: true });
    if (count === 0) return; // The same request came twice.
    await tx.postItem.createMany({ data: items.map((item) => ({ ...item, postId: id })) });
    await queueIfDue({ id, ...data }, tx);
  });
  return getPost(accountId, id);
}

export async function updatePost(accountId: string, id: string, input: PostInput): Promise<PostItem> {
  await getPost(accountId, id);
  const { data, items } = await prepare(input);
  await db().$transaction(async (tx) => {
    const { count } = await tx.scheduledPost.updateMany({ where: { id, status: { in: EDITABLE } }, data });
    if (count === 0) throw new ApiError("CONFLICT", "This post is already being published, so it cannot be changed.");
    await tx.postItem.deleteMany({ where: { postId: id } });
    await tx.postItem.createMany({ data: items.map((item) => ({ ...item, postId: id })) });
    await queueIfDue({ id, ...data }, tx);
  });
  return getPost(accountId, id);
}

export async function publishNow(accountId: string, id: string): Promise<PostItem> {
  const { type, caption, firstComment, media } = await getPost(accountId, id);
  return updatePost(accountId, id, {
    type,
    caption,
    firstComment,
    assetIds: media.map((item) => item.assetId),
    action: "publish",
  });
}

export async function cancelPost(accountId: string, id: string): Promise<PostItem> {
  const { count } = await db().scheduledPost.updateMany({
    where: { id, accountId, status: "SCHEDULED" },
    data: { status: "CANCELLED", error: null },
  });
  const post = await getPost(accountId, id);
  if (count === 0) throw new ApiError("CONFLICT", "Only a scheduled post can be cancelled.");
  return post;
}

/** Starts again. If Instagram may have published it already, the first step is to find out. */
export async function retryPost(accountId: string, id: string): Promise<PostItem> {
  const post = await db().scheduledPost.findFirst({ where: { id, accountId }, include });
  if (!post) throw notFound();
  if (post.items.some(({ asset }) => asset.deletedAt)) {
    throw new ApiError("CONFLICT", "The files of this post were deleted. Create it again.");
  }
  await db().$transaction(async (tx) => {
    const { count } = await tx.scheduledPost.updateMany({
      where: { id, status: "FAILED" },
      data: {
        status: "PROCESSING",
        error: null,
        checkCount: 0,
        ...(post.publishAttemptAt ? { step: "CONFIRM" } : { step: "NONE", containerId: null, containerAt: null }),
      },
    });
    if (count === 0) throw new ApiError("CONFLICT", "Only a failed post can be tried again.");
    if (!post.publishAttemptAt) await tx.postItem.updateMany({ where: { postId: id }, data: { childContainerId: null } });
    await enqueue(
      { type: "post.advance", payload: { postId: id }, dedupeKey: `post:${id}:retry:${randomUUID()}`, priority: 40 },
      tx,
    );
  });
  return getPost(accountId, id);
}

export async function retryFirstComment(accountId: string, id: string): Promise<PostItem> {
  await getPost(accountId, id);
  await db().$transaction(async (tx) => {
    const { count } = await tx.scheduledPost.updateMany({
      where: { id, status: "PUBLISHED", firstCommentStatus: "FAILED", igMediaId: { not: null } },
      data: { firstCommentStatus: "PENDING", firstCommentAttempts: 0, firstCommentError: null },
    });
    if (count === 0) throw new ApiError("CONFLICT", "Only a failed first comment can be tried again.");
    await enqueue(
      { type: "post.first_comment", payload: { postId: id }, dedupeKey: `post:${id}:first-comment:${randomUUID()}`, priority: 60 },
      tx,
    );
  });
  return getPost(accountId, id);
}

export async function deletePost(accountId: string, id: string): Promise<void> {
  await getPost(accountId, id);
  const { count } = await db().scheduledPost.deleteMany({ where: { id, status: { in: DELETABLE } } });
  if (count === 0) throw new ApiError("CONFLICT", "A post that is being published or is live cannot be deleted here.");
}
