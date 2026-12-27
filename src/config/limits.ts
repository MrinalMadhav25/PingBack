/** Limits set by Instagram or chosen in plan.md. Safe to import in the browser. */
export const MAX_DM_BYTES = 1000;
export const MAX_PUBLIC_REPLY_CHARS = 300;
export const MAX_PUBLIC_REPLIES = 5;
export const MAX_KEYWORDS = 30;
export const PRIVATE_REPLY_DAYS = 7;
export const RATE_LIMIT_WAIT_SECONDS = 600;

export const COMMENT_POLL = {
  mediaListSize: 25,
  maxPosts: 10,
  maxPostAgeDays: 30,
  fullSweepMinutes: 15,
  maxPagesPerPost: 3,
  /** Slow down when this share of Instagram's hourly allowance is used. */
  highUsagePercent: 75,
} as const;
