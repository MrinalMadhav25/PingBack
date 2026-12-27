// SENDS A LIVE MESSAGE. Reply to a comment, publicly or by private DM.
// Usage: node --env-file=.env.local scripts/probe/04-reply-comment.mjs <instagram-account-id> <comment-id> <public|private> <text>
import { call } from "./_api.mjs";

const [accountId, commentId, kind, text] = process.argv.slice(2);
const validIds = [accountId, commentId].every((id) => /^\d+$/.test(id ?? ""));
if (!validIds || !["public", "private"].includes(kind) || !text) {
  console.error("Usage: 04-reply-comment.mjs <instagram-account-id> <comment-id> <public|private> <text>");
  process.exit(1);
}
if (kind === "public") {
  await call("Public reply", `${commentId}/replies`, { method: "POST", params: { message: text } });
} else {
  await call("Private reply", `${accountId}/messages`, {
    method: "POST",
    params: { recipient: { comment_id: commentId }, message: { text } },
  });
}
