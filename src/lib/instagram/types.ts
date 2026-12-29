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

export const MESSAGE_KINDS = ["TEXT", "IMAGE", "VIDEO", "AUDIO", "SHARE", "UNSUPPORTED"] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

export type InstagramMessage = {
  id: string;
  text: string;
  at: Date;
  fromId: string | null;
  fromUsername: string | null;
  kind: MessageKind;
  attachmentUrl: string | null;
};

export type InstagramChat = { updatedAt: Date; participantIds: string[]; messages: InstagramMessage[] };

/** Share of the hourly allowance used, as last reported by Instagram. */
export type InstagramUsage = { percent: number };

/** What to prepare for publishing. Instagram downloads `url` itself. */
export type NewContainer =
  | { type: "IMAGE" | "REEL"; url: string; caption: string }
  | { type: "STORY" | "CAROUSEL_ITEM"; url: string; kind: "IMAGE" | "VIDEO" }
  | { type: "CAROUSEL"; children: string[]; caption: string };
export type ContainerStatus = "IN_PROGRESS" | "FINISHED" | "PUBLISHED" | "ERROR" | "EXPIRED";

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
  /** The latest chats with their latest messages, both newest first. */
  listChats(accountId: string): Promise<InstagramChat[]>;
  /** Sends a DM and returns its ID. Works only within 24 hours of the customer's last message. */
  sendMessage(accountId: string, userId: string, text: string): Promise<string | null>;
  getProfile(userId: string): Promise<{ username: string | null; name: string | null }>;

  /** Prepares a post and returns the container ID. Nothing is visible yet. */
  createContainer(accountId: string, container: NewContainer): Promise<string>;
  /** `detail` explains an error. */
  getContainer(containerId: string): Promise<{ status: ContainerStatus; detail: string }>;
  /** Makes the post visible and returns its media ID. */
  publishContainer(accountId: string, containerId: string): Promise<string>;
  /** Posts published by apps in the last 24 hours. A total of 0 means unknown. */
  getPublishingQuota(accountId: string): Promise<{ used: number; total: number }>;
  /** Adds a top-level comment to one of our own posts and returns its ID. */
  commentOnMedia(mediaId: string, text: string): Promise<string>;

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
