import { after } from "next/server";
import { adminRoute, ok } from "@/lib/api";
import { runTick } from "@/lib/jobs/tick";
import { retryJob } from "@/lib/services/retry";

export const maxDuration = 60;

type Context = { params: Promise<{ id: string }> };

export const POST = adminRoute<Context>(async (_request, { params }) => {
  await retryJob((await params).id);
  after(runTick);
  return ok({ queued: true });
});
