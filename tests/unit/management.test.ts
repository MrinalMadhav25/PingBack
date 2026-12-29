import { describe, expect, it } from "vitest";
import { leadFields, type LeadField } from "@/config/lead-fields";
import { csvCell, leadsToCsv, type CsvLead } from "@/lib/lead-csv";
import { parseLeadValue } from "@/lib/leads";
import { writeTokenEmail } from "@/lib/services/alerts";
import { findWarnings } from "@/lib/services/faqs";

const lead: CsvLead = {
  username: "riya",
  status: "QUALIFIED",
  values: { name: "रिया", phone: "+919876543210", notes: 'Write "Happy Birthday", please\nThanks' },
  source: "COMMENT",
  triggerKeyword: "price",
  sourcePost: null,
  firstContactAt: new Date("2026-12-29T20:00:00Z"),
  lastContactAt: new Date("2026-12-29T20:30:00Z"),
  qualifiedAt: null,
};

describe("CSV export", () => {
  it("starts with the mark that Excel needs for Hindi", () => {
    expect(leadsToCsv([]).charCodeAt(0)).toBe(0xfeff);
  });

  it("has a column for every lead field, and times in IST", () => {
    const csv = leadsToCsv([lead]);
    for (const { label } of leadFields) expect(csv.split("\r\n")[0]).toContain(label);
    expect(csv).toContain("रिया");
    expect(csv).toContain("2026-12-30 01:30");
    expect(csv).toContain('"Write ""Happy Birthday"", please\nThanks"');
  });

  it.each([
    ["=1+1", "'=1+1"],
    ["+919876543210", "'+919876543210"],
    ["-5", "'-5"],
    ["@riya", "'@riya"],
    ["\tx", "'\tx"],
    ['=HYPERLINK("x","y")', `"'=HYPERLINK(""x"",""y"")"`],
    ["1 kg, eggless", '"1 kg, eggless"'],
    ["plain", "plain"],
  ])("makes %j safe", (value, expected) => {
    expect(csvCell(value)).toBe(expected);
  });
});

describe("values typed by the owner", () => {
  const field = (key: string) => leadFields.find((item) => item.key === key) as LeadField;
  it.each([
    ["phone", "98765 43210", "+919876543210"],
    ["email", " Riya@Example.com ", "riya@example.com"],
    ["dateNeeded", "2020-02-29", "2020-02-29"],
    ["fulfilment", "pickup", "pickup"],
    ["notes", "   ", null],
  ])("accepts %s %j", (key, raw, value) => {
    expect(parseLeadValue(field(key), raw)).toEqual({ value });
  });
  it.each([
    ["phone", "12345"],
    ["email", "riya@"],
    ["dateNeeded", "2026-02-30"],
    ["fulfilment", "drone"],
    ["name", "x".repeat(501)],
  ])("refuses %s %j", (key, raw) => {
    expect(parseLeadValue(field(key), raw)).toHaveProperty("error");
  });
});

describe("FAQ warnings", () => {
  it("is silent for known prices", () => {
    expect(findWarnings("Chocolate truffle is Rs 700 per half kg.")).toEqual([]);
  });
  it("names a price that is not in the price list", () => {
    expect(findWarnings("A special cake is Rs 4321.").join()).toContain("4321");
  });
});

it("the token email names the problem and links to Settings", () => {
  expect(writeTokenEmail("blocked").subject).toContain("blocked");
  expect(writeTokenEmail("invalid").text).toContain("http://localhost:3000/dashboard/settings");
});
