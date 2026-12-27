// POSTS A LIVE COMMENT. Add a top-level comment to one of our own posts.
// Usage: node --env-file=.env.local scripts/probe/10-comment-on-post.mjs <media-id> <text>
import { call } from "./_api.mjs";

const [mediaId, text] = process.argv.slice(2);
if (!/^\d+$/.test(mediaId ?? "") || !text) {
  console.error("Usage: 10-comment-on-post.mjs <media-id> <text>");
  process.exit(1);
}
await call("Comment on post", `${mediaId}/comments`, { method: "POST", params: { message: text } });
