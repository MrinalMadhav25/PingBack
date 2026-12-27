import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api-error";
import { db } from "@/lib/db";
import { ruleInput, type RuleInput, type RulePatch } from "@/lib/rule-input";
import { requireAccount } from "@/lib/services/accounts";

const include = { targets: { select: { mediaId: true } } } satisfies Prisma.AutomationRuleInclude;
type RuleRow = Prisma.AutomationRuleGetPayload<{ include: typeof include }>;

function toRule({ targets, ...rule }: RuleRow) {
  return {
    id: rule.id,
    name: rule.name,
    enabled: rule.enabled,
    activatedAt: rule.activatedAt,
    allMedia: rule.allMedia,
    mediaIds: targets.map((target) => target.mediaId),
    matchType: rule.matchType,
    keywords: rule.keywords,
    publicReplies: rule.publicReplies,
    dmText: rule.dmText,
    priority: rule.priority,
  };
}
export type Rule = ReturnType<typeof toRule>;

export async function listRules(): Promise<Rule[]> {
  const account = await requireAccount();
  const rows = await db().automationRule.findMany({
    where: { accountId: account.id },
    orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
    include,
  });
  return rows.map(toRule);
}

export async function createRule({ mediaIds, ...input }: RuleInput): Promise<Rule> {
  const account = await requireAccount();
  const targets = input.allMedia ? [] : await knownMedia(account.id, mediaIds);
  return toRule(
    await db().automationRule.create({
      data: {
        ...input,
        accountId: account.id,
        activatedAt: input.enabled ? new Date() : null,
        targets: { create: targets },
      },
      include,
    }),
  );
}

export async function updateRule(id: string, patch: RulePatch): Promise<Rule> {
  const account = await requireAccount();
  const row = await db().automationRule.findFirst({ where: { id, accountId: account.id }, include });
  if (!row) throw new ApiError("NOT_FOUND", "This rule no longer exists.");

  // Check the whole rule, because some limits depend on more than one field.
  const { mediaIds, ...next } = ruleInput.parse({ ...toRule(row), ...patch });
  const targets = next.allMedia ? [] : await knownMedia(account.id, mediaIds);
  const switchedOn = next.enabled && !row.enabled;
  return toRule(
    await db().automationRule.update({
      where: { id },
      data: {
        ...next,
        // Comments from before this moment are never answered.
        ...(switchedOn && { activatedAt: new Date() }),
        targets: { deleteMany: {}, create: targets },
      },
      include,
    }),
  );
}

export async function deleteRule(id: string): Promise<void> {
  const account = await requireAccount();
  const { count } = await db().automationRule.deleteMany({ where: { id, accountId: account.id } });
  if (count === 0) throw new ApiError("NOT_FOUND", "This rule no longer exists.");
}

async function knownMedia(accountId: string, mediaIds: string[]) {
  const ids = [...new Set(mediaIds)];
  const count = await db().instagramMedia.count({ where: { accountId, id: { in: ids } } });
  if (count !== ids.length) {
    throw new ApiError("VALIDATION", "Check the highlighted fields.", {
      fields: { mediaIds: "One of these posts was not found. Refresh the list and choose again." },
    });
  }
  return ids.map((mediaId) => ({ mediaId }));
}
