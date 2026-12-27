import { z } from "zod";
import type { InstagramComment } from "@/lib/instagram/types";

/** One shape for a comment, whether it came from a webhook or from polling. */
export const commentEventSchema = z.object({
  kind: z.literal("COMMENT"),
  igAccountId: z.string(),
  commentId: z.string(),
  mediaId: z.string().nullable(),
  parentId: z.string().nullable(),
  fromId: z.string().nullable(),
  username: z.string().nullable(),
  text: z.string(),
  at: z.iso.datetime(),
});

export type NormalizedEvent = z.infer<typeof commentEventSchema>;

export function dedupeKey(event: NormalizedEvent): string {
  return `comment:${event.commentId}`;
}

const id = z.string().min(1);
const commentChange = z.object({
  field: z.literal("comments"),
  value: z.object({
    id,
    text: z.string().optional(),
    parent_id: id.optional(),
    from: z.object({ id: id.optional(), username: z.string().optional() }).optional(),
    media: z.object({ id }).optional(),
  }),
});
const webhook = z.object({
  object: z.literal("instagram"),
  entry: z.array(z.object({ id, time: z.number(), changes: z.array(z.unknown()).optional() })),
});

/** Takes the comments out of a webhook. Anything unknown is skipped, so one odd item blocks nothing. */
export function normalizeWebhook(payload: unknown): NormalizedEvent[] {
  const parsed = webhook.safeParse(payload);
  if (!parsed.success) return [];
  return parsed.data.entry.flatMap((entry) =>
    (entry.changes ?? []).flatMap((change) => {
      const comment = commentChange.safeParse(change);
      if (!comment.success) return [];
      const { value } = comment.data;
      return {
        kind: "COMMENT" as const,
        igAccountId: entry.id,
        commentId: value.id,
        mediaId: value.media?.id ?? null,
        parentId: value.parent_id ?? null,
        fromId: value.from?.id ?? null,
        username: value.from?.username ?? null,
        text: value.text ?? "",
        at: fromUnix(entry.time).toISOString(),
      };
    }),
  );
}

export function normalizePolledComment(
  comment: InstagramComment,
  igAccountId: string,
  mediaId: string,
): NormalizedEvent {
  return {
    kind: "COMMENT",
    igAccountId,
    commentId: comment.id,
    mediaId,
    parentId: comment.parentId,
    fromId: comment.fromId,
    username: comment.username,
    text: comment.text,
    at: comment.at.toISOString(),
  };
}

/** Comment webhooks use seconds and message webhooks use milliseconds. */
function fromUnix(time: number): Date {
  return new Date(time < 100_000_000_000 ? time * 1000 : time);
}
