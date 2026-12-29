import { z } from "zod";
import { adminRoute, ok, readJson } from "@/lib/api";
import { getSettings, updateSettings } from "@/lib/services/settings";

const patch = z.object({
  botEnabled: z.boolean().optional(),
  aiReplies: z.boolean().optional(),
  alertsEnabled: z.boolean().optional(),
});

export const GET = adminRoute(async () => ok(await getSettings()));

export const PATCH = adminRoute(async (request) => {
  await updateSettings(await readJson(request, patch));
  return ok(await getSettings());
});
