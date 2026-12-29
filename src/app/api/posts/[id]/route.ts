import { after } from "next/server";
import { adminRoute, ok, readJson } from "@/lib/api";
import { runTick } from "@/lib/jobs/tick";
import { postInput } from "@/lib/post-rules";
import { requireAccount } from "@/lib/services/accounts";
import { deletePost, getPost, updatePost } from "@/lib/services/posts";

export const maxDuration = 60;

type Context = { params: Promise<{ id: string }> };

export const GET = adminRoute<Context>(async (_request, { params }) =>
  ok(await getPost((await requireAccount()).id, (await params).id)),
);

export const PATCH = adminRoute<Context>(async (request, { params }) => {
  const input = await readJson(request, postInput);
  const post = await updatePost((await requireAccount()).id, (await params).id, input);
  if (input.action === "publish") after(runTick);
  return ok(post);
});

export const DELETE = adminRoute<Context>(async (_request, { params }) => {
  await deletePost((await requireAccount()).id, (await params).id);
  return ok({ deleted: true });
});
