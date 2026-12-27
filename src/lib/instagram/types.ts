export type InstagramAccountRef = { id: string; username: string };

/** Phase 1 covers connecting an account. Later phases add replies, chats, and publishing. */
export interface InstagramClient {
  /** Accounts this token may use. */
  listAccounts(): Promise<InstagramAccountRef[]>;
  listGrantedPermissions(): Promise<string[]>;
  /** Webhook fields the account sends to this app. Empty when not subscribed. */
  listSubscribedFields(accountId: string): Promise<string[]>;
  subscribe(accountId: string, fields: readonly string[]): Promise<void>;
}

export const REQUIRED_PERMISSIONS = [
  "instagram_basic",
  "instagram_manage_comments",
  "instagram_manage_messages",
  "instagram_content_publish",
] as const;

/** Without `messages`, Instagram refuses replies as outside the 24-hour window (D34). */
export const REQUIRED_WEBHOOK_FIELDS = ["comments", "messages", "message_reactions"] as const;
