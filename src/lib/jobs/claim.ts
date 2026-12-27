import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma, type Job } from "@/generated/prisma/client";
import { db } from "@/lib/db";

const BACKOFF_SECONDS = [30, 120, 600, 1800];
const STALE_AFTER = Prisma.sql`interval '3 minutes'`;
// DateTime columns hold UTC without a zone, so compare them with UTC whatever the session uses.
const NOW = Prisma.sql`(now() at time zone 'utc')`;

/** Takes due jobs for this worker. SKIP LOCKED means two workers never get the same job. */
export async function claimJobs(types: string[], limit: number): Promise<Job[]> {
  if (types.length === 0 || limit < 1) return [];
  const lockToken = randomUUID();
  const claimed = await db().$queryRaw<{ id: string }[]>`
    UPDATE "Job" SET "status" = 'RUNNING', "lockedAt" = ${NOW}, "lockToken" = ${lockToken},
      "attempts" = "attempts" + 1, "updatedAt" = ${NOW}
    WHERE "id" IN (
      SELECT "id" FROM "Job"
      WHERE "status" = 'QUEUED' AND "runAt" <= ${NOW} AND "type" = ANY(${types})
      ORDER BY "priority", "runAt" FOR UPDATE SKIP LOCKED LIMIT ${limit}
    ) RETURNING "id"`;
  if (claimed.length === 0) return [];
  return db().job.findMany({
    where: { id: { in: claimed.map((row) => row.id) }, lockToken },
    orderBy: [{ priority: "asc" }, { runAt: "asc" }],
  });
}

/** When the next job of these types starts, if that is within the given time. */
export async function nextRunAt(types: string[], withinMs: number): Promise<Date | null> {
  const next = await db().job.findFirst({
    where: { status: "QUEUED", type: { in: types }, runAt: { lte: new Date(Date.now() + withinMs) } },
    orderBy: { runAt: "asc" },
    select: { runAt: true },
  });
  return next?.runAt ?? null;
}

// Each update needs the lock token, so a worker that lost its lock cannot change the job.
function ownedBy(job: Job) {
  return { id: job.id, status: "RUNNING" as const, lockToken: job.lockToken };
}

export async function finishJob(job: Job): Promise<boolean> {
  const { count } = await db().job.updateMany({
    where: ownedBy(job),
    data: { status: "DONE", finishedAt: new Date(), lockedAt: null, lockToken: null, lastError: null },
  });
  return count === 1;
}

export async function rescheduleJob(job: Job, runAt: Date): Promise<void> {
  await db().job.updateMany({
    where: ownedBy(job),
    data: { status: "QUEUED", runAt, attempts: { decrement: 1 }, lockedAt: null, lockToken: null },
  });
}

export async function failJob(
  job: Job,
  message: string,
  { permanent = false, delayMs = backoffMs(job.attempts) }: { permanent?: boolean; delayMs?: number } = {},
): Promise<void> {
  const lastError = message.slice(0, 500);
  const isFinal = permanent || job.attempts >= job.maxAttempts;
  await db().job.updateMany({
    where: ownedBy(job),
    data: isFinal
      ? { status: "FAILED", finishedAt: new Date(), lockedAt: null, lockToken: null, lastError }
      : {
          status: "QUEUED",
          runAt: new Date(Date.now() + delayMs),
          lockedAt: null,
          lockToken: null,
          lastError,
        },
  });
}

/** Wait after the given attempt, plus up to 20 percent so retries do not line up. */
export function backoffMs(attempt: number, random = Math.random): number {
  const seconds = BACKOFF_SECONDS[Math.min(Math.max(attempt, 1), BACKOFF_SECONDS.length) - 1];
  return Math.round(seconds * 1000 * (1 + random() * 0.2));
}

/** Frees jobs whose worker stopped. Safe because routes end after 60 seconds. */
export async function recoverStaleJobs(): Promise<number> {
  return db().$executeRaw`
    UPDATE "Job" SET
      "status" = (CASE WHEN "attempts" >= "maxAttempts" THEN 'FAILED' ELSE 'QUEUED' END)::"JobStatus",
      "finishedAt" = CASE WHEN "attempts" >= "maxAttempts" THEN ${NOW} END,
      "lastError" = 'The worker stopped before finishing',
      "lockedAt" = NULL, "lockToken" = NULL, "updatedAt" = ${NOW}
    WHERE "status" = 'RUNNING' AND "lockedAt" < ${NOW} - ${STALE_AFTER}`;
}
