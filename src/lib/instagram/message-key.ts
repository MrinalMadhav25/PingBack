/**
 * Instagram gives one message different IDs in webhooks and in the API. Both contain the same
 * number, so that number identifies the message (D36). Unknown formats keep their raw ID.
 */
export function messageKey(id: string): string {
  const base64 = id.replaceAll("ZA", "Z").replace(/(ZD)+$/, "");
  const decoded = Buffer.from(base64, "base64").toString("latin1");
  return /^(?:new_)?ig_dm_item:.*:(\d{10,})/.exec(decoded)?.[1] ?? id;
}
