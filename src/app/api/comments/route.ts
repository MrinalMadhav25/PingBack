import { z } from "zod";
import { adminRoute, ok } from "@/lib/api";
import { ACTIVITY_FILTERS, listActivity } from "@/lib/services/activity";

const query = z.object({
  filter: z.enum(ACTIVITY_FILTERS).default("all"),
  ruleId: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const GET = adminRoute(async (request) =>
  ok(await listActivity(query.parse(Object.fromEntries(new URL(request.url).searchParams)))),
);
