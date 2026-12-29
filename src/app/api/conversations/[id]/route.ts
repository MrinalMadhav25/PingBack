import { z } from "zod";
import { adminRoute, ok, readJson } from "@/lib/api";
import { requireAccount } from "@/lib/services/accounts";
import { clearAttention, getChat, markRead, pauseChat, resumeChat } from "@/lib/services/inbox";

type Context = { params: Promise<{ id: string }> };

const patch = z.object({
  botPaused: z.boolean().optional(),
  markRead: z.literal(true).optional(),
  needsAttention: z.literal(false).optional(),
});

export const GET = adminRoute<Context>(async (_request, { params }) =>
  ok(await getChat(await requireAccount(), (await params).id)),
);

export const PATCH = adminRoute<Context>(async (request, { params }) => {
  const change = await readJson(request, patch);
  const [{ id }, account] = await Promise.all([params, requireAccount()]);
  if (change.botPaused === true) await pauseChat(account.id, id);
  if (change.botPaused === false) await resumeChat(account.id, id);
  if (change.markRead) await markRead(account.id, id);
  if (change.needsAttention === false) await clearAttention(account.id, id);
  return ok({ updated: true });
});
