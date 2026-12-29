import { z } from "zod";
import { adminRoute, ok } from "@/lib/api";
import { requireAccount } from "@/lib/services/accounts";
import { CHAT_FILTERS, listChats } from "@/lib/services/inbox";

const query = z.object({ filter: z.enum(CHAT_FILTERS).default("all"), q: z.string().trim().max(100).default("") });

export const GET = adminRoute(async (request) => {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  return ok(await listChats(await requireAccount(), query.parse(params)));
});
