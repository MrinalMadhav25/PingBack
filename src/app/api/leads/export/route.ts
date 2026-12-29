import { adminRoute } from "@/lib/api";
import { requireAccount } from "@/lib/services/accounts";
import { exportLeads, leadQuery } from "@/lib/services/leads-admin";
import { istParts } from "@/lib/time";

export const GET = adminRoute(async (request) => {
  const query = leadQuery.parse(Object.fromEntries(new URL(request.url).searchParams));
  const csv = await exportLeads((await requireAccount()).id, query);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${istParts(new Date()).date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
