import "server-only";
import { db } from "@/lib/db";
import { errorText } from "@/lib/error-text";
import { recoverStaleJobs } from "@/lib/jobs/claim";
import { REPLY_LOOK_AHEAD_MS, runJobs } from "@/lib/jobs/runner";
import { queueDailyJobs } from "@/lib/services/daily";
import { queueDuePolls } from "@/lib/services/polling";
import { queueDuePosts } from "@/lib/services/publishing";

const KICK_GAP_MS = 15_000;
/** Rows of SystemState. The dashboard has its own, or an open tab would hide that the cron stopped. */
const CRON_ROW = 1;
const KICK_ROW = 2;

/** Records that the cron started a tick. Settings shows this time and warns when it is old. */
export async function markTickStarted(): Promise<void> {
  const lastTickAt = new Date();
  await db().systemState.upsert({ where: { id: CRON_ROW }, create: { id: CRON_ROW, lastTickAt }, update: { lastTickAt } });
}

/** For the dashboard kick: true for one caller only, and only if no tick began recently. */
export async function tryStartKick(): Promise<boolean> {
  const now = new Date();
  const recent = new Date(now.getTime() - KICK_GAP_MS);
  await db().systemState.createMany({ data: [{ id: CRON_ROW }, { id: KICK_ROW }], skipDuplicates: true });
  if ((await db().systemState.count({ where: { id: CRON_ROW, lastTickAt: { gte: recent } } })) > 0) return false;
  const { count } = await db().systemState.updateMany({
    where: { id: KICK_ROW, OR: [{ lastTickAt: null }, { lastTickAt: { lt: recent } }] },
    data: { lastTickAt: now },
  });
  return count === 1;
}

/** The work of a tick. */
export async function runTick(): Promise<void> {
  const startedAt = Date.now();
  let lastError: string | null = null;
  try {
    await recoverStaleJobs();
    await queueDuePosts();
    await queueDuePolls();
    await queueDailyJobs();
    await runJobs({ lookAheadMs: REPLY_LOOK_AHEAD_MS });
  } catch (error) {
    lastError = errorText(error);
    console.error("tick: failed", lastError);
  }
  await db().systemState.update({
    where: { id: CRON_ROW },
    data: { lastTickMs: Date.now() - startedAt, lastError },
  });
}
