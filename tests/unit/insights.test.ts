import { describe, expect, it, vi } from "vitest";
import { countByDay, lastDays, roundUp, sumDays } from "@/lib/analytics";
import { formatMonth, isMonth, monthWeeks, shiftMonth } from "@/lib/calendar";
import { captionInput, type CaptionInput } from "@/lib/caption-input";
import { readCaptions } from "@/lib/llm/captions";
import { MockLlmProvider } from "@/lib/llm/mock";
import { LlmError, type LlmErrorKind, type LlmProvider } from "@/lib/llm/types";
import { suggestCaptions } from "@/lib/services/captions";
import { addDays, startOfIstDay } from "@/lib/time";

describe("days in India", () => {
  it("moves over month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });
  it("starts a day at midnight in India", () => {
    expect(startOfIstDay("2027-01-01").toISOString()).toBe("2026-12-31T18:30:00.000Z");
  });
  it("counts back from today in India, also when it is still yesterday in UTC", () => {
    expect(lastDays(7, new Date("2026-12-31T18:29:59Z")).at(-1)).toBe("2026-12-31");
    const days = lastDays(7, new Date("2026-12-31T18:30:00Z"));
    expect(days).toEqual(["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"]);
  });
});

describe("calendar months", () => {
  it("shows whole weeks from Monday", () => {
    const weeks = monthWeeks("2027-01"); // Starts on a Friday.
    expect(weeks[0][0]).toBe("2026-12-28");
    expect(weeks.at(-1)!.at(-1)).toBe("2027-01-31");
    expect(weeks).toHaveLength(5);
  });
  it("handles a February of exactly four weeks", () => {
    const weeks = monthWeeks("2027-02");
    expect(weeks).toHaveLength(4);
    expect([weeks[0][0], weeks[3][6]]).toEqual(["2027-02-01", "2027-02-28"]);
  });
  it("moves between years", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(formatMonth("2027-01")).toBe("January 2027");
  });
  it.each([null, "", "2027-13", "2027-1", "x"])("refuses %s", (value) => expect(isMonth(value)).toBe(false));
});

describe("analytics by day", () => {
  const days = ["2026-12-28", "2026-12-29"];
  it("fills days without activity with zeros", () => {
    const daily = countByDay(days, [
      { date: "2026-12-29", metric: "inbound", count: 2 },
      { date: "2026-12-29", metric: "inbound", count: 1 },
      { date: "2026-01-01", metric: "inbound", count: 9 },
    ]);
    expect(daily.map((day) => day.inbound)).toEqual([0, 3]);
    expect(sumDays(daily)).toEqual({ comments: 0, inbound: 3, botReplies: 0, humanReplies: 0, newLeads: 0, qualified: 0 });
  });
  it.each([[0, 1], [1, 1], [7, 8], [10, 10], [11, 20], [95, 100], [130, 200]])("ends the axis for %i at %i", (value, top) =>
    expect(roundUp(value)).toBe(top),
  );
});

describe("caption ideas", () => {
  const input: CaptionInput = { postType: "IMAGE", description: "Red velvet cake", language: "en", tone: "warm" };
  const captions = (...texts: string[]) => ({ options: texts.map((caption) => ({ caption, hashtags: ["Cake"] })) });
  const good = captions("Fresh today", "Red velvet, Rs 800 per half kg", "Say hi in our DMs");
  const pretend = (...answers: (unknown | LlmErrorKind)[]) => {
    const systems: string[] = [];
    const llm: LlmProvider = {
      name: "test",
      async generate({ system }) {
        systems.push(system);
        const answer = answers[systems.length - 1];
        if (typeof answer === "string") throw new LlmError(answer as LlmErrorKind, "test");
        return { json: answer, model: "test", latencyMs: 0 };
      },
    };
    return { llm, systems };
  };

  it("returns three usable options", async () => {
    const { llm, systems } = pretend(good);
    expect(await suggestCaptions({ input, faqs: [] }, llm)).toEqual(good.options);
    expect(systems).toHaveLength(1);
  });
  it("takes hashtags out of the caption and cleans them", () => {
    const options = readCaptions({
      options: [1, 2, 3].map(() => ({ caption: "New cake! #Cake #केक", hashtags: ["#Red Velvet", "केक", "!!", "RedVelvet"] })),
    });
    expect(options![0]).toEqual({ caption: "New cake!", hashtags: ["RedVelvet", "केक"] });
  });
  it.each([
    ["an unknown price", captions("Only Rs 499", "b", "c"), "Rs 499 is not a listed price"],
    ["an invented discount", captions("a", "20% off today", "c"), "20 percent is not a listed offer"],
    ["an allergy claim", captions("a", "b", "Our gluten-free cake"), "safe for an allergy"],
    ["a link", captions("a", "b", "See www.example.com"), "link"],
    ["two options", captions("a", "b"), "schema"],
  ])("asks again after %s", async (_name, bad, problem) => {
    const { llm, systems } = pretend(bad, good);
    expect(await suggestCaptions({ input, faqs: [] }, llm)).toEqual(good.options);
    expect(systems[1]).toContain(problem);
  });
  it("accepts a price from an FAQ", async () => {
    const { llm } = pretend(captions("Sugar-free from Rs 999", "b", "c"));
    const faqs = [{ question: "Sugar-free?", answer: "Yes, Rs 999 per half kg." }];
    expect(await suggestCaptions({ input, faqs }, llm)).toHaveLength(3);
  });
  it("gives up after two bad answers", async () => {
    const { llm, systems } = pretend(captions("Rs 1"), "bad_output", good);
    await expect(suggestCaptions({ input, faqs: [] }, llm)).rejects.toMatchObject({ code: "AI_ERROR" });
    expect(systems).toHaveLength(2);
  });
  it.each([
    ["rate_limit", "RATE_LIMITED", "Free limit reached, try again shortly."],
    ["timeout", "AI_ERROR", "Try again shortly"],
    ["config", "AI_ERROR", "not set up"],
  ] as const)("explains %s without a second try", async (kind, code, message) => {
    const { llm, systems } = pretend(kind, good);
    await expect(suggestCaptions({ input, faqs: [] }, llm)).rejects.toMatchObject({ code, message: expect.stringContaining(message) });
    expect(systems).toHaveLength(1);
  });
  it("tries once more when Gemini is briefly unavailable", async () => {
    vi.useFakeTimers();
    try {
      const first = pretend("unavailable", good);
      const result = suggestCaptions({ input, faqs: [] }, first.llm);
      await vi.runAllTimersAsync();
      expect(await result).toHaveLength(3);

      const both = pretend("unavailable", "unavailable", good);
      const failed = expect(suggestCaptions({ input, faqs: [] }, both.llm)).rejects.toMatchObject({ code: "AI_ERROR" });
      await vi.runAllTimersAsync();
      await failed;
      expect(both.systems).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
  it("works with the pretend AI", async () => {
    expect(await suggestCaptions({ input, faqs: [] }, new MockLlmProvider())).toHaveLength(3);
  });
  it("refuses stories and empty descriptions", () => {
    expect(captionInput.safeParse({ ...input, postType: "STORY" }).success).toBe(false);
    expect(captionInput.safeParse({ ...input, description: "  " }).success).toBe(false);
  });
});
