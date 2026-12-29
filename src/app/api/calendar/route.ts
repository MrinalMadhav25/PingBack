import { adminRoute, ok } from "@/lib/api";
import { monthInput } from "@/lib/calendar";
import { requireAccount } from "@/lib/services/accounts";
import { getCalendar } from "@/lib/services/calendar";

export const GET = adminRoute(async (request) => {
  const month = monthInput.parse(new URL(request.url).searchParams.get("month"));
  return ok(await getCalendar((await requireAccount()).id, month));
});
