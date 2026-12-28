function decode(id: string): string {
  const base64 = id.replaceAll("ZA", "Z").replace(/(ZD)+$/, "");
  return Buffer.from(base64, "base64").toString("latin1");
}

/**
 * Instagram gives one message different IDs in webhooks and in the API. Both contain the same
 * number, so that number identifies the message (D36). Unknown formats keep their raw ID.
 */
export function messageKey(id: string): string {
  return /^(?:new_)?ig_dm_item:.*:(\d{10,})/.exec(decode(id))?.[1] ?? id;
}

/** The number of the chat, which is also part of a message ID: account, chat, message (D53). */
export function threadKey(id: string): string | null {
  return /^(?:new_)?ig_dm_item:.*:(\d{10,}):\d{10,}/.exec(decode(id))?.[1] ?? null;
}
