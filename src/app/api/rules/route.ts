import { adminRoute, ok, readJson } from "@/lib/api";
import { ruleInput } from "@/lib/rule-input";
import { createRule, listRules } from "@/lib/services/rules";

export const GET = adminRoute(async () => ok(await listRules()));

export const POST = adminRoute(async (request) => ok(await createRule(await readJson(request, ruleInput)), 201));
