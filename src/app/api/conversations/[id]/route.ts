import { z } from "zod";
import { adminRoute, ok, readJson } from "@/lib/api";
import { requireAccount } from "@/lib/services/accounts";
import { resumeChat } from "@/lib/services/conversations";

type Context = { params: Promise<{ id: string }> };

const patch = z.object({ botPaused: z.literal(false) });

export const PATCH = adminRoute<Context>(async (request, { params }) => {
  await readJson(request, patch);
  await resumeChat((await requireAccount()).id, (await params).id);
  return ok({ resumed: true });
});
