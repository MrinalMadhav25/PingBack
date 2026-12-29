import { after } from "next/server";
import { adminRoute, ok } from "@/lib/api";
import { runTick } from "@/lib/jobs/tick";
import { requireAccount } from "@/lib/services/accounts";
import { retryFirstComment } from "@/lib/services/posts";

export const maxDuration = 60;

type Context = { params: Promise<{ id: string }> };

export const POST = adminRoute<Context>(async (_request, { params }) => {
  const post = await retryFirstComment((await requireAccount()).id, (await params).id);
  after(runTick);
  return ok(post);
});
