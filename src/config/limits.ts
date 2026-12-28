/** Limits set by Instagram or chosen in plan.md. Safe to import in the browser. */
export const MAX_DM_BYTES = 1000;
export const MAX_PUBLIC_REPLY_CHARS = 300;
export const MAX_PUBLIC_REPLIES = 5;
export const MAX_KEYWORDS = 30;
export const PRIVATE_REPLY_DAYS = 7;
export const RATE_LIMIT_WAIT_SECONDS = 600;

export const CHAT = {
  /** Instagram allows replies for 24 hours. Stop a little earlier. */
  windowMs: 24 * 3_600_000 - 5 * 60_000,
  /** Wait for more messages, so that several quick ones get one reply. */
  groupSeconds: 8,
  /** Never keep the first message waiting longer than this. */
  maxGroupMs: 30_000,
  /** The AI ends a chat at this many off-topic or repetitive turns in a row. */
  uselessTurnsInARow: 2,
  /** The AI ends a chat after this many replies in 24 hours. */
  maxRepliesPerDay: 30,
  /** After this time a new message reopens any ended chat. */
  endedForMs: 24 * 3_600_000,
  leaseSeconds: 90,
  /** After this much silence the AI no longer sees the older messages. Saved lead details stay. */
  newChatAfterMs: 12 * 3_600_000,
  historyMessages: 20,
  historyChars: 6000,
  /** Waits between tries when the AI is not available. */
  llmRetrySeconds: [15, 45, 120, 300],
} as const;

export const COMMENT_POLL = {
  mediaListSize: 25,
  maxPosts: 10,
  maxPostAgeDays: 30,
  fullSweepMinutes: 15,
  maxPagesPerPost: 3,
  /** Slow down when this share of Instagram's hourly allowance is used. */
  highUsagePercent: 75,
} as const;
