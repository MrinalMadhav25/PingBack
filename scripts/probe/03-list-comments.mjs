// Read-only: list comments on one post.
// Usage: node --env-file=.env.local scripts/probe/03-list-comments.mjs <media-id>
import { call } from "./_api.mjs";

const mediaId = process.argv[2];
if (!/^\d+$/.test(mediaId ?? "")) {
  console.error("Usage: node --env-file=.env.local scripts/probe/03-list-comments.mjs <media-id>");
  process.exit(1);
}
await call("Comments", `${mediaId}/comments`, {
  params: { fields: "id,text,timestamp,username,from,parent_id" },
});
