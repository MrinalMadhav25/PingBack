import "server-only";
import type { EventSource } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { dedupeKey, type NormalizedEvent } from "@/lib/instagram/normalize";
import { enqueue } from "@/lib/jobs/enqueue";

/**
 * The one way in for webhooks and polling. Saves new events together with a job for each.
 * An event that was seen before is ignored. Returns the number of new events.
 */
export async function ingestEvents(events: NormalizedEvent[], source: EventSource): Promise<number> {
  if (events.length === 0) return 0;
  const accounts = await db().instagramAccount.findMany({
    where: { igUserId: { in: [...new Set(events.map((event) => event.igAccountId))] } },
    select: { igUserId: true },
  });
  const known = new Set(accounts.map((account) => account.igUserId));
  const accepted = events.filter((event) => known.has(event.igAccountId));
  if (accepted.length === 0) return 0;

  return db().$transaction(async (tx) => {
    const saved = await tx.inboundEvent.createManyAndReturn({
      data: accepted.map((event) => ({ dedupeKey: dedupeKey(event), kind: event.kind, source, payload: event })),
      skipDuplicates: true,
      select: { id: true, dedupeKey: true },
    });
    await enqueue(
      saved.map((event) => ({
        type: "event.process",
        payload: { eventId: event.id },
        dedupeKey: `event:${event.dedupeKey}`,
        priority: 50,
      })),
      tx,
    );
    return saved.length;
  });
}
