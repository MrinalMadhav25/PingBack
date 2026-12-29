import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { claimJobs, failJob, finishJob, recoverStaleJobs } from "@/lib/jobs/claim";
import { enqueue } from "@/lib/jobs/enqueue";
import { runJobs } from "@/lib/jobs/runner";
import { PermanentJobError, RescheduleJob } from "@/lib/jobs/types";
import { markTickStarted, tryStartKick } from "@/lib/jobs/tick";

// Each test uses a job type of its own, so they can run at the same time.
const prefix = `test.${randomUUID()}`;
const byKey = (dedupeKey: string) => db().job.findUniqueOrThrow({ where: { dedupeKey } });
function ownType() {
  const type = `${prefix}.${randomUUID()}`;
  return { type, key: (name: string) => `${type}:${name}` };
}

afterAll(async () => {
  await db().job.deleteMany({ where: { type: { startsWith: prefix } } });
  await db().$disconnect();
});

describe.concurrent("job queue", () => {
  it("never gives the same job to two workers", async () => {
    const { type } = ownType();
    await enqueue(Array.from({ length: 12 }, (_, i) => ({ type, payload: { i } })));
    const batches = await Promise.all(Array.from({ length: 6 }, () => claimJobs([type], 4)));
    const ids = batches.flat().map((job) => job.id);
    expect(ids).toHaveLength(12);
    expect(new Set(ids).size).toBe(12);
  });

  it("ignores a second job with the same key, even after the first is done", async () => {
    const { type, key } = ownType();
    expect(await enqueue({ type, dedupeKey: key("a") })).toBe(1);
    const [job] = await claimJobs([type], 1);
    expect(await finishJob(job)).toBe(true);
    expect(await enqueue({ type, dedupeKey: key("a") })).toBe(0);
  });

  it("leaves future jobs and other types alone", async () => {
    const { type } = ownType();
    await enqueue({ type, runAt: new Date(Date.now() + 60_000) });
    expect(await claimJobs([type], 5)).toHaveLength(0);
    await enqueue({ type });
    expect(await claimJobs([`${type}.other`], 5)).toHaveLength(0);
    expect(await claimJobs([type], 5)).toHaveLength(1);
  });

  it("retries with a delay, then fails for good", async () => {
    const { type, key } = ownType();
    await enqueue({ type, dedupeKey: key("retry"), maxAttempts: 2 });
    const [first] = await claimJobs([type], 1);
    await failJob(first, "broken");
    let job = await byKey(key("retry"));
    expect(job).toMatchObject({ status: "QUEUED", attempts: 1, lastError: "broken" });
    expect(job.runAt.getTime()).toBeGreaterThan(Date.now() + 20_000);

    await db().job.update({ where: { id: job.id }, data: { runAt: new Date(0) } });
    const [second] = await claimJobs([type], 1);
    await failJob(second, "broken again");
    job = await byKey(key("retry"));
    expect(job).toMatchObject({ status: "FAILED", attempts: 2, lastError: "broken again" });
  });

  it("recovers a stopped worker's job, which that worker can no longer change", async () => {
    const { type, key } = ownType();
    await enqueue({ type, dedupeKey: key("stale") });
    const [lost] = await claimJobs([type], 1);
    await recoverStaleJobs();
    expect((await byKey(key("stale"))).status).toBe("RUNNING");

    await db().job.update({ where: { id: lost.id }, data: { lockedAt: new Date(Date.now() - 4 * 60_000) } });
    await recoverStaleJobs();
    expect((await byKey(key("stale"))).status).toBe("QUEUED");
    const [retry] = await claimJobs([type], 1);
    expect(await finishJob(lost)).toBe(false);
    expect(await finishJob(retry)).toBe(true);
  });

  it("runs handlers and applies each result", async () => {
    const { type, key } = ownType();
    await enqueue(["ok", "later", "never", "error"].map((name) => ({ type, dedupeKey: key(name), payload: { name } })));
    const later = new Date(Date.now() + 600_000);
    const done = await runJobs({
      handlers: {
        [type]: async (job) => {
          const { name } = job.payload as { name: string };
          if (name === "later") throw new RescheduleJob(later);
          if (name === "never") throw new PermanentJobError("bad input");
          if (name === "error") throw new Error("temporary");
        },
      },
    });
    expect(done).toBe(4);
    expect(await byKey(key("ok"))).toMatchObject({ status: "DONE", attempts: 1 });
    expect(await byKey(key("later"))).toMatchObject({ status: "QUEUED", attempts: 0, runAt: later });
    expect(await byKey(key("never"))).toMatchObject({ status: "FAILED", lastError: "bad input" });
    expect(await byKey(key("error"))).toMatchObject({ status: "QUEUED", attempts: 1, lastError: "temporary" });
  });
});

it("keeps the time of the cron apart from the open dashboard, so that a stopped cron is noticed", async () => {
  const old = new Date(Date.now() - 3_600_000);
  const cronTime = async () => (await db().systemState.findUniqueOrThrow({ where: { id: 1 } })).lastTickAt;
  await db().systemState.upsert({ where: { id: 1 }, create: { id: 1, lastTickAt: old }, update: { lastTickAt: old } });
  await db().systemState.deleteMany({ where: { id: 2 } });

  const kicks = await Promise.all([tryStartKick(), tryStartKick()]);
  expect(kicks.toSorted()).toEqual([false, true]);
  expect(await cronTime()).toEqual(old);

  await markTickStarted();
  expect((await cronTime())!.getTime()).toBeGreaterThan(old.getTime());
  await db().systemState.deleteMany({ where: { id: 2 } });
  expect(await tryStartKick()).toBe(false); // The cron is working, so there is nothing to help with.
});
