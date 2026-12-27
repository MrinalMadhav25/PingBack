import "server-only";
import type { Job } from "@/generated/prisma/client";
import { claimJobs, failJob, finishJob, nextRunAt, rescheduleJob } from "@/lib/jobs/claim";
import { handlers as allHandlers } from "@/lib/jobs/handlers";
import { PermanentJobError, RescheduleJob, RetryJob, type JobHandlers } from "@/lib/jobs/types";

const BATCH_SIZE = 3;
/** A new batch starts only if this much time is left, so a slow call can still finish. */
const RESERVE_MS = 25_000;
/** Chat replies start a few seconds after the message, so a webhook waits for them. */
export const REPLY_LOOK_AHEAD_MS = 10_000;

export async function runJobs({
  budgetMs = 45_000,
  lookAheadMs = 0,
  handlers = allHandlers,
}: { budgetMs?: number; lookAheadMs?: number; handlers?: JobHandlers } = {}): Promise<number> {
  const deadline = Date.now() + budgetMs;
  const types = Object.keys(handlers);
  let done = 0;
  while (deadline - Date.now() >= RESERVE_MS) {
    const jobs = await claimJobs(types, BATCH_SIZE);
    if (jobs.length === 0) {
      if (lookAheadMs === 0) break;
      const next = await nextRunAt(types, lookAheadMs);
      if (!next) break;
      // At least a moment, in case another worker is about to take the job.
      const waitMs = Math.max(next.getTime() - Date.now(), 250);
      if (deadline - Date.now() - waitMs < RESERVE_MS) break;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      continue;
    }
    await Promise.all(jobs.map((job) => runOne(job, handlers)));
    done += jobs.length;
  }
  return done;
}

async function runOne(job: Job, handlers: JobHandlers): Promise<void> {
  try {
    await handlers[job.type](job);
  } catch (error) {
    if (error instanceof RescheduleJob) return rescheduleJob(job, error.runAt);
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("job: failed", JSON.stringify({ id: job.id, type: job.type, attempt: job.attempts }));
    return failJob(job, message, {
      permanent: error instanceof PermanentJobError,
      ...(error instanceof RetryJob && { delayMs: error.delaySeconds * 1000 }),
    });
  }
  await finishJob(job);
}
