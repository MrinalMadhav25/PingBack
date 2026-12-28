/**
 * What the caller should do next:
 * - rejected: Instagram said no. Do not retry.
 * - rate_limited: wait, then retry.
 * - invalid_token: stop all calls until the owner pastes a new token.
 * - blocked: Meta blocked the whole app. Stop all calls until the owner has solved it with Meta.
 * - unknown: no clear answer. A message may have been sent, so never resend blindly.
 */
export type InstagramErrorKind = "rejected" | "rate_limited" | "invalid_token" | "blocked" | "unknown";

/** Meta does not document this subcode. Seen on 2026-12-28 on every call (R11). */
const BLOCKED_SUBCODE = 5258005;
const RATE_LIMIT_CODES = new Set([4, 17, 613, 80002]);

export class InstagramError extends Error {
  constructor(
    readonly kind: InstagramErrorKind,
    message: string,
    readonly code?: number,
    readonly subcode?: number,
    /** Set on rate limits when Instagram says how long to wait. */
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "InstagramError";
  }
}

type GraphErrorBody = { error?: { message?: unknown; code?: unknown; error_subcode?: unknown } };

export function toInstagramError(
  status: number,
  body: unknown,
  retryAfterSeconds?: number,
): InstagramError {
  const error = (body as GraphErrorBody | null)?.error;
  const code = typeof error?.code === "number" ? error.code : undefined;
  const subcode = typeof error?.error_subcode === "number" ? error.error_subcode : undefined;
  const message =
    typeof error?.message === "string" ? error.message : `Instagram answered with status ${status}`;

  let kind: InstagramErrorKind = "rejected";
  if (subcode === BLOCKED_SUBCODE || /^API access blocked/i.test(message)) kind = "blocked";
  else if (code === 190) kind = "invalid_token";
  else if (status === 429 || (code !== undefined && RATE_LIMIT_CODES.has(code))) kind = "rate_limited";
  else if (status >= 500) kind = "unknown";
  return new InstagramError(kind, message, code, subcode, retryAfterSeconds);
}
