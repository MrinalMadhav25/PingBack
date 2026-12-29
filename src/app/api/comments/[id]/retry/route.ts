import { after } from "next/server";
import { z } from "zod";
import { adminRoute, ok, readJson } from "@/lib/api";
import { runTick } from "@/lib/jobs/tick";
import { requireAccount } from "@/lib/services/accounts";
import { retryCommentReply } from "@/lib/services/retry";

export const maxDuration = 60;

type Context = { params: Promise<{ id: string }> };

const input = z.object({ target: z.enum(["public", "dm"]) });

export const POST = adminRoute<Context>(async (request, { params }) => {
  const { target } = await readJson(request, input);
  await retryCommentReply(await requireAccount(), (await params).id, target);
  after(runTick);
  return ok({ queued: true });
});
