// PUBLISHES LIVE CONTENT. Publish a Reel, a story, or an image carousel from public URLs.
// Usage: node --env-file=.env.local scripts/probe/08-publish-other.mjs <instagram-account-id> <reel|story|carousel> <url> [more-urls]
import { call } from "./_api.mjs";

const [accountId, kind, ...urls] = process.argv.slice(2);
const validCount = kind === "carousel" ? urls.length >= 2 && urls.length <= 10 : urls.length === 1;
if (
  !/^\d+$/.test(accountId ?? "") ||
  !["reel", "story", "carousel"].includes(kind) ||
  !validCount ||
  !urls.every((url) => url.startsWith("https://"))
) {
  console.error("Usage: 08-publish-other.mjs <instagram-account-id> <reel|story|carousel> <url> [more-urls]");
  process.exit(1);
}

const caption = "PingBack test post for Sugarloom Bakes, a fictional demo bakery.";

async function mediaType(url) {
  const res = await fetch(url, { method: "HEAD" });
  const type = res.headers.get("content-type") ?? "";
  console.log(`media check: status ${res.status}, type ${type}`);
  if (res.ok && type.startsWith("image/jpeg")) return "image";
  if (res.ok && ["video/mp4", "video/quicktime"].includes(type)) return "video";
  console.error("Stopped: each URL must be public and serve a JPEG, MP4, or MOV.");
  process.exit(1);
}

async function create(label, params) {
  const { ok, body } = await call(label, `${accountId}/media`, { method: "POST", params });
  if (!ok) process.exit(1);
  return body.id;
}

async function waitUntilReady(id) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const { body } = await call("Container status", id, { params: { fields: "status_code,status" } });
    if (body?.status_code === "FINISHED") return;
    if (["ERROR", "EXPIRED"].includes(body?.status_code)) process.exit(1);
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
  console.error("Stopped: the container was not ready in time. Nothing was published.");
  process.exit(1);
}

const types = await Promise.all(urls.map(mediaType));
if (kind === "reel" && types[0] !== "video") {
  console.error("Stopped: a Reel needs a video.");
  process.exit(1);
}
if (kind === "carousel" && types.includes("video")) {
  console.error("Stopped: this test supports image carousels only.");
  process.exit(1);
}

let containerId;
if (kind === "reel") {
  containerId = await create("Create Reel", { media_type: "REELS", video_url: urls[0], caption });
} else if (kind === "story") {
  const media = types[0] === "video" ? { video_url: urls[0] } : { image_url: urls[0] };
  containerId = await create("Create story", { media_type: "STORIES", ...media });
} else {
  const children = [];
  for (const url of urls) {
    children.push(await create("Create item", { image_url: url, is_carousel_item: true }));
  }
  for (const id of children) await waitUntilReady(id);
  containerId = await create("Create carousel", {
    media_type: "CAROUSEL",
    children: children.join(","),
    caption,
  });
}

await waitUntilReady(containerId);
const post = await call("Publish", `${accountId}/media_publish`, {
  method: "POST",
  params: { creation_id: containerId },
});
if (post.ok) await call("Post", post.body.id, { params: { fields: "id,permalink,media_type" } });
