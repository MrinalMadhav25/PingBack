import { adminRoute, ok } from "@/lib/api";
import { getOverview } from "@/lib/services/overview";

export const GET = adminRoute(async () => ok(await getOverview()));
