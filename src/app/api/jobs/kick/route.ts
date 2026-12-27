import { after } from "next/server";
import { adminRoute, ok } from "@/lib/api";
import { runTick, tryStartKick } from "@/lib/jobs/tick";

export const maxDuration = 60;

/** An open dashboard calls this, so work continues even if the cron stops. */
export const POST = adminRoute(async () => {
  const started = await tryStartKick();
  if (started) after(runTick);
  return ok({ started });
});
