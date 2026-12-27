import { redactPayload } from "@/lib/instagram/redact";
import { isValidSignature, isValidVerifyToken } from "@/lib/instagram/signature";

// Phase 0B: proves which events Meta delivers. It only logs their structure.
// Phase 2 saves each event and queues the work.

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
  return new Response("EVENT_RECEIVED");
}
