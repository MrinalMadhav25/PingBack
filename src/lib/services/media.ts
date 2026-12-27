import "server-only";
import type { InstagramAccount } from "@/generated/prisma/client";
import { COMMENT_POLL } from "@/config/limits";
import { db } from "@/lib/db";
import type { InstagramClient, InstagramMediaItem } from "@/lib/instagram/types";
import { clientFor } from "@/lib/services/accounts";

export async function saveMedia(accountId: string, items: InstagramMediaItem[]) {
  return db().$transaction(
    items.map(({ id: igMediaId, ...details }) =>
      db().instagramMedia.upsert({
        where: { igMediaId },
        create: { accountId, igMediaId, ...details },
        update: details,
      }),
    ),
  );
}

export async function syncMedia(account: InstagramAccount, client: InstagramClient = clientFor(account)) {
  return saveMedia(account.id, await client.listMedia(account.igUserId, COMMENT_POLL.mediaListSize));
}

/** Posts for the rule form. */
export async function listMedia(account: InstagramAccount, refresh: boolean) {
  if (refresh) await syncMedia(account);
  return db().instagramMedia.findMany({
    where: { accountId: account.id },
    orderBy: { postedAt: "desc" },
    take: 50,
    select: { id: true, mediaType: true, caption: true, permalink: true, thumbnailUrl: true, postedAt: true },
  });
}
