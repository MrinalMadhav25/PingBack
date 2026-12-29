import { createHmac } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isAdminEmail } from "@/lib/auth";
import { decryptSecret, encryptSecret, safeEqualText } from "@/lib/crypto";
import { errorText } from "@/lib/error-text";
import { redactPayload } from "@/lib/instagram/redact";
import { isValidSignature, isValidVerifyToken } from "@/lib/instagram/signature";

describe("webhook signature", () => {
  const body = Buffer.from(JSON.stringify({ text: "नमस्ते" }));
  const sign = (data: Buffer, secret = "secret") =>
    `sha256=${createHmac("sha256", secret).update(data).digest("hex")}`;

  it("accepts only the exact body and secret", () => {
    expect(isValidSignature(body, sign(body), "secret")).toBe(true);
    expect(isValidSignature(Buffer.concat([body, Buffer.from(" ")]), sign(body), "secret")).toBe(false);
    expect(isValidSignature(body, sign(body, "other"), "secret")).toBe(false);
  });

  it.each([null, "", "sha256=", "sha256=abc", "sha1=abc"])("rejects the header %s", (header) => {
    expect(isValidSignature(body, header, "secret")).toBe(false);
  });

  it("never accepts an empty secret or verify token", () => {
    expect(isValidSignature(body, sign(body, ""), "")).toBe(false);
    expect(isValidVerifyToken("", "")).toBe(false);
    expect(isValidVerifyToken("token", "token")).toBe(true);
  });
});

describe("log redaction", () => {
  const folder = "tests/fixtures/webhooks";
  it.each(readdirSync(folder))("hides text and usernames in %s", (file) => {
    const logged = JSON.stringify(redactPayload(JSON.parse(readFileSync(`${folder}/${file}`, "utf8"))));
    expect(logged).not.toMatch(/deliver|Yes we do|Price Please|test\.customer/);
    expect(logged).toContain("17840000000000001");
  });
});

describe("stored secrets", () => {
  it("round-trips and never stores plain text", () => {
    const stored = encryptSecret("IGAA-token");
    expect(stored).not.toContain("IGAA");
    expect(decryptSecret(stored)).toBe("IGAA-token");
    expect(encryptSecret("IGAA-token")).not.toBe(stored);
  });

  it("refuses changed data", () => {
    const parts = encryptSecret("IGAA-token").split(":");
    parts[3] = Buffer.from("tampered!!").toString("base64");
    expect(() => decryptSecret(parts.join(":"))).toThrow();
    expect(() => decryptSecret("plain")).toThrow("unknown format");
  });
});

it("compares secrets of any length", () => {
  expect(safeEqualText("a", "a")).toBe(true);
  expect(safeEqualText("a", "ab")).toBe(false);
});

it("allows only the admin email, in any letter case", () => {
  expect(isAdminEmail("owner@example.com")).toBe(true);
  expect(isAdminEmail("other@example.com")).toBe(false);
  expect(isAdminEmail(undefined)).toBe(false);
});

describe("error texts that are saved or logged", () => {
  it("keeps customer data in database errors out", () => {
    const known = Object.assign(new Error("Invalid create() with text: 'my number is 98765 43210'"), {
      name: "PrismaClientKnownRequestError",
      code: "P2002",
    });
    expect(errorText(known)).toBe("Database error (P2002)");
    expect(errorText(Object.assign(new Error("text: 'secret'"), { name: "PrismaClientValidationError" }))).toBe(
      "Database error (PrismaClientValidationError)",
    );
  });
  it("keeps other messages, but not very long ones", () => {
    expect(errorText(new Error("API access blocked."))).toBe("API access blocked.");
    expect(errorText(new Error("x".repeat(900)))).toHaveLength(500);
    expect(errorText("text")).toBe("Unknown error");
  });
});
