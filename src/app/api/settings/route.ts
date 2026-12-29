import { adminRoute, ok, readJson } from "@/lib/api";
import { getSettings, settingsPatch, updateSettings } from "@/lib/services/settings";

export const GET = adminRoute(async () => ok(await getSettings()));

export const PATCH = adminRoute(async (request) => {
  await updateSettings(await readJson(request, settingsPatch));
  return ok(await getSettings());
});
