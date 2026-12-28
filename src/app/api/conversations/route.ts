import { adminRoute, ok } from "@/lib/api";
import { listWaitingChats } from "@/lib/services/conversations";

/** Chats that wait for a person. The inbox adds the other filters. */
export const GET = adminRoute(async () => ok(await listWaitingChats()));
