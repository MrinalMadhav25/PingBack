import { adminRoute, ok } from "@/lib/api";
import { requireAccount } from "@/lib/services/accounts";
import { deleteContact } from "@/lib/services/leads-admin";

type Context = { params: Promise<{ id: string }> };

export const DELETE = adminRoute<Context>(async (_request, { params }) => {
  await deleteContact((await requireAccount()).id, (await params).id);
  return ok({ deleted: true });
});
