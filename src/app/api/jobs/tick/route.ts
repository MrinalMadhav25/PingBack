import { after } from "next/server";
import { ApiError } from "@/lib/api-error";
import { errorResponse, ok, rethrowNextSignals } from "@/lib/api";
import { safeEqualText } from "@/lib/crypto";
import { env } from "@/lib/env";
import { markTickStarted, runTick } from "@/lib/jobs/tick";

export const maxDuration = 60;

/** Called every minute by Supabase pg_cron. */
export async function POST(request: Request) {
  try {
    const header = request.headers.get("authorization") ?? "";
    if (!safeEqualText(header, `Bearer ${env().CRON_SECRET}`)) {
      throw new ApiError("UNAUTHENTICATED", "Wrong or missing secret.");
    }
    await markTickStarted();
    after(runTick);
    return ok({ accepted: true }, 202);
  } catch (error) {
    rethrowNextSignals(error);
    return errorResponse(error);
  }
}
