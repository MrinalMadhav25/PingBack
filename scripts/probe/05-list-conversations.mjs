// Read-only: list recent Instagram chats with their latest messages.
// Usage: node --env-file=.env.local scripts/probe/05-list-conversations.mjs <instagram-account-id>
import { call } from "./_api.mjs";

const accountId = process.argv[2];
if (!/^\d+$/.test(accountId ?? "")) {
  console.error("Usage: node --env-file=.env.local scripts/probe/05-list-conversations.mjs <instagram-account-id>");
  process.exit(1);
}
await call("Conversations", `${accountId}/conversations`, {
  params: {
    platform: "instagram",
    fields: "id,updated_time,participants,messages.limit(3){id,created_time,from,to,message}",
    limit: "3",
  },
});
