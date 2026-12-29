import { adminRoute, ok } from "@/lib/api";
import { requireAccount } from "@/lib/services/accounts";
import { leadQuery, listLeads } from "@/lib/services/leads-admin";

export const GET = adminRoute(async (request) => {
  const query = leadQuery.parse(Object.fromEntries(new URL(request.url).searchParams));
  return ok(await listLeads((await requireAccount()).id, query));
});
