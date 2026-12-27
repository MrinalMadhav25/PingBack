import { after } from "next/server";
import { normalizeWebhook } from "@/lib/instagram/normalize";
import { redactPayload } from "@/lib/instagram/redact";
import { isValidSignature, isValidVerifyToken } from "@/lib/instagram/signature";
import { runJobs } from "@/lib/jobs/runner";
import { ingestEvents } from "@/lib/services/ingest";

// Comments are saved and answered. Phase 3 adds messages, which are only logged until then.
export const maxDuration = 60;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const verifyToken = process.env.META_WEBHOOK_VERIFY_TOKEN;
  if (!verifyToken) {
    console.error("webhook: META_WEBHOOK_VERIFY_TOKEN is not set");
    return new Response("Not configured", { status: 503 });
  }

  const challenge = params.get("hub.challenge");
  const valid =
    params.get("hub.mode") === "subscribe" &&
    isValidVerifyToken(params.get("hub.verify_token"), verifyToken);
  if (!valid || !challenge) return new Response("Forbidden", { status: 403 });

  return new Response(challenge, { headers: { "Content-Type": "text/plain" } });
}

export async function POST(request: Request) {
  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret) {
    console.error("webhook: META_APP_SECRET is not set");
    return new Response("Not configured", { status: 503 });
  }

  const rawBody = Buffer.from(await request.arrayBuffer());
  if (!isValidSignature(rawBody, request.headers.get("x-hub-signature-256"), appSecret)) {
    console.warn("webhook: rejected, invalid signature");
    return new Response("Invalid signature", { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  console.log("webhook: received", JSON.stringify(redactPayload(payload)));
  try {
    const added = await ingestEvents(normalizeWebhook(payload), "WEBHOOK");
    // Meta wants a fast answer, so the work runs after it. The tick picks up anything left over.
    if (added > 0) after(() => runJobs().then(() => {}, logRunError));
  } catch (error) {
    // Not saved. An error status makes Meta deliver the event again.
    console.error("webhook: not saved", error instanceof Error ? error.message : "unknown");
    return new Response("Not saved", { status: 500 });
  }
  return new Response("EVENT_RECEIVED");
}

function logRunError(error: unknown) {
  console.error("webhook: jobs failed", error instanceof Error ? error.message : "unknown");
}
