import { adminRoute, ok, readJson } from "@/lib/api";
import { rulePatch } from "@/lib/rule-input";
import { deleteRule, updateRule } from "@/lib/services/rules";

type Context = { params: Promise<{ id: string }> };

export const PATCH = adminRoute<Context>(async (request, { params }) => {
  const { id } = await params;
  return ok(await updateRule(id, await readJson(request, rulePatch)));
});

export const DELETE = adminRoute<Context>(async (_request, { params }) => {
  await deleteRule((await params).id);
  return ok({ deleted: true });
});
