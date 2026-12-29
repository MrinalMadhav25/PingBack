import "server-only";
import { z } from "zod";
import { pauseLabels, postTypeLabels } from "@/config/labels";
import type { Job, Prisma, ScheduledPost } from "@/generated/prisma/client";
import { PauseReason } from "@/generated/prisma/enums";
import { ApiError } from "@/lib/api-error";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { enqueue } from "@/lib/jobs/enqueue";
import { PermanentJobError } from "@/lib/jobs/types";

const TIMEOUT_MS = 10_000;
/** Resend's shared sender. It delivers only to the email of the Resend account. */
const FROM = "PingBack <onboarding@resend.dev>";

const alertSchema = z.discriminatedUnion("event", [
  z.object({ event: z.literal("handover"), contactId: z.string(), reason: z.enum(PauseReason) }),
  z.object({ event: z.literal("qualified"), contactId: z.string() }),
  z.object({ event: z.literal("token"), accountId: z.string(), problem: z.enum(["invalid", "blocked"]) }),
  z.object({ event: z.literal("post"), postId: z.string() }),
]);
type Alert = z.infer<typeof alertSchema>;
type Email = { subject: string; text: string };

function config(): { key: string; to: string } | null {
  const { RESEND_API_KEY: key, ALERT_EMAIL_TO: to } = process.env;
  return key && to ? { key, to } : null;
}
export const alertsReady = () => config() !== null;

/** Saved together with the change it reports, so each event gives exactly one email. */
export async function queueAlert(tx: Prisma.TransactionClient, alert: Alert, uniqueKey: string): Promise<void> {
  if (!alertsReady()) return;
  await enqueue({ type: "alert.send", payload: alert, dedupeKey: `alert:${alert.event}:${uniqueKey}`, priority: 150 }, tx);
}

export async function sendAlert(job: Pick<Job, "payload" | "dedupeKey" | "id">): Promise<void> {
  const alert = alertSchema.parse(job.payload);
  const key = job.dedupeKey ?? job.id;
  if (alert.event === "token") {
    const account = await db().instagramAccount.findUnique({ where: { id: alert.accountId } });
    if (account?.alertsEnabled && alertsReady()) await sendEmail(writeTokenEmail(alert.problem), key);
    return;
  }
  if (alert.event === "post") {
    const post = await db().scheduledPost.findUnique({
      where: { id: alert.postId },
      select: { type: true, status: true, error: true, account: { select: { alertsEnabled: true } } },
    });
    // A retry may have worked before this email was due.
    if (post?.status === "FAILED" && post.account.alertsEnabled && alertsReady()) await sendEmail(writePostEmail(post), key);
    return;
  }
  const contact = await db().contact.findUnique({
    where: { id: alert.contactId },
    select: { username: true, account: { select: { alertsEnabled: true } }, conversation: { select: { id: true } } },
  });
  if (!contact?.account.alertsEnabled || !alertsReady()) return;
  await sendEmail(writeEmail(alert, contact.username, contact.conversation?.id), key);
}

/** Never contains message text or a phone number, because email is less private than the dashboard. */
export function writePostEmail(post: Pick<ScheduledPost, "type" | "error">): Email {
  return {
    subject: `${postTypeLabels[post.type]} was not published`,
    text: `PingBack could not publish it.\nReason: ${post.error ?? "Unknown"}\n\nFix it and press Retry:\n${env().APP_URL}/dashboard/posts`,
  };
}

export function writeEmail(alert: Extract<Alert, { contactId: string }>, username: string | null, conversationId?: string): Email {
  const name = username ? `@${username}` : "A customer";
  const link = `${env().APP_URL}/dashboard/inbox${conversationId ? `?chat=${conversationId}` : ""}`;
  if (alert.event === "qualified") {
    return {
      subject: `New qualified lead: ${name}`,
      text: `${name} gave a name, a phone number, and a product.\n\nSee the chat and the lead:\n${link}`,
    };
  }
  return {
    subject: `${name} needs you: ${pauseLabels[alert.reason]}`,
    text: `The bot handed over the chat with ${name} and stays quiet there.\nReason: ${pauseLabels[alert.reason]}\n\nOpen the chat:\n${link}`,
  };
}

export function writeTokenEmail(problem: "invalid" | "blocked"): Email {
  const link = `${env().APP_URL}/dashboard/settings`;
  return problem === "blocked"
    ? {
        subject: "PingBack stopped: Meta blocked the app",
        text: `PingBack cannot read or send anything on Instagram.\nLook for an alert at developers.facebook.com/apps, then press Check now in Settings:\n${link}`,
      }
    : {
        subject: "PingBack stopped: a new access token is needed",
        text: `Instagram no longer accepts the access token, so PingBack cannot read or send anything.\nGenerate a new token and paste it in Settings:\n${link}`,
      };
}

export async function sendTestAlert(): Promise<void> {
  if (!alertsReady()) {
    throw new ApiError("CONFLICT", "Email alerts are not set up. Add RESEND_API_KEY and ALERT_EMAIL_TO first.");
  }
  try {
    await sendEmail(
      { subject: "PingBack test alert", text: `Email alerts work.\n\n${env().APP_URL}/dashboard/inbox` },
      `test:${crypto.randomUUID()}`,
    );
  } catch (error) {
    throw new ApiError("CONFLICT", error instanceof Error ? error.message : "The email could not be sent.");
  }
}

/** `idempotencyKey` stops a second email when a job runs again after an unclear answer. */
export async function sendEmail(email: Email, idempotencyKey: string, fetchFn: typeof fetch = fetch): Promise<void> {
  const { key, to } = config()!;
  let response: Response;
  try {
    response = await fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({ from: FROM, to: [to], ...email }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new Error("Resend did not answer.");
  }
  if (response.ok) return;

  // Resend's own message can repeat email addresses, so only its code is used.
  const code = ((await response.json().catch(() => null)) as { name?: string } | null)?.name ?? "";
  // The same alert was accepted before, with a slightly different text.
  if (code === "invalid_idempotent_request") return;
  if (code === "daily_quota_exceeded" || code === "monthly_quota_exceeded") {
    throw new PermanentJobError("Resend's free email limit is reached. This alert was not sent.");
  }
  if (response.status === 401 || code === "invalid_api_key" || code === "restricted_api_key") {
    throw new PermanentJobError("Resend did not accept RESEND_API_KEY.");
  }
  if (response.status === 403) {
    throw new PermanentJobError("Resend refused the email. ALERT_EMAIL_TO must be the email of your Resend account.");
  }
  const message = `Resend could not send the email (status ${response.status}).`;
  const mayPass = response.status === 429 || response.status === 409 || response.status >= 500;
  throw mayPass ? new Error(message) : new PermanentJobError(message);
}
