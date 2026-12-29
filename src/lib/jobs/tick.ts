import "server-only";
import { db } from "@/lib/db";
import { recoverStaleJobs } from "@/lib/jobs/claim";
import { REPLY_LOOK_AHEAD_MS, runJobs } from "@/lib/jobs/runner";
import { queueDailyJobs } from "@/lib/services/daily";
import { queueDuePolls } from "@/lib/services/polling";
import { queueDuePosts } from "@/lib/services/publishing";

const KICK_GAP_MS = 15_000;

/** Records that a tick started. Settings shows this time. */
export async function markTickStarted(): Promise<void> {
  const lastTickAt = new Date();
  await db().systemState.upsert({ where: { id: 1 }, create: { id: 1, lastTickAt }, update: { lastTickAt } });
}

/** For the dashboard kick: true for one caller only, and only if no tick began recently. */
export async function tryStartKick(): Promise<boolean> {
  const now = new Date();
  await db().systemState.createMany({ data: { id: 1 }, skipDuplicates: true });
  const { count } = await db().systemState.updateMany({
    where: {
      id: 1,
      OR: [{ lastTickAt: null }, { lastTickAt: { lt: new Date(now.getTime() - KICK_GAP_MS) } }],
    },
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
    lastError = (error instanceof Error ? error.message : "Unknown error").slice(0, 500);
    console.error("tick: failed", lastError);
  }
  await db().systemState.update({
    where: { id: 1 },
    data: { lastTickMs: Date.now() - startedAt, lastError },
  });
}
