import { leadFields } from "@/config/lead-fields";
import { leadStatusLabels } from "@/config/labels";
import type { LeadSource, LeadStatus } from "@/generated/prisma/enums";
import type { LeadValues } from "@/lib/leads";
import { istStamp } from "@/lib/time";

export type CsvLead = {
  username: string | null;
  status: LeadStatus;
  values: LeadValues;
  source: LeadSource;
  triggerKeyword: string | null;
  sourcePost: string | null;
  firstContactAt: Date;
  lastContactAt: Date;
  qualifiedAt: Date | null;
};

const columns: [string, (lead: CsvLead) => string | null | undefined][] = [
  ["Username", (lead) => lead.username],
  ["Status", (lead) => leadStatusLabels[lead.status]],
  ...leadFields.map(({ key, label }): [string, (lead: CsvLead) => string | null | undefined] => [
    label,
    (lead) => lead.values[key],
  ]),
  ["Source", (lead) => (lead.source === "COMMENT" ? "Comment" : "DM")],
  ["Keyword", (lead) => lead.triggerKeyword],
  ["Source post", (lead) => lead.sourcePost],
  ["First contact (IST)", (lead) => istStamp(lead.firstContactAt)],
  ["Last contact (IST)", (lead) => istStamp(lead.lastContactAt)],
  ["Qualified (IST)", (lead) => lead.qualifiedAt && istStamp(lead.qualifiedAt)],
];

/** The mark at the start makes Excel show Hindi correctly. */
export function leadsToCsv(leads: CsvLead[]): string {
  const rows = [columns.map(([label]) => label), ...leads.map((lead) => columns.map(([, read]) => read(lead) ?? ""))];
  return "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** A customer could send "=..." as a name, and Excel would run it as a formula. The quote stops that. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
