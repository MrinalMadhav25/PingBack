import "server-only";
import { allowedPercents, businessAmounts } from "@/config/business";
import type { BusinessFaq, Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api-error";
import { db } from "@/lib/db";
import { MAX_ENABLED_FAQS, type FaqInput, type FaqPatch } from "@/lib/faq-input";
import { findAmounts, findProblem } from "@/lib/llm/guards";
import type { Faq } from "@/lib/llm/prompt";

const order = [{ position: "asc" }, { createdAt: "asc" }] satisfies Prisma.BusinessFaqOrderByWithRelationInput[];

/** Read for every AI reply, so an edited FAQ is used at once. */
export async function listEnabledFaqs(): Promise<Faq[]> {
  const faqs = await db().businessFaq.findMany({
    where: { enabled: true },
    orderBy: order,
    take: MAX_ENABLED_FAQS,
    select: { question: true, answer: true, alwaysHandover: true },
  });
  return faqs.map(({ alwaysHandover, ...faq }) => (alwaysHandover ? { ...faq, handover: true } : faq));
}

/** The allergy FAQ stays, because a wrong answer there can hurt someone. */
const isProtected = (faq: Pick<BusinessFaq, "seedKey">) => faq.seedKey === "allergies";

function toFaq(faq: BusinessFaq) {
  const { id, question, answer, enabled, alwaysHandover } = faq;
  return { id, question, answer, enabled, alwaysHandover, isProtected: isProtected(faq), warnings: findWarnings(answer) };
}
export type FaqItem = ReturnType<typeof toFaq>;

/** Problems that the bot would have with this answer. The owner may still save it. */
export function findWarnings(answer: string): string[] {
  const amounts = findAmounts(answer);
  const warnings = amounts
    .filter((amount) => !businessAmounts.includes(amount))
    .map((amount) => `Rs ${amount} is not in the price list, so check that the two do not disagree.`);
  const problem = findProblem(answer, { amounts, percents: allowedPercents, marker: "\u0000" });
  if (problem) warnings.push(`The bot cannot send this answer as it is: ${problem}.`);
  return warnings;
}

export async function listFaqs(): Promise<FaqItem[]> {
  return (await db().businessFaq.findMany({ orderBy: order })).map(toFaq);
}

export async function createFaq(input: FaqInput): Promise<FaqItem> {
  return db().$transaction(async (tx) => {
    if (input.enabled) await assertRoom(tx);
    const { _max } = await tx.businessFaq.aggregate({ _max: { position: true } });
    return toFaq(await tx.businessFaq.create({ data: { ...input, position: (_max.position ?? -1) + 1 } }));
  });
}

export async function updateFaq(id: string, { move, ...change }: FaqPatch): Promise<FaqItem> {
  return db().$transaction(async (tx) => {
    const faq = await tx.businessFaq.findUnique({ where: { id } });
    if (!faq) throw notFound();
    if (isProtected(faq) && (change.enabled === false || change.alwaysHandover === false)) {
      throw new ApiError("CONFLICT", "The allergy answer must stay on and always go to a person.");
    }
    if (change.enabled && !faq.enabled) await assertRoom(tx);
    if (move) await moveFaq(tx, id, move === "up" ? -1 : 1);
    return toFaq(await tx.businessFaq.update({ where: { id }, data: change }));
  });
}

export async function deleteFaq(id: string): Promise<void> {
  const faq = await db().businessFaq.findUnique({ where: { id } });
  if (!faq) throw notFound();
  if (isProtected(faq)) throw new ApiError("CONFLICT", "The allergy answer cannot be deleted.");
  await db().businessFaq.deleteMany({ where: { id } });
}

const notFound = () => new ApiError("NOT_FOUND", "This FAQ no longer exists.");

async function assertRoom(tx: Prisma.TransactionClient): Promise<void> {
  if ((await tx.businessFaq.count({ where: { enabled: true } })) >= MAX_ENABLED_FAQS) {
    throw new ApiError("CONFLICT", `At most ${MAX_ENABLED_FAQS} FAQs can be on. Turn one off first.`);
  }
}

/** Swaps two neighbours, and numbers the list again where positions are equal or missing. */
async function moveFaq(tx: Prisma.TransactionClient, id: string, step: -1 | 1): Promise<void> {
  const faqs = await tx.businessFaq.findMany({ orderBy: order, select: { id: true, position: true } });
  const from = faqs.findIndex((faq) => faq.id === id);
  const to = from + step;
  if (to < 0 || to >= faqs.length) return;
  [faqs[from], faqs[to]] = [faqs[to], faqs[from]];
  for (const [position, faq] of faqs.entries()) {
    if (faq.position !== position) await tx.businessFaq.update({ where: { id: faq.id }, data: { position } });
  }
}
