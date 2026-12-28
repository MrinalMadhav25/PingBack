import { describe, expect, it, vi } from "vitest";
import { toInstagramError } from "@/lib/instagram/errors";
import { LiveInstagramClient } from "@/lib/instagram/live";
import { REQUIRED_WEBHOOK_FIELDS, type InstagramClient } from "@/lib/instagram/types";
import { ensureSubscribed } from "@/lib/services/accounts";

describe("error mapping", () => {
  it.each([
    [400, 190, "invalid_token"],
    [400, 4, "rate_limited"],
    [400, 80002, "rate_limited"],
    [429, undefined, "rate_limited"],
    [400, 10, "rejected"],
    [500, 2, "unknown"],
    [503, undefined, "unknown"],
  ])("status %s with code %s is %s", (status, code, kind) => {
    expect(toInstagramError(status, { error: { message: "m", code } }).kind).toBe(kind);
  });
});

it("recognises that Meta blocked the whole app", () => {
  const error = { message: "API access blocked.", type: "OAuthException", code: 200, error_subcode: 5258005 };
  expect(toInstagramError(400, { error }).kind).toBe("blocked");
  expect(toInstagramError(400, { error: { ...error, error_subcode: undefined } }).kind).toBe("blocked");
  expect(toInstagramError(400, { error: { message: "Permissions error", code: 200 } }).kind).toBe("rejected");
});

describe("live client", () => {
  const client = (reply: () => Promise<Response>) => {
    const fetchFn = vi.fn<typeof fetch>(reply);
    return { fetchFn, api: new LiveInstagramClient("TOKEN", "v27.0", fetchFn) };
  };

  it("sends the token only in the header", async () => {
    const { fetchFn, api } = client(async () => Response.json({ data: [{ id: "1", username: "a" }] }));
    expect(await api.listAccounts()).toEqual([{ id: "1", username: "a" }]);
    const [url, init] = fetchFn.mock.calls[0];
    expect(String(url)).toMatch(/^https:\/\/graph\.facebook\.com\/v27\.0\/me\/assigned_instagram_accounts/);
    expect(String(url)).not.toContain("TOKEN");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer TOKEN" });
  });

  it.each([
    ["a lost connection", async () => Promise.reject(new TypeError("fetch failed"))],
    ["an answer that is not JSON", async () => new Response("<html>")],
  ])("treats %s as unknown", async (_name, reply) => {
    await expect(client(reply).api.listAccounts()).rejects.toMatchObject({ kind: "unknown" });
  });
});

describe("webhook subscription", () => {
  const fake = (initial: string[], accepts = true) => {
    let fields = initial;
    const subscribe = vi.fn(async (_id: string, next: readonly string[]) => {
      if (accepts) fields = [...next];
    });
    return { subscribe, listSubscribedFields: async () => fields } as unknown as InstagramClient & {
      subscribe: typeof subscribe;
    };
  };

  it("leaves a complete subscription alone", async () => {
    const client = fake(["mentions", ...REQUIRED_WEBHOOK_FIELDS]);
    await ensureSubscribed(client, "1");
    expect(client.subscribe).not.toHaveBeenCalled();
  });

  it("adds missing fields and keeps the others", async () => {
    const client = fake(["mentions", "comments"]);
    await ensureSubscribed(client, "1");
    expect(client.subscribe).toHaveBeenCalledWith("1", ["mentions", ...REQUIRED_WEBHOOK_FIELDS]);
  });

  it("fails if Instagram did not turn it on", async () => {
    await expect(ensureSubscribed(fake([], false), "1")).rejects.toMatchObject({ code: "INSTAGRAM_ERROR" });
  });
});
