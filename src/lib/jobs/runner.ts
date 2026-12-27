import "server-only";
import type { Job } from "@/generated/prisma/client";
import { claimJobs, failJob, finishJob, rescheduleJob } from "@/lib/jobs/claim";
import { handlers as allHandlers } from "@/lib/jobs/handlers";
import { PermanentJobError, RescheduleJob, type JobHandlers } from "@/lib/jobs/types";

const BATCH_SIZE = 3;
/** A new batch starts only if this much time is left, so a slow call can still finish. */
const RESERVE_MS = 25_000;

export async function runJobs({
  budgetMs = 45_000,
  handlers = allHandlers,
}: { budgetMs?: number; handlers?: JobHandlers } = {}): Promise<number> {
  const deadline = Date.now() + budgetMs;
  const types = Object.keys(handlers);
  let done = 0;
  while (deadline - Date.now() >= RESERVE_MS) {
    const jobs = await claimJobs(types, BATCH_SIZE);
    if (jobs.length === 0) break;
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
    return failJob(job, message, error instanceof PermanentJobError);
  }
  await finishJob(job);
}
