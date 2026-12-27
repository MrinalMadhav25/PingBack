import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

export type NewJob = {
  type: string;
  payload?: Prisma.InputJsonValue;
  /** A second job with the same key is ignored, even after the first has finished. */
  dedupeKey?: string;
  runAt?: Date;
  priority?: number;
  maxAttempts?: number;
};

/** Pass a transaction to save the job together with the change that needs it. */
export async function enqueue(
  jobs: NewJob | NewJob[],
  tx: Pick<Prisma.TransactionClient, "job"> = db(),
): Promise<number> {
  const rows = (Array.isArray(jobs) ? jobs : [jobs]).map(({ payload = {}, ...job }) => ({
    ...job,
    payload,
  }));
  if (rows.length === 0) return 0;
  const { count } = await tx.job.createMany({ data: rows, skipDuplicates: true });
  return count;
}
