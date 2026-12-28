const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });

export function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * Shortens text to a UTF-8 byte limit without splitting an emoji or a Hindi letter.
 * Prefers to stop at the end of a word.
 */
export function shortenToBytes(text: string, maxBytes: number): string {
  if (byteLength(text) <= maxBytes) return text;
  const ending = "...";
  const room = maxBytes - ending.length;
  if (room <= 0) return "";

  let result = "";
  let used = 0;
  for (const { segment } of segmenter.segment(text)) {
    const size = byteLength(segment);
    if (used + size > room) break;
    result += segment;
    used += size;
  }
  const lastSpace = result.search(/\s\S*$/);
  if (lastSpace > result.length * 0.7) result = result.slice(0, lastSpace);
  return result.trimEnd() + ending;
}

/** ९८ becomes 98. */
export function toLatinDigits(text: string): string {
  return text.replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));
}
