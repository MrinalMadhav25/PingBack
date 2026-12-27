import type { Job } from "@/generated/prisma/client";

export type JobHandler = (job: Job) => Promise<void>;
export type JobHandlers = Record<string, JobHandler>;

/** Run the job again later without counting this as a failed attempt. */
export class RescheduleJob extends Error {
  constructor(readonly runAt: Date) {
    super("Rescheduled");
    this.name = "RescheduleJob";
  }
}

/** Retrying cannot help, so fail at once. */
export class PermanentJobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentJobError";
  }
}
