// PUBLISHES A LIVE POST. Publish one JPEG from a public URL.
// Usage: node --env-file=.env.local scripts/probe/02-publish-image.mjs <instagram-account-id> <jpeg-url> <caption>
import { call } from "./_api.mjs";

const [accountId, imageUrl, caption = ""] = process.argv.slice(2);
if (!/^\d+$/.test(accountId ?? "") || !/^https:\/\//.test(imageUrl ?? "")) {
  console.error("Usage: 02-publish-image.mjs <instagram-account-id> <https-jpeg-url> <caption>");
  process.exit(1);
}

const file = await fetch(imageUrl, { method: "HEAD" });
const type = file.headers.get("content-type") ?? "";
console.log(`image check: status ${file.status}, type ${type}`);
if (!file.ok || !type.startsWith("image/jpeg")) {
  console.error("Stopped: the URL must be public and serve a JPEG.");
  process.exit(1);
}

const container = await call("Create container", `${accountId}/media`, {
  method: "POST",
  params: { image_url: imageUrl, caption },
});
if (!container.ok) process.exit(1);

let status = "";
for (let attempt = 0; attempt < 10 && status !== "FINISHED"; attempt++) {
  if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 3000));
  const check = await call("Container status", container.body.id, {
    params: { fields: "status_code,status" },
  });
  status = check.body?.status_code ?? "";
  if (["ERROR", "EXPIRED"].includes(status)) process.exit(1);
}
if (status !== "FINISHED") {
  console.error("Stopped: the container was not ready in time. Nothing was published.");
  process.exit(1);
}

const post = await call("Publish", `${accountId}/media_publish`, {
  method: "POST",
  params: { creation_id: container.body.id },
});
if (post.ok) await call("Post", post.body.id, { params: { fields: "id,permalink,media_type" } });
