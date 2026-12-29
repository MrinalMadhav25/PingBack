import { z } from "zod";
import { messageKey, threadKey } from "@/lib/instagram/message-key";
import { MESSAGE_KINDS, type InstagramChat, type InstagramComment, type MessageKind } from "@/lib/instagram/types";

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

/** A message from a customer. `messageId` is always the result of messageKey(). */
export const messageEventSchema = z.object({
  kind: z.literal("MESSAGE"),
  igAccountId: z.string(),
  messageId: z.string(),
  /** Missing in events that were queued before this field existed. */
  threadId: z.string().nullable().default(null),
  fromId: z.string(),
  username: z.string().nullable(),
  type: z.enum(MESSAGE_KINDS),
  text: z.string().nullable(),
  attachmentUrl: z.string().nullable(),
  /** The customer unsent this message. */
  deleted: z.boolean(),
  at: z.iso.datetime(),
});

/** A message that our own account sent, from PingBack or from the Instagram app. */
export const echoEventSchema = messageEventSchema
  .omit({ fromId: true, username: true, deleted: true })
  .extend({ kind: z.literal("ECHO"), customerId: z.string() });

export const reactionEventSchema = z.object({
  kind: z.literal("REACTION"),
  igAccountId: z.string(),
  messageId: z.string(),
  fromId: z.string(),
  /** Null when the reaction was removed. */
  emoji: z.string().nullable(),
  at: z.iso.datetime(),
});

export const eventSchema = z.discriminatedUnion("kind", [
  commentEventSchema,
  messageEventSchema,
  echoEventSchema,
  reactionEventSchema,
]);

export type CommentEventData = z.infer<typeof commentEventSchema>;
export type MessageEventData = z.infer<typeof messageEventSchema>;
export type EchoEventData = z.infer<typeof echoEventSchema>;
export type ReactionEventData = z.infer<typeof reactionEventSchema>;
export type NormalizedEvent = z.infer<typeof eventSchema>;

export function dedupeKey(event: NormalizedEvent): string {
  if (event.kind === "COMMENT") return `comment:${event.commentId}`;
  if (event.kind === "MESSAGE") return `message:${event.messageId}${event.deleted ? ":deleted" : ""}`;
  if (event.kind === "ECHO") return `echo:${event.messageId}`;
  return `reaction:${event.messageId}:${event.fromId}:${event.at}`;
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
const messaging = z.object({
  sender: z.object({ id }),
  recipient: z.object({ id }).optional(),
  timestamp: z.number(),
  message: z
    .object({
      mid: id,
      text: z.string().optional(),
      is_echo: z.boolean().optional(),
      is_deleted: z.boolean().optional(),
      is_unsupported: z.boolean().optional(),
      attachments: z
        .array(z.object({ type: z.string(), payload: z.object({ url: z.string().optional() }).nullish() }))
        .optional(),
    })
    .optional(),
  reaction: z.object({ mid: id, action: z.string(), emoji: z.string().optional(), reaction: z.string().optional() }).optional(),
});
const webhook = z.object({
  object: z.literal("instagram"),
  entry: z.array(
    z.object({
      id,
      time: z.number(),
      changes: z.array(z.unknown()).optional(),
      messaging: z.array(z.unknown()).optional(),
    }),
  ),
});

/** Reads comments, messages, and reactions. Anything unknown is skipped, so one odd item blocks nothing. */
export function normalizeWebhook(payload: unknown): NormalizedEvent[] {
  const parsed = webhook.safeParse(payload);
  if (!parsed.success) return [];
  return parsed.data.entry.flatMap((entry) => [
    ...(entry.messaging ?? []).flatMap((item) => normalizeMessaging(item, entry.id)),
    ...(entry.changes ?? []).flatMap((change) => {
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
  ]);
}

function normalizeMessaging(item: unknown, igAccountId: string): NormalizedEvent[] {
  const parsed = messaging.safeParse(item);
  if (!parsed.success) return [];
  const { sender, recipient, timestamp, message, reaction } = parsed.data;
  if (sender.id === igAccountId || message?.is_echo) {
    if (!message?.is_echo || message.is_deleted || !recipient) return [];
    const at = fromUnix(timestamp).toISOString();
    return [{ kind: "ECHO", igAccountId, customerId: recipient.id, at, ...readContent(message) }];
  }
  const base = { igAccountId, fromId: sender.id, at: fromUnix(timestamp).toISOString() };

  if (reaction) {
    const emoji = reaction.action === "unreact" ? null : (reaction.emoji ?? reaction.reaction ?? null);
    return [{ ...base, kind: "REACTION", messageId: messageKey(reaction.mid), emoji }];
  }
  if (!message) return [];
  return [
    { ...base, kind: "MESSAGE", username: null, deleted: message.is_deleted ?? false, ...readContent(message) },
  ];
}

function readContent(message: NonNullable<z.infer<typeof messaging>["message"]>) {
  const attachment = message.attachments?.[0];
  const text = message.text?.trim() || null;
  return {
    messageId: messageKey(message.mid),
    threadId: threadKey(message.mid),
    type: toKind(text, attachment?.type),
    text,
    attachmentUrl: attachment?.payload?.url ?? null,
  };
}

/** A message with text can be answered like any other, whatever is attached to it. */
function toKind(text: string | null, attachmentType: string | undefined): MessageKind {
  if (text) return "TEXT";
  switch (attachmentType) {
    case "image":
      return "IMAGE";
    case "video":
      return "VIDEO";
    case "audio":
      return "AUDIO";
    case "share":
    case "ig_reel":
    case "reel":
    case "ig_post":
    case "story_mention":
      return "SHARE";
    default:
      return "UNSUPPORTED";
  }
}

/** The messages of one chat, oldest first. Our own ones become echoes. */
export function normalizePolledChat(chat: InstagramChat, igAccountId: string): NormalizedEvent[] {
  const customerId = chat.participantIds.find((id) => id !== igAccountId);
  return chat.messages
    .flatMap((message): NormalizedEvent[] => {
      const content = {
        igAccountId,
        messageId: messageKey(message.id),
        threadId: threadKey(message.id),
        type: message.text ? ("TEXT" as const) : message.kind,
        text: message.text || null,
        attachmentUrl: message.attachmentUrl,
        at: message.at.toISOString(),
      };
      if (message.fromId === igAccountId) return customerId ? [{ kind: "ECHO", customerId, ...content }] : [];
      if (message.fromId === null) return [];
      return [{ kind: "MESSAGE", fromId: message.fromId, username: message.fromUsername, deleted: false, ...content }];
    })
    .sort((a, b) => a.at.localeCompare(b.at));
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
