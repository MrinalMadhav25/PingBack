import "server-only";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/api-error";
import { llmStatus } from "@/lib/llm/client";
import { alertsReady } from "@/lib/services/alerts";
import { requireAccount } from "@/lib/services/accounts";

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
        aiRepliesSince: true,
        alertsEnabled: true,
      },
    }),
    db().systemState.findUnique({ where: { id: 1 } }),
    db().job.findMany({
      // A block has its own warning, so its many failed checks are not listed.
      where: { status: "FAILED", OR: [{ lastError: null }, { lastError: { not: "API access blocked." } }] },
      orderBy: { finishedAt: "desc" },
      take: 20,
      select: { id: true, type: true, attempts: true, lastError: true, finishedAt: true },
    }),
  ]);
  return {
    mode: env().INSTAGRAM_MODE,
    llm: llmStatus(),
    alertsReady: alertsReady(),
    account,
    lastTickAt: state?.lastTickAt ?? null,
    lastTickError: state?.lastError ?? null,
    failedJobs,
  };
}

export type SettingsPatch = { botEnabled?: boolean; aiReplies?: boolean; alertsEnabled?: boolean };

/** After either bot switch is turned on, only new messages are answered. */
export async function updateSettings(patch: SettingsPatch): Promise<void> {
  const account = await requireAccount();
  const now = new Date();
  if (patch.aiReplies && !llmStatus().ready) {
    throw new ApiError("CONFLICT", "The AI is not set up. Add LLM_PROVIDER, GEMINI_API_KEY, and GEMINI_MODEL first.");
  }
  if (patch.alertsEnabled !== undefined) {
    await db().instagramAccount.update({ where: { id: account.id }, data: { alertsEnabled: patch.alertsEnabled } });
  }
  if (patch.botEnabled !== undefined && patch.botEnabled !== account.botEnabled) {
    await db().instagramAccount.update({
      where: { id: account.id },
      data: {
        botEnabled: patch.botEnabled,
        botDisabledAt: patch.botEnabled ? null : now,
        // Messages that came during the pause stay unanswered (A6).
        ...(patch.botEnabled && account.aiRepliesSince && { aiRepliesSince: now }),
      },
    });
  }
  if (patch.aiReplies !== undefined && patch.aiReplies !== (account.aiRepliesSince !== null)) {
    await db().instagramAccount.update({
      where: { id: account.id },
      data: { aiRepliesSince: patch.aiReplies ? now : null },
    });
  }
}

export type Settings = Awaited<ReturnType<typeof getSettings>>;
