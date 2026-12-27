import { createHmac, timingSafeEqual } from "node:crypto";

function safeEqual(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Checks Meta's X-Hub-Signature-256 header against the exact bytes received. */
export function isValidSignature(
  rawBody: Buffer,
  header: string | null,
  appSecret: string,
): boolean {
  const match = /^sha256=([0-9a-f]{64})$/i.exec(header ?? "");
  if (!match || !appSecret) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest();
  return safeEqual(Buffer.from(match[1], "hex"), expected);
}

export function isValidVerifyToken(received: string | null, expected: string): boolean {
  if (!received || !expected) return false;
  return safeEqual(Buffer.from(received), Buffer.from(expected));
}
