import "server-only";
import { db } from "@/lib/db";

/** Read for every AI reply, so an edited FAQ is used at once. */
export async function listEnabledFaqs(): Promise<{ question: string; answer: string }[]> {
  return db().businessFaq.findMany({
    where: { enabled: true },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    take: 40,
    select: { question: true, answer: true },
  });
}
