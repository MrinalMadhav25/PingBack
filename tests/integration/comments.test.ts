import { randomInt } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { InstagramError } from "@/lib/instagram/errors";
import { mockInstagram } from "@/lib/instagram/mock";
import type { NormalizedEvent } from "@/lib/instagram/normalize";
import { handlers } from "@/lib/jobs/handlers";
import { RescheduleJob } from "@/lib/jobs/types";
import { ingestEvents } from "@/lib/services/ingest";
import { pollComments, queueDuePolls } from "@/lib/services/polling";

// Every test has its own account and comment, so they run at the same time.
const accountIds: string[] = [];
const commentIds: string[] = [];
const newId = () => `99${Date.now()}${randomInt(100_000, 999_999)}`;
const HOUR = 3_600_000;

type Failure = (target: string) => InstagramError | undefined;
const failures = new Map<string, Failure>();
mockInstagram.beforeReply = ({ to, target }) => {
  const error = failures.get(to)?.(target);
  if (error) throw error;
};
const sentFor = (commentId: string) =>
  mockInstagram.sent.filter((reply) => reply.to === commentId).map((reply) => reply.target).sort();

async function setup({ activatedAt = new Date(Date.now() - HOUR), botEnabled = true } = {}) {
  const account = await db().instagramAccount.create({
    data: {
      igUserId: newId(),
      username: "test.bakery",
      tokenEncrypted: encryptSecret("test-token"),
      tokenIssuedAt: new Date(),
      botEnabled,
      nextCommentPollAt: new Date(Date.now() + 24 * HOUR),
      rules: {
        create: { name: "Price", enabled: true, activatedAt, keywords: ["price"], publicReplies: ["See DM"], dmText: "Our prices" },
      },
    },
    include: { rules: true },
  });
  accountIds.push(account.id);
  const commentId = newId();
  commentIds.push(commentId);
  const event: NormalizedEvent = {
    kind: "COMMENT",
    igAccountId: account.igUserId,
    commentId,
    mediaId: null,
    parentId: null,
    fromId: newId(),
    username: "test.customer",
    text: "Price please",
    at: new Date().toISOString(),
  };
  return { account, event, commentId };
}

/** Runs the queued jobs of one comment, including those that wait for later. */
async function drain(commentId: string) {
  for (let round = 0; round < 6; round++) {
    const jobs = await db().job.findMany({ where: { status: "QUEUED", dedupeKey: { contains: commentId } } });
    if (jobs.length === 0) return;
    await Promise.all(
      jobs.map(async (job) => {
        await handlers[job.type](job);
        await db().job.update({ where: { id: job.id }, data: { status: "DONE" } });
      }),
    );
  }
}
const load = (igCommentId: string) =>
  db().commentEvent.findUniqueOrThrow({
    where: { igCommentId },
    include: { dmMessage: true, contact: { include: { lead: true, conversation: true } } },
  });
const jobOf = (type: string, commentId: string) =>
  db().job.findUniqueOrThrow({ where: { dedupeKey: `${type}:${commentId}` } });

afterAll(async () => {
  await Promise.all([
    db().job.deleteMany({
      where: { OR: [...commentIds, ...accountIds].map((id) => ({ dedupeKey: { contains: id } })) },
    }),
    db().inboundEvent.deleteMany({ where: { dedupeKey: { in: commentIds.map((id) => `comment:${id}`) } } }),
    db().instagramAccount.deleteMany({ where: { id: { in: accountIds } } }),
  ]);
  await db().$disconnect();
});

describe.concurrent("comment to reply and DM", () => {
  it("answers once, even when webhook and polling both deliver the comment", async () => {
    const { event, commentId } = await setup();
    const added = await Promise.all([ingestEvents([event], "WEBHOOK"), ingestEvents([event], "POLLING")]);
    expect(added.sort()).toEqual([0, 1]);
    await drain(commentId);
    expect(await ingestEvents([event], "POLLING")).toBe(0);

    expect(sentFor(commentId)).toEqual(["dm", "public"]);
    const saved = await load(commentId);
    expect(saved).toMatchObject({ outcome: "MATCHED", matchedKeyword: "price", publicReplyStatus: "SENT", dmStatus: "SENT" });
    expect(saved.dmMessage).toMatchObject({ text: "Our prices", sender: "BOT", purpose: "COMMENT_DM", status: "SENT" });
    expect(saved.contact).toMatchObject({
      igsid: event.fromId,
      lead: { source: "COMMENT", triggerKeyword: "price", status: "NEW" },
      conversation: { lastMessagePreview: "Our prices" },
    });
  });

  it("does not answer twice when two workers run the same jobs", async () => {
    const { event, commentId } = await setup();
    await ingestEvents([event], "WEBHOOK");
    const process = await jobOf("event:comment", commentId);
    await Promise.all([handlers[process.type](process), handlers[process.type](process)]);
    const replies = await Promise.all(["comment.public_reply", "comment.private_reply"].map((type) => jobOf(type, commentId)));
    await Promise.allSettled([...replies, ...replies].map((job) => handlers[job.type](job)));
    expect(sentFor(commentId)).toEqual(["dm", "public"]);
  });

  it("keeps the public reply when only the DM is refused", async () => {
    const { event, commentId } = await setup();
    failures.set(commentId, (target) =>
      target === "dm" ? new InstagramError("rejected", "Not allowed", 10) : undefined,
    );
    await ingestEvents([event], "WEBHOOK");
    await drain(commentId);
    expect(await load(commentId)).toMatchObject({ publicReplyStatus: "SENT", dmStatus: "FAILED", dmError: "Not allowed" });
    expect(sentFor(commentId)).toEqual(["public"]);
  });

  it("waits after a rate limit, then sends only the missing DM", async () => {
    const { account, event, commentId } = await setup();
    let limited = true;
    failures.set(commentId, (target) =>
      target === "dm" && limited ? new InstagramError("rate_limited", "Slow down", 4) : undefined,
    );
    await ingestEvents([event], "WEBHOOK");
    const process = await jobOf("event:comment", commentId);
    await handlers[process.type](process);
    const [publicJob, dmJob] = await Promise.all(
      ["comment.public_reply", "comment.private_reply"].map((type) => jobOf(type, commentId)),
    );
    await handlers[publicJob.type](publicJob);
    await expect(handlers[dmJob.type](dmJob)).rejects.toBeInstanceOf(RescheduleJob);
    expect(await load(commentId)).toMatchObject({ publicReplyStatus: "SENT", dmStatus: "PENDING" });
    await expect(handlers[dmJob.type](dmJob)).rejects.toBeInstanceOf(RescheduleJob);

    limited = false;
    await db().instagramAccount.update({ where: { id: account.id }, data: { rateLimitedUntil: null } });
    await handlers[publicJob.type](publicJob);
    await handlers[dmJob.type](dmJob);
    expect((await load(commentId)).dmStatus).toBe("SENT");
    expect(sentFor(commentId)).toEqual(["dm", "public"]);
  });

  it("does not resend after a timeout when the reply is found in Instagram", async () => {
    const { account, event, commentId } = await setup();
    failures.set(commentId, (target) => {
      const reply = { id: newId(), at: new Date(), fromId: account.igUserId };
      if (target === "public") {
        mockInstagram.replies.set(commentId, [{ ...reply, text: "See DM", username: null, parentId: null }]);
      } else {
        mockInstagram.messages.set(event.fromId!, [
          { ...reply, text: "Our prices", fromUsername: null, kind: "TEXT", attachmentUrl: null },
        ]);
      }
      return new InstagramError("unknown", "Timeout");
    });
    await ingestEvents([event], "WEBHOOK");
    await drain(commentId);
    const saved = await load(commentId);
    expect(saved).toMatchObject({ publicReplyStatus: "SENT", dmStatus: "SENT" });
    expect(saved.dmMessage?.igMessageId).toBeTruthy();
    expect(await db().job.count({ where: { dedupeKey: { contains: `${commentId}:retry` } } })).toBe(0);
  });

  it("tries once more when the reply is clearly missing, then stops", async () => {
    const { event, commentId } = await setup();
    let attempts = 0;
    failures.set(commentId, () => {
      attempts++;
      return new InstagramError("unknown", "Timeout");
    });
    mockInstagram.messages.set(event.fromId!, []);
    await ingestEvents([event], "WEBHOOK");
    await drain(commentId);
    expect(attempts).toBe(4); // two tries for each reply
    const saved = await load(commentId);
    expect(saved).toMatchObject({ publicReplyStatus: "UNKNOWN", dmStatus: "UNKNOWN" });
    expect(saved.contact?.conversation?.needsAttention).toBe(true);
  });

  it("ignores own comments, thread replies, old comments, and other text", async () => {
    const { account, event } = await setup();
    const cases = [
      [{ fromId: account.igUserId, username: "test.bakery" }, "IGNORED_OWN"],
      [{ parentId: "1" }, "IGNORED_REPLY"],
      [{ at: new Date(Date.now() - 2 * HOUR).toISOString() }, "IGNORED_OLD"],
      [{ text: "So pretty" }, "NO_MATCH"],
    ] as const;
    await Promise.all(
      cases.map(async ([change, outcome]) => {
        const commentId = newId();
        commentIds.push(commentId);
        await ingestEvents([{ ...event, ...change, commentId }], "WEBHOOK");
        await drain(commentId);
        expect(await load(commentId)).toMatchObject({ outcome, publicReplyStatus: "NOT_NEEDED", dmStatus: "NOT_NEEDED" });
        expect(sentFor(commentId)).toEqual([]);
      }),
    );
  });

  it("sends nothing while everything is paused, even if the pause came after the match", async () => {
    const off = await setup({ botEnabled: false });
    await ingestEvents([off.event], "WEBHOOK");
    await drain(off.commentId);
    expect((await load(off.commentId)).outcome).toBe("SKIPPED_BOT_OFF");

    const late = await setup();
    await ingestEvents([late.event], "WEBHOOK");
    const process = await jobOf("event:comment", late.commentId);
    await handlers[process.type](process);
    await db().instagramAccount.update({ where: { id: late.account.id }, data: { botEnabled: false } });
    await drain(late.commentId);
    expect(await load(late.commentId)).toMatchObject({ publicReplyStatus: "SKIPPED", dmStatus: "SKIPPED" });
    expect(sentFor(late.commentId)).toEqual([]);
  });

  it("replies publicly but sends no DM when that chat is paused", async () => {
    const { account, event, commentId } = await setup();
    await db().contact.create({
      data: { accountId: account.id, igsid: event.fromId!, conversation: { create: { botPaused: true } } },
    });
    await ingestEvents([event], "WEBHOOK");
    await drain(commentId);
    expect(await load(commentId)).toMatchObject({ publicReplyStatus: "SENT", dmStatus: "SKIPPED" });
  });

  it("learns who commented from the DM when the comment does not say", async () => {
    const { event, commentId } = await setup();
    await ingestEvents([{ ...event, fromId: null, username: null }], "WEBHOOK");
    await drain(commentId);
    expect(await load(commentId)).toMatchObject({ dmStatus: "SENT", contact: { igsid: `16${commentId}` } });
  });

  it("stops everything when the token no longer works", async () => {
    const { account, event, commentId } = await setup();
    failures.set(commentId, () => new InstagramError("invalid_token", "Expired", 190));
    await ingestEvents([event], "WEBHOOK");
    await drain(commentId);
    const { status } = await db().instagramAccount.findUniqueOrThrow({ where: { id: account.id } });
    expect(status).toBe("TOKEN_INVALID");
    expect(sentFor(commentId)).toEqual([]);
  });

  it("finds missed comments by polling, skips old ones, and queues one check at a time", async () => {
    const { account, event, commentId } = await setup();
    // The pretend Instagram shows its sample posts to every account. Only this test polls.
    const post = mockInstagram.media[0];
    const base = { fromId: event.fromId, username: event.username, parentId: null, text: "price" };
    const oldId = newId();
    commentIds.push(oldId);
    mockInstagram.comments.set(post.id, [
      { ...base, id: commentId, at: new Date() },
      { ...base, id: oldId, at: new Date(Date.now() - 5 * HOUR) },
    ]);
    await pollComments(account.id);
    await drain(commentId);
    expect(await load(commentId)).toMatchObject({ source: "POLLING", dmStatus: "SENT" });
    expect(await db().inboundEvent.count({ where: { dedupeKey: `comment:${oldId}` } })).toBe(0);

    await db().instagramAccount.update({ where: { id: account.id }, data: { nextCommentPollAt: new Date(0) } });
    await Promise.all([queueDuePolls(), queueDuePolls()]);
    expect(await db().job.count({ where: { type: "poll.comments", dedupeKey: { contains: account.id } } })).toBe(1);
  });
});
