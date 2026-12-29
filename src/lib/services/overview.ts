import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { llmStatus } from "@/lib/llm/client";
import { listChats } from "@/lib/services/inbox";
import { showsInterest } from "@/lib/services/leads";
import { listLeads } from "@/lib/services/leads-admin";

const TICK_LATE_MS = 7 * 60_000;
const TOKEN_WARNING_DAYS = 10;
const DAY_MS = 86_400_000;
const WAITING_SHOWN = 5;
const UPCOMING_SHOWN = 3;
const LEADS_SHOWN = 5;

/** A block has its own warning, so its many failed checks are not listed. */
export const visibleFailedJobs: Prisma.JobWhereInput = {
  status: "FAILED",
  OR: [{ lastError: null }, { lastError: { not: "API access blocked." } }],
};

export type Warning = { code: string; message: string; href: string };

/** The numbers, warnings, and short lists on the home page. */
export async function getOverview() {
  const [account, state] = await Promise.all([
    db().instagramAccount.findFirst(),
    db().systemState.findUnique({ where: { id: 1 } }),
  ]);
  const accountId = account?.id ?? "";
  const lead = { contact: { accountId } };
  const [chats, waitingChats, leads, qualifiedLeads, commentsHandled, failedReplies, failedJobs, upcomingPosts, failedPosts] = await Promise.all([
    db().conversation.count({ where: lead }),
    db().conversation.count({ where: { ...lead, needsAttention: true } }),
    db().lead.count({ where: { ...lead, ...showsInterest } }),
    db().lead.count({ where: { ...lead, qualifiedAt: { not: null } } }),
    db().commentEvent.count({ where: { accountId, outcome: "MATCHED" } }),
    db().commentEvent.count({
      where: {
        accountId,
        commentedAt: { gte: new Date(Date.now() - 7 * DAY_MS) },
        OR: [{ publicReplyStatus: "FAILED" }, { dmStatus: "FAILED" }],
      },
    }),
    db().job.count({ where: visibleFailedJobs }),
    db().scheduledPost.count({ where: { accountId, status: "SCHEDULED" } }),
    db().scheduledPost.count({ where: { accountId, status: "FAILED" } }),
  ]);

  const [waiting, upcoming, latestLeads] = await Promise.all([
    account ? listChats(account, { filter: "attention", q: "", take: WAITING_SHOWN }) : { items: [] },
    db().scheduledPost.findMany({
      where: { accountId, status: "SCHEDULED" },
      orderBy: { scheduledAt: "asc" },
      take: UPCOMING_SHOWN,
      select: { id: true, type: true, scheduledAt: true, caption: true },
    }),
    listLeads(accountId, { q: "", limit: LEADS_SHOWN }),
  ]);

  const warnings: Warning[] = [];
  const warn = (code: string, message: string, page: string) =>
    warnings.push({ code, message, href: `/dashboard/${page}` });
  if (!account) warn("NOT_CONNECTED", "Connect your Instagram account to start.", "settings");
  else {
    if (account.status === "DISCONNECTED") warn("BLOCKED", "Meta has blocked this app from using Instagram.", "settings");
    if (account.status === "TOKEN_INVALID") warn("TOKEN_INVALID", "Instagram no longer accepts the access token.", "settings");
    if (account.status === "CONNECTED" && account.tokenCheckError) {
      warn("CHECK_FAILED", "The last check of the Instagram connection failed.", "settings");
    }
    const daysLeft = account.tokenExpiresAt && Math.floor((account.tokenExpiresAt.getTime() - Date.now()) / DAY_MS);
    if (daysLeft !== null && daysLeft < TOKEN_WARNING_DAYS) {
      warn("TOKEN_EXPIRES", `The access token expires in ${Math.max(daysLeft, 0)} days. Paste a new one.`, "settings");
    }
    if (!llmStatus().ready) warn("AI_NOT_READY", "The AI is not set up, so DMs get no automatic replies.", "settings");
    else if (!account.aiRepliesSince) warn("AI_OFF", "AI replies to DMs are off.", "settings");
  }
  if (!state?.lastTickAt || Date.now() - state.lastTickAt.getTime() > TICK_LATE_MS) {
    warn("TICK_LATE", "The background timer has stopped. PingBack works only while the dashboard is open.", "settings");
  }
  if (failedPosts > 0) warn("FAILED_POSTS", `Posts that were not published: ${failedPosts}.`, "posts");
  if (failedReplies > 0) warn("FAILED_REPLIES", `Comment replies failed this week: ${failedReplies}.`, "activity");
  if (failedJobs > 0) warn("FAILED_JOBS", `Failed background jobs: ${failedJobs}.`, "settings");

  return {
    chats,
    waitingChats,
    leads,
    qualifiedLeads,
    commentsHandled,
    upcomingPosts,
    warnings,
    waiting: waiting.items,
    upcoming,
    latestLeads: latestLeads.items,
  };
}
export type Overview = Awaited<ReturnType<typeof getOverview>>;
