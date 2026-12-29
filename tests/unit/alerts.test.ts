import { beforeAll, describe, expect, it, vi } from "vitest";
import { PermanentJobError } from "@/lib/jobs/types";
import { sendEmail, writeEmail } from "@/lib/services/alerts";

beforeAll(() => {
  Object.assign(process.env, { RESEND_API_KEY: "re_secret", ALERT_EMAIL_TO: "owner@example.com" });
});

const email = { subject: "s", text: "t" };
const resend = (status: number, body: unknown = {}) =>
  vi.fn<typeof fetch>(async () => Response.json(body, { status }));

describe("alert emails", () => {
  it("names the customer, the reason, and the chat", () => {
    const handover = writeEmail({ event: "handover", contactId: "c", reason: "ALLERGY" }, "riya", "chat1");
    expect(handover.subject).toBe("@riya needs you: Allergy question");
    expect(handover.text).toContain("http://localhost:3000/dashboard/inbox?chat=chat1");
    expect(writeEmail({ event: "qualified", contactId: "c" }, null).subject).toBe("New qualified lead: A customer");
  });

  it("sends to the owner with a key that prevents a second email", async () => {
    const fetchFn = resend(200, { id: "1" });
    await sendEmail(email, "alert:qualified:1", fetchFn);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init!.headers).toMatchObject({ "Idempotency-Key": "alert:qualified:1" });
    expect(JSON.parse(init!.body as string)).toMatchObject({ to: ["owner@example.com"], subject: "s" });
  });

  it.each([
    [429, "daily_quota_exceeded", true, "limit is reached"],
    [429, "rate_limit_exceeded", false, "status 429"],
    [401, "missing_api_key", true, "RESEND_API_KEY"],
    [403, "invalid_api_key", true, "RESEND_API_KEY"],
    [403, "validation_error", true, "ALERT_EMAIL_TO"],
    [409, "concurrent_idempotent_requests", false, "status 409"],
    [500, "application_error", false, "status 500"],
  ])("status %i %s: permanent %s", async (status, name, isPermanent, text) => {
    const error = await sendEmail(email, "k", resend(status, { name, message: "secret text" })).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error instanceof PermanentJobError).toBe(isPermanent);
    expect((error as Error).message).toContain(text);
    expect((error as Error).message).not.toContain("secret");
  });

  it("treats an alert that Resend already accepted as sent", async () => {
    await expect(sendEmail(email, "k", resend(409, { name: "invalid_idempotent_request" }))).resolves.toBeUndefined();
  });

  it("tries again later when Resend cannot be reached", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockRejectedValue(new Error("offline"));
    const error = await sendEmail(email, "k", fetchFn).catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(PermanentJobError);
  });
});
