import { adminRoute, ok } from "@/lib/api";
import { requireAccount } from "@/lib/services/accounts";
import { cancelPost } from "@/lib/services/posts";

type Context = { params: Promise<{ id: string }> };

export const POST = adminRoute<Context>(async (_request, { params }) =>
  ok(await cancelPost((await requireAccount()).id, (await params).id)),
);
