// Read-only: accounts this token can use, and today's publishing quota.
// Usage: node --env-file=.env.local scripts/probe/09-quota.mjs <instagram-account-id>
import { call } from "./_api.mjs";

const accountId = process.argv[2];
if (!/^\d+$/.test(accountId ?? "")) {
  console.error("Usage: node --env-file=.env.local scripts/probe/09-quota.mjs <instagram-account-id>");
  process.exit(1);
}
await call("Assigned accounts", "me/assigned_instagram_accounts", { params: { fields: "id,username" } });
await call("Publishing quota", `${accountId}/content_publishing_limit`, {
  params: { fields: "config,quota_usage" },
});
await call("Webhook subscriptions", `${accountId}/subscribed_apps`);
