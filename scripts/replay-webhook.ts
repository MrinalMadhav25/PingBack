// Signs a saved payload like Meta does and posts it to a running PingBack.
// Usage: npx tsx --env-file=.env.local scripts/replay-webhook.ts <payload.json> [address]
// Needs META_APP_SECRET, the same value that the running app uses.
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

const [file, address = "http://localhost:3000"] = process.argv.slice(2);
const secret = process.env.META_APP_SECRET;
if (!file || !secret) {
  console.error("Usage: npx tsx --env-file=.env.local scripts/replay-webhook.ts <payload.json> [address]");
  if (!secret) console.error("META_APP_SECRET is not set.");
  process.exit(1);
}

async function main(body: Buffer, appSecret: string) {
  const signature = createHmac("sha256", appSecret).update(body).digest("hex");
  const response = await fetch(new URL("/api/webhooks/instagram", address), {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Hub-Signature-256": `sha256=${signature}` },
    body: new Uint8Array(body),
  });
  console.log(response.status, await response.text());
}

void main(readFileSync(file), secret);
