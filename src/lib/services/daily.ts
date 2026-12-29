import "server-only";
import { ApiError } from "@/lib/api-error";
import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs/enqueue";
import { checkAccess } from "@/lib/services/accounts";
import { cleanUpFiles } from "@/lib/services/uploads";
import { istParts } from "@/lib/time";

const DAY_MS = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

/** Every tick calls this. The date in the key lets each job run once a day. */
export async function queueDailyJobs(): Promise<void> {
  const { date } = istParts(new Date());
  const accounts = await db().instagramAccount.findMany({ select: { id: true } });
  await enqueue([
    { type: "cleanup.daily", dedupeKey: `cleanup:${date}`, priority: 200 },
    ...accounts.map(({ id }) => ({
      type: "token.check",
      payload: { accountId: id },
      dedupeKey: `token:${id}:${date}`,
      priority: 150,
    })),
  ]);
}

/** Checks the token and the webhook subscription (D34). */
export async function checkTokenDaily(accountId: string): Promise<void> {
  const account = await db().instagramAccount.findUnique({ where: { id: accountId } });
  if (!account) return;
  try {
    await checkAccess(account);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    // Not a refusal, so everything keeps running. Home shows it until the next check.
    await db().instagramAccount.update({
      where: { id: accountId },
      data: { tokenCheckedAt: new Date(), tokenCheckError: error.message },
    });
  }
}

/** Events hold message text, so they are kept only as long as they help to find a problem. */
export async function cleanUp(): Promise<void> {
  await db().job.deleteMany({ where: { status: "DONE", finishedAt: { lt: daysAgo(3) } } });
  await db().job.deleteMany({ where: { status: "FAILED", finishedAt: { lt: daysAgo(30) } } });
  await db().inboundEvent.deleteMany({ where: { processedAt: { not: null }, receivedAt: { lt: daysAgo(14) } } });
  await cleanUpFiles();
}
