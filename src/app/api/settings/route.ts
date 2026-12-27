import { adminRoute, ok } from "@/lib/api";
import { getSettings } from "@/lib/services/settings";

export const GET = adminRoute(async () => ok(await getSettings()));
