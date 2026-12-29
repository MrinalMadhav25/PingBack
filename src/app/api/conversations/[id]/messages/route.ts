import { z } from "zod";
import { adminRoute, ok, readJson } from "@/lib/api";
import { requireAccount } from "@/lib/services/accounts";
import { sendManualReply } from "@/lib/services/inbox";

export const maxDuration = 60;

type Context = { params: Promise<{ id: string }> };

const input = z.object({ text: z.string().trim().min(1, "Write a message.").max(2000), clientId: z.uuid() });

export const POST = adminRoute<Context>(async (request, { params }) => {
  const reply = await readJson(request, input);
  const account = await requireAccount();
  return ok({ message: await sendManualReply(account.id, (await params).id, reply) });
});
