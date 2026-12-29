import { describe, expect, it, vi } from "vitest";
import { containerParams, LiveInstagramClient } from "@/lib/instagram/live";
import { publishProblem } from "@/lib/instagram/publish-errors";
import { detectType } from "@/lib/media-file";
import { countHashtags, countProblem, isPast, mediaProblem, textProblems, type MediaInfo } from "@/lib/post-rules";
import { writePostEmail } from "@/lib/services/alerts";
import { parseIst, toIstField } from "@/lib/time";

const MB = 1024 * 1024;
const photo = (change: Partial<MediaInfo> = {}): MediaInfo => ({
  kind: "IMAGE", sizeBytes: MB, width: 1080, height: 1080, durationSec: null, ...change,
});
const video = (change: Partial<MediaInfo> = {}): MediaInfo => ({
  kind: "VIDEO", sizeBytes: MB, width: 1080, height: 1920, durationSec: 10, ...change,
});

describe("media rules", () => {
  it.each([
    ["IMAGE", photo()],
    ["IMAGE", photo({ width: 1080, height: 1350 })],
    ["IMAGE", photo({ width: 1080, height: 566 })],
    ["STORY", photo({ width: 1080, height: 1920 })],
    ["STORY", video({ durationSec: 60 })],
    ["REEL", video({ durationSec: 900 })],
    ["CAROUSEL", video()],
  ] as const)("accepts %s %o", (type, media) => {
    expect(mediaProblem(type, media)).toBeNull();
  });
  it.each([
    ["IMAGE", video(), "Choose Reel"],
    ["REEL", photo(), "needs a video"],
    ["IMAGE", photo({ sizeBytes: 9 * MB }), "8 MB"],
    ["IMAGE", photo({ width: 300, height: 300 }), "320"],
    ["IMAGE", photo({ width: 1080, height: 1920 }), "too tall"],
    ["CAROUSEL", photo({ width: 2000, height: 1000 }), "too wide"],
    ["REEL", video({ sizeBytes: 51 * MB }), "50 MB"],
    ["REEL", video({ durationSec: 2 }), "3 seconds"],
    ["REEL", video({ durationSec: 901 }), "15 minutes"],
    ["STORY", video({ durationSec: 70 }), "60 seconds"],
    ["REEL", video({ width: 3840 }), "1920"],
    ["REEL", video({ durationSec: null }), "length"],
  ] as const)("refuses %s %o", (type, media, text) => {
    expect(mediaProblem(type, media)).toContain(text);
  });
  it("counts files", () => {
    expect([countProblem("IMAGE", 1), countProblem("CAROUSEL", 2), countProblem("CAROUSEL", 10)]).toEqual([null, null, null]);
    for (const [type, count] of [["IMAGE", 0], ["REEL", 2], ["CAROUSEL", 1], ["CAROUSEL", 11]] as const) {
      expect(countProblem(type, count)).not.toBeNull();
    }
  });
});

describe("caption rules", () => {
  const tags = (count: number) => Array.from({ length: count }, (_, i) => `#tag${i}`).join(" ");
  it("counts hashtags of caption and first comment together, also in Hindi", () => {
    expect(countHashtags("#केक and #cake, not # alone")).toBe(2);
    expect(textProblems({ caption: tags(20), firstComment: tags(10) })).toEqual({});
    expect(textProblems({ caption: tags(20), firstComment: tags(11) }).caption).toContain("30");
  });
  it("limits length and mentions, but not email addresses", () => {
    expect(textProblems({ caption: "x".repeat(2201), firstComment: "" }).caption).toContain("2200");
    expect(textProblems({ caption: "", firstComment: "@riya ".repeat(21) }).firstComment).toContain("20");
    expect(textProblems({ caption: "a@example.com ".repeat(21), firstComment: "" })).toEqual({});
  });
});

describe("time in India", () => {
  it("converts both ways", () => {
    expect(parseIst("2026-12-31T00:15")?.toISOString()).toBe("2026-12-30T18:45:00.000Z");
    expect(toIstField("2026-12-30T18:45:00.000Z")).toBe("2026-12-31T00:15");
    expect(parseIst("")).toBeNull();
  });
  it("allows one minute of delay", () => {
    const now = new Date("2026-12-30T12:00:00Z");
    expect(isPast(new Date("2026-12-30T11:59:30Z"), now)).toBe(false);
    expect(isPast(new Date("2026-12-30T11:58:00Z"), now)).toBe(true);
  });
});

it("reads the file type from its first bytes", () => {
  const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
  expect(detectType(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
  expect(detectType(bytes("\x89PNG\r\n\x1a\n"))).toBe("image/png");
  expect(detectType(bytes("\0\0\0\x18ftypmp42"))).toBe("video/mp4");
  expect(detectType(bytes("\0\0\0\x14ftypqt  "))).toBe("video/quicktime");
  expect(detectType(bytes("\0\0\0\x18ftypheic"))).toBeNull();
  expect(detectType(bytes("GIF89a......"))).toBeNull();
});

describe("Instagram calls for publishing", () => {
  const url = "https://example.com/a";
  it.each([
    [{ type: "IMAGE", url, caption: "c" }, { image_url: url, caption: "c" }],
    [{ type: "REEL", url, caption: "c" }, { media_type: "REELS", video_url: url, caption: "c" }],
    [{ type: "STORY", url, kind: "IMAGE" }, { media_type: "STORIES", image_url: url }],
    [{ type: "STORY", url, kind: "VIDEO" }, { media_type: "STORIES", video_url: url }],
    [{ type: "CAROUSEL_ITEM", url, kind: "IMAGE" }, { image_url: url, is_carousel_item: true }],
    [{ type: "CAROUSEL_ITEM", url, kind: "VIDEO" }, { media_type: "VIDEO", video_url: url, is_carousel_item: true }],
    [{ type: "CAROUSEL", children: ["1", "2"], caption: "" }, { media_type: "CAROUSEL", children: "1,2", caption: "" }],
  ] as const)("prepares %o", (container, params) => {
    expect(containerParams(container as Parameters<typeof containerParams>[0])).toEqual(params);
  });
  it("reads the quota", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => Response.json({ data: [{ quota_usage: 2, config: { quota_total: 50 } }] }));
    expect(await new LiveInstagramClient("t", "v27.0", fetchFn).getPublishingQuota("1")).toEqual({ used: 2, total: 50 });
  });
  it("explains errors by subcode, also inside a status text", () => {
    expect(publishProblem("Error: Media upload has failed with error code 2207026")).toContain("H.264");
    expect(publishProblem("Nope", 2207009)).toContain("4:5");
    expect(publishProblem("Something new")).toContain("Something new");
  });
});

it("the email about a failed post names the type and the reason", () => {
  const email = writePostEmail({ type: "REEL", error: "Bad video." });
  expect(email.subject).toBe("Reel was not published");
  expect(email.text).toContain("Bad video.");
});
