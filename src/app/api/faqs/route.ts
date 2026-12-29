import { adminRoute, ok, readJson } from "@/lib/api";
import { faqInput } from "@/lib/faq-input";
import { createFaq, listFaqs } from "@/lib/services/faqs";

export const GET = adminRoute(async () => ok(await listFaqs()));

export const POST = adminRoute(async (request) => ok(await createFaq(await readJson(request, faqInput)), 201));
