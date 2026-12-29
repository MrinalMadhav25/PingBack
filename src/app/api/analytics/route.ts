import { z } from "zod";
import { RANGES } from "@/lib/analytics";
import { adminRoute, ok } from "@/lib/api";
import { requireAccount } from "@/lib/services/accounts";
import { getAnalytics } from "@/lib/services/analytics";

const daysInput = z.coerce.number().pipe(z.literal(RANGES));

export const GET = adminRoute(async (request) => {
  const days = daysInput.parse(new URL(request.url).searchParams.get("days") ?? 30);
  return ok(await getAnalytics((await requireAccount()).id, days));
});
