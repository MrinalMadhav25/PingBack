import { describe, expect, it, vi } from "vitest";
import { starterRule } from "@/config/starter-rule";
import { LiveInstagramClient, parseUsage } from "@/lib/instagram/live";
import { messageKey, threadKey } from "@/lib/instagram/message-key";
import { normalizeWebhook } from "@/lib/instagram/normalize";
import { chooseRule, findKeyword, type MatchableRule } from "@/lib/matching";
import { ruleInput } from "@/lib/rule-input";
import { pickPosts } from "@/lib/services/polling";
import comment from "../fixtures/webhooks/comment.json";
import dmEcho from "../fixtures/webhooks/dm-echo.json";
import dmText from "../fixtures/webhooks/dm-text.json";

const T0 = new Date("2026-12-27T10:00:00Z");
const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);

describe("keyword matching", () => {
  const starter = { matchType: "EXACT_WORD" as const, keywords: starterRule.keywords };
  it.each([
    ["Price?", "price"],
    ["PRICE please", "price"],
    ["Aapke cakes ka rate kya hai", "cakes"],
    ["इसकी कीमत क्या है?", "कीमत"],
    ["ｐｒｉｃｅ", "price"],
    ["Let's celebrate!", undefined],
    ["pancakes", undefined],
    ["😍😍", undefined],
    ["", undefined],
  ])("whole word: %s gives %s", (text, expected) => {
    expect(findKeyword(starter, text)).toBe(expected);
  });

  it("matches several words only when they are next to each other", () => {
    const rule = { matchType: "EXACT_WORD" as const, keywords: ["how much"] };
    expect(findKeyword(rule, "How   MUCH is it")).toBe("how much");
    expect(findKeyword(rule, "how is it so much")).toBeUndefined();
  });

  it("supports contains and any comment", () => {
    expect(findKeyword({ matchType: "CONTAINS", keywords: ["cake"] }, "pancakes")).toBe("cake");
    expect(findKeyword({ matchType: "ANY", keywords: [] }, "😍")).toBeNull();
  });
});

describe("choosing a rule", () => {
  const rule = (name: string, change: Partial<MatchableRule> = {}) => ({
    name,
    matchType: "CONTAINS" as const,
    keywords: ["price"],
    allMedia: true,
    mediaIds: [],
    activatedAt: T0,
    ...change,
  });
  const at = (commentedAt: Date, mediaId: string | null = "m1") => ({ text: "price", mediaId, commentedAt });

  it("takes the first match", () => {
    const rules = [rule("other", { keywords: ["zzz"] }), rule("first"), rule("second")];
    expect(chooseRule(rules, at(minutes(1)))).toMatchObject({ outcome: "MATCHED", rule: { name: "first" } });
  });

  it("ignores comments from before the rule was turned on, but tries later rules", () => {
    const late = rule("late", { activatedAt: minutes(5) });
    expect(chooseRule([late], at(minutes(1)))).toEqual({ outcome: "IGNORED_OLD" });
    expect(chooseRule([late, rule("early")], at(minutes(1)))).toMatchObject({ rule: { name: "early" } });
  });

  it("respects the chosen posts", () => {
    const chosen = rule("chosen", { allMedia: false, mediaIds: ["m1"] });
    expect(chooseRule([chosen], at(minutes(1)))).toMatchObject({ outcome: "MATCHED" });
    expect(chooseRule([chosen], at(minutes(1), "m2"))).toEqual({ outcome: "NO_MATCH" });
    expect(chooseRule([chosen], at(minutes(1), null))).toEqual({ outcome: "NO_MATCH" });
  });
});

describe("rule validation", () => {
  const errors = (change: object) =>
    ruleInput.safeParse({ ...starterRule, ...change }).error?.issues.map((issue) => issue.path[0]);

  it("accepts the starter rule, which is off", () => {
    expect(errors({})).toBeUndefined();
    expect(starterRule.enabled).toBe(false);
  });

  it.each([
    [{ keywords: [] }, "keywords"],
    [{ keywords: ["😍"] }, "keywords"],
    [{ publicReplies: [] }, "publicReplies"],
    [{ publicReplies: ["a", "b", "c", "d", "e", "f"] }, "publicReplies"],
    [{ publicReplies: ["x".repeat(301)] }, "publicReplies"],
    [{ dmText: "क".repeat(334) }, "dmText"],
    [{ allMedia: false }, "mediaIds"],
  ])("refuses %o", (change, field) => {
    expect(errors(change)).toEqual([field]);
  });

  it("needs no keyword for any comment, and removes repeated keywords", () => {
    expect(errors({ matchType: "ANY", keywords: [] })).toBeUndefined();
    expect(ruleInput.parse({ ...starterRule, keywords: ["Price", "price "] }).keywords).toHaveLength(1);
  });
});

describe("webhook payloads", () => {
  it("reads a real comment payload", () => {
    expect(normalizeWebhook(comment)).toEqual([
      {
        kind: "COMMENT",
        igAccountId: "17840000000000001",
        commentId: "18100000000000001",
        mediaId: "18000000000000001",
        parentId: null,
        fromId: "1600000000000001",
        username: "test.customer",
        text: "Price Please",
        at: new Date(1798337473 * 1000).toISOString(),
      },
    ]);
  });

  it("skips echoes, odd items, and other payloads", () => {
    expect(normalizeWebhook(dmEcho)).toEqual([]);
    expect(normalizeWebhook({ object: "page", entry: [] })).toEqual([]);
    expect(normalizeWebhook(null)).toEqual([]);
    const mixed = structuredClone(comment) as { entry: { changes: unknown[] }[] };
    mixed.entry[0].changes.unshift({ field: "comments", value: {} }, { field: "mentions", value: { id: "1" } }, null);
    expect(normalizeWebhook(mixed)).toHaveLength(1);
  });
});

describe("message IDs", () => {
  const encode = (text: string) => Buffer.from(text).toString("base64").replace(/=+$/, "");

  it("gives one key for the webhook and the API form", () => {
    const number = "33173471863875358772724385957543936";
    const keys = ["ig_dm_item:1:IGMessageID:1784:340:", "new_ig_dm_item:1:IGMessageID:1784:340:"].map((start) =>
      messageKey(`${encode(start + number)}ZDZD`),
    );
    expect(keys).toEqual([number, number]);
  });

  it("reads the saved webhook samples", () => {
    for (const payload of [dmText, dmEcho]) {
      expect(messageKey(payload.entry[0].messaging[0].message.mid)).toMatch(/^3317\d+$/);
    }
  });

  it("keeps an unknown format as it is", () => {
    expect(messageKey("m_abc123")).toBe("m_abc123");
    expect(threadKey("m_abc123")).toBeNull();
  });

  it("finds the chat number in a real message ID", () => {
    const { mid } = dmText.entry[0].messaging[0].message;
    expect(threadKey(mid)).toMatch(/^340282366841710\d+$/);
    expect(threadKey(mid)).not.toBe(messageKey(mid));
  });
});

describe("live client for comments", () => {
  const client = (body: unknown, headers: HeadersInit = {}, status = 200) => {
    const fetchFn = vi.fn<typeof fetch>(async () => Response.json(body, { status, headers }));
    return { fetchFn, api: new LiveInstagramClient("TOKEN", "v27.0", fetchFn) };
  };
  const chat = (person: string) => ({
    participants: { data: [{ id: "biz" }, { id: person }] },
    messages: { data: [{ id: "m", message: "hi", created_time: "2026-12-27T00:00:00+0000", from: { id: "biz" } }] },
  });

  it("sends a private reply to the comment", async () => {
    const { fetchFn, api } = client({ recipient_id: "9", message_id: "m" });
    expect(await api.sendPrivateReply("1", "2", "Hello")).toEqual({ recipientId: "9", messageId: "m" });
    expect(String(fetchFn.mock.calls[0][0])).toBe("https://graph.facebook.com/v27.0/1/messages");
    expect(JSON.parse(String(fetchFn.mock.calls[0][1]?.body))).toEqual({
      recipient: { comment_id: "2" },
      message: { text: "Hello" },
    });
  });

  it("never mistakes another person's chat for the one asked for", async () => {
    const { api } = client({ data: [chat("other")] });
    expect(await api.listRecentMessages("biz", "wanted")).toBeNull();
    expect(await client({ data: [chat("other"), chat("wanted")] }).api.listRecentMessages("biz", "wanted")).toHaveLength(1);
  });

  it("follows pages only when there is a next one", async () => {
    const cursors = { after: "abc" };
    expect((await client({ data: [], paging: { cursors } }).api.listComments("1")).next).toBeNull();
    expect((await client({ data: [], paging: { cursors, next: "https://x" } }).api.listComments("1")).next).toBe("abc");
  });

  it("reads usage and the wait after a rate limit", async () => {
    const usage = JSON.stringify({
      "1": [{ call_count: 12, total_time: 80, total_cputime: 3, estimated_time_to_regain_access: 7 }],
    });
    expect(parseUsage(usage)).toEqual({ percent: 80, waitSeconds: 420 });
    expect(parseUsage("broken")).toEqual({ percent: 0, waitSeconds: 0 });
    const { api } = client({ error: { code: 80002, message: "slow" } }, { "x-business-use-case-usage": usage }, 400);
    await expect(api.listReplies("1")).rejects.toMatchObject({ kind: "rate_limited", retryAfterSeconds: 420 });
    expect(api.usage.percent).toBe(80);
  });
});

describe("choosing posts to check", () => {
  const post = (name: string, change: object = {}) => ({
    name,
    postedAt: minutes(-60),
    commentsCount: 2,
    lastPolledCount: 2 as number | null,
    lastFullSweepAt: minutes(-1) as Date | null,
    ...change,
  });
  const names = (posts: ReturnType<typeof post>[]) => pickPosts(posts, T0).map((item) => item.name);

  it("takes changed posts and those not checked for 15 minutes", () => {
    expect(
      names([
        post("same"),
        post("changed", { commentsCount: 3 }),
        post("never", { lastPolledCount: null, lastFullSweepAt: null }),
        post("stale", { lastFullSweepAt: minutes(-16) }),
        post("too old", { commentsCount: 9, postedAt: minutes(-31 * 24 * 60) }),
      ]),
    ).toEqual(["changed", "never", "stale"]);
  });

  it("checks at most 10 posts", () => {
    expect(names(Array.from({ length: 14 }, (_, i) => post(`p${i}`, { commentsCount: 5 })))).toHaveLength(10);
  });
});
