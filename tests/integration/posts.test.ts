import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { MediaKind, PostType } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { InstagramError } from "@/lib/instagram/errors";
import { mockInstagram } from "@/lib/instagram/mock";
import type { NewContainer } from "@/lib/instagram/types";
import { RescheduleJob } from "@/lib/jobs/types";
import type { PostInput } from "@/lib/post-rules";
import { cancelPost, createPost, deletePost, getPost, retryFirstComment, retryPost, updatePost } from "@/lib/services/posts";
import { advancePost, queueDuePosts, sendFirstComment } from "@/lib/services/publishing";
import { cleanUpFiles, completeUpload, startUpload } from "@/lib/services/uploads";
import { failures, setup } from "../helpers/chat";

const testId = randomUUID();
const postIds: string[] = [];

/** Each post has its own caption or file, so tests running side by side do not disturb each other. */
type Hook = (step: "before" | "after") => void;
const hooks = new Map<string, Hook>();
const keyOf = (container: NewContainer) => ("url" in container ? container.url : container.caption);
mockInstagram.onPublish = (step, container) => hooks.get(keyOf(container))?.(step);
const publishedCount = (key: string) => mockInstagram.published.filter((item) => keyOf(item.container) === key).length;

afterAll(async () => {
  await db().job.deleteMany({ where: { OR: postIds.map((id) => ({ dedupeKey: { contains: id } })) } });
  await db().scheduledPost.deleteMany({ where: { id: { in: postIds } } });
  await db().mediaAsset.deleteMany({ where: { storagePath: { contains: testId } } });
});

async function asset(kind: MediaKind = "IMAGE", change: object = {}) {
  const storagePath = `test/${testId}/${randomUUID()}`;
  return db().mediaAsset.create({
    data: {
      storagePath,
      publicUrl: `https://example.com/${storagePath}`,
      kind,
      mimeType: kind === "IMAGE" ? "image/jpeg" : "video/mp4",
      sizeBytes: 1000,
      width: 1080,
      height: 1080,
      durationSec: kind === "VIDEO" ? 10 : null,
      uploadedAt: new Date(),
      ...change,
    },
  });
}

async function newPost(change: Partial<PostInput> = {}, kinds: MediaKind[] = ["IMAGE"]) {
  const { account } = await setup();
  const assets = await Promise.all(kinds.map((kind) => asset(kind)));
  const id = randomUUID();
  postIds.push(id);
  const input: PostInput = {
    type: "IMAGE",
    caption: "Cake",
    firstComment: "",
    assetIds: assets.map((item) => item.id),
    action: "publish",
    ...change,
  };
  const post = await createPost(account.id, { id, ...input });
  const key = input.type === "CAROUSEL" ? input.caption : assets[0].publicUrl;
  const read = () => db().scheduledPost.findUniqueOrThrow({ where: { id }, include: { items: true } });
  const jobs = (type: string) => db().job.findMany({ where: { type, dedupeKey: { contains: id } }, orderBy: { createdAt: "asc" } });
  return { account, assets, id, input, post, key, read, jobs };
}
/** Runs the job now, whatever time it asks for next. */
const run = (id: string) => advancePost(id).catch((error) => { if (!(error instanceof RescheduleJob)) throw error; });
const lost = () => { throw new InstagramError("unknown", "No answer"); };
const settle = (id: string) =>
  db().scheduledPost.update({ where: { id }, data: { publishAttemptAt: new Date(Date.now() - 120_000) } });

describe.concurrent("publishing", () => {
  it.each<[PostType, MediaKind[]]>([
    ["IMAGE", ["IMAGE"]],
    ["REEL", ["VIDEO"]],
    ["STORY", ["VIDEO"]],
    ["CAROUSEL", ["IMAGE", "VIDEO", "IMAGE"]],
  ])("publishes a %s once, with its files in order", async (type, kinds) => {
    const { id, key, read, assets, jobs } = await newPost({ type, caption: `Four types ${type} ${randomUUID()}` }, kinds);
    expect(await jobs("post.advance")).toHaveLength(1);
    await run(id);
    expect(await read()).toMatchObject({ status: "PUBLISHED", step: "DONE", error: null, igMediaId: expect.any(String) });
    await run(id);
    expect(publishedCount(key)).toBe(1);
    if (type === "CAROUSEL") {
      const { container } = mockInstagram.published.find((item) => keyOf(item.container) === key)!;
      const urls = (container as { children: string[] }).children.map(
        (child) => (mockInstagram.containers.get(child)!.container as { url: string }).url,
      );
      expect(urls).toEqual(assets.map((item) => item.publicUrl));
    }
  });

  it("publishes once when several workers run at the same time", async () => {
    const { id, key, read } = await newPost();
    await Promise.all([run(id), run(id), run(id)]);
    await run(id);
    expect(publishedCount(key)).toBe(1);
    expect((await read()).status).toBe("PUBLISHED");
  });

  it("does not publish again when the answer was lost after it worked", async () => {
    const { id, key, read } = await newPost({ caption: `Lost ${randomUUID()}` });
    hooks.set(key, (step) => { if (step === "after") lost(); });
    await run(id);
    expect(await read()).toMatchObject({ status: "PROCESSING", step: "CONFIRM" });
    await run(id);
    expect(await read()).toMatchObject({ status: "PUBLISHED", igMediaId: expect.any(String) });
    expect(publishedCount(key)).toBe(1);
  });

  it("publishes later when the call never arrived, but only after a safe wait", async () => {
    const { id, key, read } = await newPost();
    let calls = 0;
    hooks.set(key, (step) => { if (step === "before" && ++calls === 1) lost(); });
    await run(id);
    await run(id);
    expect(calls).toBe(1);
    await settle(id);
    await run(id);
    expect((await read()).status).toBe("PUBLISHED");
    expect(publishedCount(key)).toBe(1);
  });

  it("fails with a reason and one alert, and a retry works", async () => {
    const { account, id, key, read, jobs } = await newPost();
    let refuse = true;
    hooks.set(key, (step) => { if (refuse && step === "before") throw new InstagramError("rejected", "No", 100, 2207051); });
    await run(id);
    expect(await read()).toMatchObject({ status: "FAILED", error: expect.stringContaining("spam") });
    expect(await jobs("alert.send")).toHaveLength(1);
    refuse = false;
    await retryPost(account.id, id);
    await expect(retryPost(account.id, id)).rejects.toMatchObject({ code: "CONFLICT" });
    await settle(id);
    await run(id);
    expect((await read()).status).toBe("PUBLISHED");
    expect(publishedCount(key)).toBe(1);
  });

  it("fails when Instagram cannot process the video", async () => {
    const { id, key, read } = await newPost({ type: "REEL" }, ["VIDEO"]);
    await db().scheduledPost.update({ where: { id }, data: { status: "PROCESSING", step: "WAIT_PARENT", containerId: `bad-${id}` } });
    mockInstagram.containers.set(`bad-${id}`, {
      container: { type: "REEL", url: key, caption: "" },
      status: "ERROR",
      detail: "Error: failed with error code 2207026",
    });
    await run(id);
    expect(await read()).toMatchObject({ status: "FAILED", error: expect.stringContaining("H.264") });
    expect(publishedCount(key)).toBe(0);
  });

  it("gives up after enough checks, and starts over when a container expired", async () => {
    const slow = await newPost({ type: "REEL" }, ["VIDEO"]);
    const container = { type: "REEL" as const, url: slow.key, caption: "" };
    mockInstagram.containers.set(`slow-${slow.id}`, { container, status: "IN_PROGRESS", detail: "" });
    const waiting = { status: "PROCESSING" as const, step: "WAIT_PARENT" as const };
    await db().scheduledPost.update({ where: { id: slow.id }, data: { ...waiting, containerId: `slow-${slow.id}` } });
    await run(slow.id);
    expect(await slow.read()).toMatchObject({ status: "PROCESSING", checkCount: 1 });
    await db().scheduledPost.update({ where: { id: slow.id }, data: { checkCount: 14 } });
    await run(slow.id);
    expect((await slow.read()).status).toBe("FAILED");

    const old = await newPost();
    await db().scheduledPost.update({ where: { id: old.id }, data: { ...waiting, containerId: "expired" } });
    await run(old.id);
    expect((await old.read()).status).toBe("PUBLISHED");
  });
});

describe("daily limit", () => {
  it("waits an hour and says why", async () => {
    const { id, key, read } = await newPost();
    mockInstagram.quota = { used: 50, total: 50 };
    try {
      await run(id);
    } finally {
      mockInstagram.quota = { used: 0, total: 50 };
    }
    const post = await read();
    expect(post).toMatchObject({ status: "SCHEDULED", error: expect.stringContaining("limit") });
    expect(post.scheduledAt!.getTime()).toBeGreaterThan(Date.now() + 3_000_000);
    expect(publishedCount(key)).toBe(0);
  });
});

describe.concurrent("scheduling", () => {
  const later = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

  it("starts only when due, and once for two ticks", async () => {
    const { account, id, input, key, read, jobs } = await newPost({ action: "schedule", scheduledAt: later(60) });
    await run(id);
    await queueDuePosts();
    expect(await jobs("post.advance")).toHaveLength(0);
    expect((await read()).status).toBe("SCHEDULED");
    await updatePost(account.id, id, { ...input, scheduledAt: new Date(Date.now() - 30_000).toISOString() });
    await Promise.all([queueDuePosts(), queueDuePosts()]);
    expect(await jobs("post.advance")).toHaveLength(1);
    await run(id);
    expect(publishedCount(key)).toBe(1);
  });

  it("never publishes a cancelled or deleted post", async () => {
    const [cancelled, deleted] = await Promise.all([newPost(), newPost()]);
    await cancelPost(cancelled.account.id, cancelled.id);
    await deletePost(deleted.account.id, deleted.id);
    await Promise.all([run(cancelled.id), run(deleted.id)]);
    expect([publishedCount(cancelled.key), publishedCount(deleted.key)]).toEqual([0, 0]);
  });

  it("refuses changes once publishing began", async () => {
    const { account, id, input } = await newPost();
    await run(id);
    const actions = [() => updatePost(account.id, id, input), () => cancelPost(account.id, id), () => deletePost(account.id, id)];
    for (const action of actions) {
      await expect(action()).rejects.toMatchObject({ code: "CONFLICT" });
    }
  });

  it("creates one post for a repeated request, and refuses the past, wrong files, and other accounts", async () => {
    const { account, id, input, assets } = await newPost({ action: "draft" });
    await createPost(account.id, { id, ...input });
    expect(await db().postItem.count({ where: { postId: id } })).toBe(1);
    const invalid = { code: "VALIDATION" };
    await expect(updatePost(account.id, id, { ...input, action: "schedule", scheduledAt: later(-5) })).rejects.toMatchObject(invalid);
    await expect(updatePost(account.id, id, { ...input, action: "schedule" })).rejects.toMatchObject(invalid);
    await expect(updatePost(account.id, id, { ...input, type: "REEL", action: "publish" })).rejects.toMatchObject(invalid);
    await expect(updatePost(account.id, id, { ...input, assetIds: [], action: "publish" })).rejects.toMatchObject(invalid);
    await db().mediaAsset.update({ where: { id: assets[0].id }, data: { uploadedAt: null } });
    await expect(updatePost(account.id, id, { ...input, action: "publish" })).rejects.toMatchObject(invalid);
    const other = await setup();
    await expect(getPost(other.account.id, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("wakes a post that a crash left behind", async () => {
    const { id, jobs, read } = await newPost();
    await db().job.deleteMany({ where: { dedupeKey: { contains: id } } });
    await db().$executeRaw`UPDATE "ScheduledPost" SET "status" = 'PROCESSING', "updatedAt" = now() - interval '2 hours' WHERE "id" = ${id}`;
    await queueDuePosts();
    expect(await jobs("post.advance")).toHaveLength(1);
    await run(id);
    expect((await read()).status).toBe("PUBLISHED");
  });
});

describe.concurrent("first comment", () => {
  const comment = (id: string) => sendFirstComment(id).catch((error) => { if (!(error instanceof RescheduleJob)) throw error; });

  it("is added once, and never to a story", async () => {
    const { id, read, jobs } = await newPost({ firstComment: "#cake" });
    await run(id);
    expect(await jobs("post.first_comment")).toHaveLength(1);
    await Promise.all([comment(id), comment(id)]);
    const post = await read();
    expect(post).toMatchObject({ firstCommentStatus: "SENT" });
    expect(mockInstagram.sent.filter((item) => item.to === post.igMediaId)).toHaveLength(1);
    const story = await newPost({ type: "STORY", firstComment: "#cake" });
    await run(story.id);
    expect(await story.jobs("post.first_comment")).toHaveLength(0);
  });

  it("can fail and be retried alone, while the post stays live", async () => {
    const { account, id, key, read } = await newPost({ firstComment: "#cake" });
    await run(id);
    const { igMediaId } = await read();
    failures.set(igMediaId!, () => new InstagramError("rejected", "Refused", 100));
    await comment(id);
    expect(await read()).toMatchObject({ status: "PUBLISHED", firstCommentStatus: "FAILED" });
    failures.delete(igMediaId!);
    await retryFirstComment(account.id, id);
    await comment(id);
    expect((await read()).firstCommentStatus).toBe("SENT");
    expect(publishedCount(key)).toBe(1);
  });

  it("looks for the comment after a lost answer before it tries again", async () => {
    const { account, id, read } = await newPost({ firstComment: "#cake" });
    await run(id);
    const igMediaId = (await read()).igMediaId!;
    failures.set(igMediaId, () => new InstagramError("unknown", "No answer"));
    await comment(id);
    expect((await read()).firstCommentStatus).toBe("UNKNOWN");
    failures.delete(igMediaId);
    mockInstagram.comments.set(igMediaId, [
      { id: `c${id}`, text: "#cake", at: new Date(), fromId: account.igUserId, username: null, parentId: null },
    ]);
    await comment(id);
    expect(await read()).toMatchObject({ firstCommentStatus: "SENT", firstCommentIgId: `c${id}` });
    expect(mockInstagram.sent.filter((item) => item.to === igMediaId)).toHaveLength(0);
  });
});

describe("files", () => {
  it("accepts only a file that arrived whole, and deletes it when it is not used", async () => {
    const bytes = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4);
    const { assetId, uploadUrl } = await startUpload({ mimeType: "image/jpeg", sizeBytes: bytes.length });
    const read = () => db().mediaAsset.findUnique({ where: { id: assetId } });
    const { publicUrl } = (await read())!;
    const details = { width: 400, height: 400, durationSec: null };
    try {
      await expect(completeUpload(assetId, details)).rejects.toMatchObject({ code: "CONFLICT" });
      const sent = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: bytes });
      expect(sent.status).toBe(200);
      await completeUpload(assetId, details);
      expect((await fetch(publicUrl)).headers.get("content-type")).toBe("image/jpeg");
      await cleanUpFiles({ id: assetId });
      expect(await read()).not.toBeNull();
    } finally {
      await db().mediaAsset.update({ where: { id: assetId }, data: { createdAt: new Date(Date.now() - 2 * 86_400_000) } });
      await cleanUpFiles({ id: assetId });
    }
    expect(await read()).toBeNull();
  });

  it("keeps the files of drafts and new posts, and forgets those of old posts", async () => {
    const [draft, live] = await Promise.all([newPost({ action: "draft" }), newPost()]);
    await run(live.id);
    const ids = [draft.assets[0].id, live.assets[0].id];
    await db().mediaAsset.updateMany({ where: { id: { in: ids } }, data: { createdAt: new Date(Date.now() - 30 * 86_400_000) } });
    await cleanUpFiles({ id: { in: ids } });
    expect(await db().mediaAsset.count({ where: { id: { in: ids }, deletedAt: null } })).toBe(2);
    await db().scheduledPost.update({ where: { id: live.id }, data: { publishedAt: new Date(Date.now() - 8 * 86_400_000) } });
    await cleanUpFiles({ id: { in: ids } });
    expect(await db().mediaAsset.findUnique({ where: { id: live.assets[0].id } })).toMatchObject({ deletedAt: expect.any(Date) });
    expect((await getPost(live.account.id, live.id)).media[0].url).toBeNull();
  });
});
