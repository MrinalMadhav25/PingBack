// String values that are safe to log. Everything else is replaced by its length,
// so message text, usernames, and media links never reach the logs.
const SAFE_KEYS = new Set([
  "object",
  "field",
  "id",
  "mid",
  "parent_id",
  "media_product_type",
  "type",
  "action",
]);

export function redactPayload(value: unknown, key = ""): unknown {
  if (Array.isArray(value)) return value.map((item) => redactPayload(item, key));
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([name, item]) => [name, redactPayload(item, name)]),
    );
  }
  if (typeof value === "string" && !SAFE_KEYS.has(key)) return `[text, ${value.length} chars]`;
  return value;
}
