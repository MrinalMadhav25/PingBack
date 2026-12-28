import { adminRoute, ok } from "@/lib/api";
import { checkAccess, requireAccount } from "@/lib/services/accounts";

export const POST = adminRoute(async () => ok(await checkAccess(await requireAccount())));
