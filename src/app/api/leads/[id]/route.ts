import { adminRoute, ok, readJson } from "@/lib/api";
import { requireAccount } from "@/lib/services/accounts";
import { getLead, leadPatch, updateLead } from "@/lib/services/leads-admin";

type Context = { params: Promise<{ id: string }> };

export const GET = adminRoute<Context>(async (_request, { params }) =>
  ok(await getLead((await requireAccount()).id, (await params).id)),
);

export const PATCH = adminRoute<Context>(async (request, { params }) => {
  const patch = await readJson(request, leadPatch);
  return ok(await updateLead(await requireAccount(), (await params).id, patch));
});
