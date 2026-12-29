import { adminRoute, ok, readJson } from "@/lib/api";
import { captionInput } from "@/lib/caption-input";
import { suggestCaptions } from "@/lib/services/captions";
import { listEnabledFaqs } from "@/lib/services/faqs";

export const maxDuration = 60;

export const POST = adminRoute(async (request) => {
  const input = await readJson(request, captionInput);
  return ok({ options: await suggestCaptions({ input, faqs: await listEnabledFaqs() }) });
});
