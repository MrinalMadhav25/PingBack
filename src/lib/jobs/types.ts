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

/** Counts as a failed attempt, but with its own waiting time. */
export class RetryJob extends Error {
  constructor(
    message: string,
    readonly delaySeconds: number,
  ) {
    super(message);
    this.name = "RetryJob";
  }
}

/** Retrying cannot help, so fail at once. */
export class PermanentJobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentJobError";
  }
}
