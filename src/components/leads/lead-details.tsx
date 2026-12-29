"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button, Input, Notice, Select, Textarea } from "@/components/ui";
import { usePolling } from "@/components/use-polling";
import { leadStatusLabels } from "@/config/labels";
import { leadFields, type LeadField, type LeadKey } from "@/config/lead-fields";
import type { LeadStatus } from "@/generated/prisma/enums";
import { api, type ClientApiError, type Json } from "@/lib/client-api";
import type { LeadDetail, LeadItem } from "@/lib/services/leads-admin";
import { formatIst } from "@/lib/time";

type LeadJson = Json<LeadDetail>;
type Edits = { status?: LeadStatus; values: Partial<Record<LeadKey, string>> };

const noEdits: Edits = { values: {} };

export const leadName = (lead: Pick<Json<LeadItem>, "values" | "username" | "displayName">): string =>
  lead.values.name ?? (lead.username ? `@${lead.username}` : (lead.displayName ?? "A customer"));

/** Only edited fields are kept here, so details that the bot saves meanwhile still appear. */
export function LeadDetails({ id, onBack }: { id: string; onBack: () => void }) {
  const path = `/api/leads/${encodeURIComponent(id)}`;
  const [lead, setLead] = useState<LeadJson | null>(null);
  const [edits, setEdits] = useState(noEdits);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  usePolling(async () => {
    if (busy) return;
    try {
      setLead(await api<LeadJson>(path));
    } catch (reason) {
      setError((reason as Error).message);
    }
  }, 10_000);

  function edit(change: Edits) {
    setSaved(false);
    setEdits({ ...edits, ...change, values: { ...edits.values, ...change.values } });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      setLead(await api<LeadJson>(path, { method: "PATCH", body: edits }));
      setEdits(noEdits);
      setSaved(true);
    } catch (reason) {
      setErrors((reason as ClientApiError).fields ?? {});
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(contactId: string) {
    setBusy(true);
    try {
      await api(`/api/contacts/${encodeURIComponent(contactId)}`, { method: "DELETE" });
      onBack();
    } catch (reason) {
      setError((reason as Error).message);
      setBusy(false);
    }
  }

  const back = (
    <button type="button" onClick={onBack} className="text-muted hover:underline">
      Back to all leads
    </button>
  );
  if (!lead) {
    return (
      <div className="mt-6 space-y-4 text-sm">
        {back}
        {error ? <Notice tone="error">{error}</Notice> : <p>Loading...</p>}
      </div>
    );
  }

  const hasEdits = edits.status !== undefined || Object.keys(edits.values).length > 0;
  return (
    <div className="mt-6 space-y-6 text-sm">
      {back}
      <form onSubmit={save} className="rounded-lg border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="min-w-0 flex-1 basis-48 text-base font-semibold break-words">{leadName(lead)}</h2>
          {lead.conversationId && (
            <Link
              href={`/dashboard/inbox?chat=${encodeURIComponent(lead.conversationId)}`}
              className="rounded-md border border-line px-4 py-2 font-medium hover:bg-background"
            >
              Open chat
            </Link>
          )}
        </div>
        <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1">
          {lead.username && <Row label="Instagram">@{lead.username}</Row>}
          <Row label="Came from">
            {lead.source === "COMMENT" ? "Comment" : "DM"}
            {lead.triggerKeyword && `, keyword "${lead.triggerKeyword}"`}
            {lead.sourcePost?.permalink && (
              <>
                {", "}
                <a href={lead.sourcePost.permalink} target="_blank" rel="noreferrer" className="underline">
                  open the post
                </a>
              </>
            )}
          </Row>
          <Row label="First contact">{formatIst(lead.firstContactAt)}</Row>
          <Row label="Last contact">{formatIst(lead.lastContactAt)}</Row>
          {lead.qualifiedAt && <Row label="Qualified">{formatIst(lead.qualifiedAt)}</Row>}
        </dl>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <Select
            label="Status"
            options={leadStatusLabels}
            value={edits.status ?? lead.status}
            onChange={(event) => edit({ status: event.target.value as LeadStatus, values: {} })}
          />
          {leadFields.map((field) => (
            <FieldInput
              key={field.key}
              field={field}
              value={edits.values[field.key] ?? lead.values[field.key] ?? ""}
              hint={lead.lockedFields.includes(field.key) ? "Written by you. The bot will not change it." : undefined}
              error={errors[field.key]}
              onChange={(value) => edit({ values: { [field.key]: value } })}
            />
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy || !hasEdits}>
            Save
          </Button>
          {hasEdits && (
            <Button
              look="secondary"
              disabled={busy}
              onClick={() => {
                setEdits(noEdits);
                setErrors({});
                setError(null);
              }}
            >
              Cancel
            </Button>
          )}
          <span role="status" className="text-success">
            {saved && "Saved."}
          </span>
        </div>
        {error && (
          <div className="mt-4">
            <Notice tone="error">{error}</Notice>
          </div>
        )}
      </form>

      <section className="rounded-lg border border-line bg-surface p-5">
        <h2 className="font-semibold">Delete this customer</h2>
        <p className="mt-2 text-muted">
          Removes the lead, the chat, and the text of their comments from PingBack. Instagram keeps its own copy. This
          cannot be undone.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          {deleting ? (
            <>
              <Button look="danger" disabled={busy} onClick={() => remove(lead.contactId)}>
                Yes, delete everything
              </Button>
              <Button look="secondary" disabled={busy} onClick={() => setDeleting(false)}>
                Keep
              </Button>
            </>
          ) : (
            <Button look="danger" onClick={() => setDeleting(true)}>
              Delete customer
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="break-words">{children}</dd>
    </>
  );
}

type FieldProps = {
  field: LeadField;
  value: string;
  hint?: string;
  error?: string;
  onChange: (value: string) => void;
};

function FieldInput({ field, value, hint, error, onChange }: FieldProps) {
  const { key, label, type, options } = field;
  if (type === "enum") {
    return (
      <Select
        label={label}
        name={key}
        options={{ "": "Not known", ...Object.fromEntries((options ?? []).map((option) => [option, option])) }}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  if (key === "notes") {
    return (
      <Textarea label={label} name={key} rows={3} value={value} hint={hint} error={error} onChange={(event) => onChange(event.target.value)} />
    );
  }
  return (
    <Input
      label={label}
      name={key}
      type={type === "date" ? "date" : type === "phone" ? "tel" : "text"}
      value={value}
      hint={hint}
      error={error}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
