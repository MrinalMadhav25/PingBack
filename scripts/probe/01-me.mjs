// Read-only check of the token and the business account.
// Usage: node --env-file=.env.local scripts/probe/01-me.mjs <instagram-account-id>
import { call } from "./_api.mjs";

const accountId = process.argv[2];
if (!/^\d+$/.test(accountId ?? "")) {
  console.error("Usage: node --env-file=.env.local scripts/probe/01-me.mjs <instagram-account-id>");
  process.exit(1);
}
await call("Token owner", "me", { params: { fields: "id,name" } });
await call("Permissions", "me/permissions");
await call("Instagram account", accountId, {
  params: { fields: "id,username,followers_count,media_count" },
});
await call("Recent posts", `${accountId}/media`, {
  params: { fields: "id,media_type,comments_count,timestamp", limit: "3" },
});
