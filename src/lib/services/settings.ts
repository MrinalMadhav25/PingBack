import "server-only";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

/** Everything the Settings page shows. The token itself is never selected. */
export async function getSettings() {
  const [account, state, failedJobs] = await Promise.all([
    db().instagramAccount.findFirst({
      select: {
        igUserId: true,
        username: true,
        status: true,
        tokenExpiresAt: true,
        tokenCheckedAt: true,
        tokenCheckError: true,
        botEnabled: true,
      },
    }),
    db().systemState.findUnique({ where: { id: 1 } }),
    db().job.findMany({
      where: { status: "FAILED" },
      orderBy: { finishedAt: "desc" },
      take: 20,
      select: { id: true, type: true, attempts: true, lastError: true, finishedAt: true },
    }),
  ]);
  return {
    mode: env().INSTAGRAM_MODE,
    account,
    lastTickAt: state?.lastTickAt ?? null,
    lastTickError: state?.lastError ?? null,
    failedJobs,
  };
}

export type Settings = Awaited<ReturnType<typeof getSettings>>;
