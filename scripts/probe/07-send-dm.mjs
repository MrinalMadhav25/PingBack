// SENDS A LIVE MESSAGE. Send a DM to someone who messaged in the last 24 hours.
// Usage: node --env-file=.env.local scripts/probe/07-send-dm.mjs <instagram-account-id> <recipient-id> <text>
import { call } from "./_api.mjs";

const [accountId, recipientId, text] = process.argv.slice(2);
if (![accountId, recipientId].every((id) => /^\d+$/.test(id ?? "")) || !text) {
  console.error("Usage: 07-send-dm.mjs <instagram-account-id> <recipient-id> <text>");
  process.exit(1);
}
await call("Send DM", `${accountId}/messages`, {
  method: "POST",
  params: { recipient: { id: recipientId }, message: { text } },
});
