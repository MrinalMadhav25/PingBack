import { z } from "zod";
import { adminRoute, ok, readJson } from "@/lib/api";
import { connectAccount } from "@/lib/services/accounts";

const input = z.object({
  token: z.string().trim().min(1, "Paste the access token.").max(2000).regex(/^\S+$/, "A token has no spaces."),
  igUserId: z.string().regex(/^\d+$/).optional(),
});

export const POST = adminRoute(async (request) => ok(await connectAccount(await readJson(request, input))));
