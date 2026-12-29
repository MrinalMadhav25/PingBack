import { after } from "next/server";
import { adminRoute, ok, readJson } from "@/lib/api";
import { runTick } from "@/lib/jobs/tick";
import { newPostInput } from "@/lib/post-rules";
import { requireAccount } from "@/lib/services/accounts";
import { createPost, listPosts } from "@/lib/services/posts";

export const maxDuration = 60;

export const GET = adminRoute(async () => ok(await listPosts((await requireAccount()).id)));

export const POST = adminRoute(async (request) => {
  const input = await readJson(request, newPostInput);
  const post = await createPost((await requireAccount()).id, input);
  if (input.action === "publish") after(runTick);
  return ok(post, 201);
});
