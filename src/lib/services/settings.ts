import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/api-error";
import { llmStatus } from "@/lib/llm/client";
import { alertsReady } from "@/lib/services/alerts";
import { requireAccount } from "@/lib/services/accounts";
import { visibleFailedJobs } from "@/lib/services/overview";

/** Everything the Settings page shows. The token itself is never selected. */
export async function getSettings() {
  const [account, state, failedJobs, waitingChats] = await Promise.all([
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
        commentPollEnabled: true,
        commentPollSeconds: true,
        dmPollEnabled: true,
        dmPollSeconds: true,
      },
    }),
    db().systemState.findUnique({ where: { id: 1 } }),
    db().job.findMany({
      where: visibleFailedJobs,
      orderBy: { finishedAt: "desc" },
      take: 20,
      select: { id: true, type: true, attempts: true, lastError: true, finishedAt: true },
    }),
    db().conversation.count({ where: { needsAttention: true } }),
  ]);
  return {
    mode: env().INSTAGRAM_MODE,
    llm: llmStatus(),
    alertsReady: alertsReady(),
    account,
    lastTickAt: state?.lastTickAt ?? null,
    lastTickError: state?.lastError ?? null,
    failedJobs,
    /** For the number beside Inbox in the menu. */
    waitingChats,
  };
}

const seconds = z.number().int().min(30).max(3600).optional();
export const settingsPatch = z.object({
  botEnabled: z.boolean().optional(),
  aiReplies: z.boolean().optional(),
  alertsEnabled: z.boolean().optional(),
  commentPollEnabled: z.boolean().optional(),
  commentPollSeconds: seconds,
  dmPollEnabled: z.boolean().optional(),
  dmPollSeconds: seconds,
});
type SettingsPatch = z.infer<typeof settingsPatch>;

/** After either bot switch is turned on, only new messages are answered. */
export async function updateSettings(patch: SettingsPatch): Promise<void> {
  const account = await requireAccount();
  const now = new Date();
  if (patch.aiReplies && !llmStatus().ready) {
    throw new ApiError("CONFLICT", "The AI is not set up. Add LLM_PROVIDER, GEMINI_API_KEY, and GEMINI_MODEL first.");
  }
  const { alertsEnabled, commentPollEnabled, commentPollSeconds, dmPollEnabled, dmPollSeconds } = patch;
  await db().instagramAccount.update({
    where: { id: account.id },
    data: {
      alertsEnabled,
      commentPollEnabled,
      commentPollSeconds,
      dmPollEnabled,
      dmPollSeconds,
      // A new interval starts now, not after the old one ends.
      ...((commentPollEnabled || commentPollSeconds) && { nextCommentPollAt: now }),
      ...((dmPollEnabled || dmPollSeconds) && { nextDmPollAt: now }),
    },
  });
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
