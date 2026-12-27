export type InstagramAccountRef = { id: string; username: string };

export type InstagramMediaItem = {
  id: string;
  mediaType: string;
  caption: string | null;
  permalink: string | null;
  thumbnailUrl: string | null;
  postedAt: Date;
  commentsCount: number;
};

export type InstagramComment = {
  id: string;
  text: string;
  at: Date;
  fromId: string | null;
  username: string | null;
  parentId: string | null;
};

export type InstagramMessage = { id: string; text: string; at: Date; fromId: string | null };

/** Share of the hourly allowance used, as last reported by Instagram. */
export type InstagramUsage = { percent: number };

/** Comments and private replies. Later phases add chats and publishing. */
export interface InstagramClient {
  /** Accounts this token may use. */
  listAccounts(): Promise<InstagramAccountRef[]>;
  listGrantedPermissions(): Promise<string[]>;
  /** Webhook fields the account sends to this app. Empty when not subscribed. */
  listSubscribedFields(accountId: string): Promise<string[]>;
  subscribe(accountId: string, fields: readonly string[]): Promise<void>;

  /** Newest first. */
  listMedia(accountId: string, limit: number): Promise<InstagramMediaItem[]>;
  getMedia(mediaId: string): Promise<InstagramMediaItem>;
  /** Top-level comments, newest first. `next` is set when there are more. */
  listComments(mediaId: string, after?: string): Promise<{ comments: InstagramComment[]; next: string | null }>;
  listReplies(commentId: string): Promise<InstagramComment[]>;
  /** Returns the ID of the new public reply. */
  replyToComment(commentId: string, text: string): Promise<string>;
  /** Sends the one DM that Instagram allows for a comment. */
  sendPrivateReply(
    accountId: string,
    commentId: string,
    text: string,
  ): Promise<{ recipientId: string | null; messageId: string | null }>;
  /** Latest messages with one person, or null when their chat cannot be found. */
  listRecentMessages(accountId: string, userId: string): Promise<InstagramMessage[] | null>;

  readonly usage: InstagramUsage;
}

export const REQUIRED_PERMISSIONS = [
  "instagram_basic",
  "instagram_manage_comments",
  "instagram_manage_messages",
  "instagram_content_publish",
] as const;

/** Without `messages`, Instagram refuses replies as outside the 24-hour window (D34). */
export const REQUIRED_WEBHOOK_FIELDS = ["comments", "messages", "message_reactions"] as const;
