import { adminRoute, ok, readJson } from "@/lib/api";
import { faqPatch } from "@/lib/faq-input";
import { deleteFaq, updateFaq } from "@/lib/services/faqs";

type Context = { params: Promise<{ id: string }> };

export const PATCH = adminRoute<Context>(async (request, { params }) =>
  ok(await updateFaq((await params).id, await readJson(request, faqPatch))),
);

export const DELETE = adminRoute<Context>(async (_request, { params }) => {
  await deleteFaq((await params).id);
  return ok({ deleted: true });
});
