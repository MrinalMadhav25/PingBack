import { describe, expect, it } from "vitest";
import { backoffMs } from "@/lib/jobs/claim";
import { byteLength, shortenToBytes } from "@/lib/text";
import { formatIst } from "@/lib/time";

describe("shortenToBytes", () => {
  it("keeps text that fits", () => {
    expect(shortenToBytes("hello", 5)).toBe("hello");
  });

  it.each([
    ["Hindi", "क्या आप सोमवार को खुले हैं? ".repeat(60)],
    ["emoji", "👨‍👩‍👧‍👦🎂".repeat(80)],
    ["one long word", "a".repeat(3000)],
  ])("cuts %s within 1000 bytes and without broken characters", (_name, text) => {
    const short = shortenToBytes(text, 1000);
    expect(byteLength(short)).toBeLessThanOrEqual(1000);
    expect(byteLength(short)).toBeGreaterThan(600);
    expect(short).not.toContain("\uFFFD");
    const kept = short.slice(0, -3);
    expect(text.startsWith(kept)).toBe(true);
    // The cut falls between whole characters, so an emoji family is never split.
    expect(kept.endsWith("\u200D")).toBe(false);
  });
});

it("shows UTC times in IST, also across midnight", () => {
  expect(formatIst("2026-12-27T20:00:00Z")).toMatch(/28 Dec 2026.*1:30\s?am/i);
});

it("waits longer after each failed attempt", () => {
  const none = () => 0;
  expect([1, 2, 3, 4, 9].map((attempt) => backoffMs(attempt, none) / 1000)).toEqual([30, 120, 600, 1800, 1800]);
  expect(backoffMs(1, () => 1)).toBe(36_000);
});
