"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { LeadBadge, leadName } from "@/components/leads/lead-parts";
import {
  BackButton,
  Button,
  buttonClass,
  Card,
  ConfirmBox,
  Input,
  Loading,
  Notice,
  Page,
  RefreshFailed,
  Select,
  Textarea,
} from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { usePolling } from "@/components/use-polling";
import { leadStatusLabels } from "@/config/labels";
import { leadFields, type LeadField, type LeadKey } from "@/config/lead-fields";
import type { LeadStatus } from "@/generated/prisma/enums";
import { api, type ClientApiError, type Json } from "@/lib/client-api";
import type { LeadDetail } from "@/lib/services/leads-admin";
import { formatIst } from "@/lib/time";

type LeadJson = Json<LeadDetail>;
type Edits = { status?: LeadStatus; values: Partial<Record<LeadKey, string>> };

const noEdits: Edits = { values: {} };

const contactKeys: string[] = ["name", "phone", "email", "area", "preferredContactTime"] satisfies LeadKey[];
const notesField = leadFields.filter((field) => field.key === "notes");
const contactFields = leadFields.filter((field) => contactKeys.includes(field.key));
/** A field added to the config later appears here by itself. */
const orderFields = leadFields.filter((field) => field.key !== "notes" && !contactKeys.includes(field.key));

/** Only edited fields are kept here, so details that the bot saves meanwhile still appear. */
export function LeadDetails({ id, onBack }: { id: string; onBack: () => void }) {
  const path = `/api/leads/${encodeURIComponent(id)}`;
  const [lead, setLead] = useState<LeadJson | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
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
      setLoadedAt(Date.now());
      setLoadError(null);
    } catch (reason) {
      setLoadError((reason as Error).message);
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

  const back = <BackButton onClick={onBack}>Back to all leads</BackButton>;
  if (!lead) {
    return (
      <Page title="Lead" above={back}>
        {loadError ? <Notice tone="error">{loadError}</Notice> : <Loading />}
      </Page>
    );
  }

  const hasEdits = edits.status !== undefined || Object.keys(edits.values).length > 0;
  const inputs = (fields: readonly LeadField[]) =>
    fields.map((field) => {
      const key = field.key as LeadKey;
      return (
        <FieldInput
          key={key}
          field={field}
          value={edits.values[key] ?? lead.values[key] ?? ""}
          hint={lead.lockedFields.includes(key) ? "Written by you. The bot will not change it." : undefined}
          error={errors[key]}
          onChange={(value) => edit({ values: { [key]: value } })}
        />
      );
    });

  return (
    <Page
      title={
        <span className="flex flex-wrap items-center gap-3">
          <span className="min-w-0 break-words">{leadName(lead)}</span>
          <span className="flex text-base font-normal tracking-normal">
            <LeadBadge status={lead.status} />
          </span>
        </span>
      }
      above={back}
      action={
        <div className="flex flex-wrap gap-2">
          {lead.conversationId && (
            <Link href={`/dashboard/inbox?chat=${encodeURIComponent(lead.conversationId)}`} className={buttonClass()}>
              <Icon name="chat" className="size-4" />
              Open chat
            </Link>
          )}
          {lead.values.phone && (
            <a href={`tel:${lead.values.phone}`} className={buttonClass("secondary")}>
              <Icon name="phone" className="size-4" />
              Call
            </a>
          )}
        </div>
      }
    >
      {loadError && <RefreshFailed error={loadError} at={loadedAt} />}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:gap-6 xl:grid-cols-[20rem_minmax(0,1fr)]">
        <form onSubmit={save} className="flex min-w-0 flex-col gap-5 xl:order-2">
          <FieldGroup>
            <Select
              label="Status"
              options={leadStatusLabels}
              value={edits.status ?? lead.status}
              onChange={(event) => edit({ status: event.target.value as LeadStatus, values: {} })}
            />
            {inputs(notesField)}
          </FieldGroup>
          <FieldGroup title="Order">{inputs(orderFields)}</FieldGroup>
          <FieldGroup title="Contact">{inputs(contactFields)}</FieldGroup>
          <div className="sticky bottom-24 flex flex-wrap items-center gap-2 rounded-4xl border border-line bg-surface p-3 lg:bottom-4 lg:p-4">
            <Button type="submit" className="px-8" disabled={busy || !hasEdits}>
              {busy && hasEdits ? "Saving..." : "Save"}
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
            <span role="status" className="flex items-center gap-2 px-2 font-semibold text-ok">
              {saved && (
                <>
                  <Icon name="check" />
                  Saved.
                </>
              )}
            </span>
            {error && (
              <p role="alert" className="min-w-0 px-2 font-semibold break-words text-danger">
                {error}
              </p>
            )}
          </div>
        </form>

        <div className="flex min-w-0 flex-col gap-5">
          <Card title="Facts">
            <dl className="flex flex-col gap-3">
              {lead.username && <Fact label="Instagram">@{lead.username}</Fact>}
              <Fact label="Came from">
                {lead.source === "COMMENT" ? "Comment" : "DM"}
                {lead.triggerKeyword && `, keyword "${lead.triggerKeyword}"`}
                {lead.sourcePost?.permalink && (
                  <a
                    href={lead.sourcePost.permalink}
                    target="_blank"
                    rel="noreferrer"
                    className="flex min-h-11 items-center font-semibold text-accent underline underline-offset-4"
                  >
                    Open the post
                  </a>
                )}
              </Fact>
              <Fact label="First contact">{formatIst(lead.firstContactAt)}</Fact>
              <Fact label="Last contact">{formatIst(lead.lastContactAt)}</Fact>
              {lead.qualifiedAt && <Fact label="Qualified">{formatIst(lead.qualifiedAt)}</Fact>}
            </dl>
          </Card>
          <Card title="Delete this customer">
            <p className="text-muted">
              Removes the lead, the chat, and the text of their comments from PingBack. Instagram keeps its own copy.
              This cannot be undone.
            </p>
            {deleting ? (
              <ConfirmBox
                question="Delete this customer?"
                yes="Yes, delete everything"
                no="Keep"
                busy={busy}
                onYes={() => remove(lead.contactId)}
                onNo={() => setDeleting(false)}
              />
            ) : (
              <Button look="danger" icon="bin" className="self-start px-5" onClick={() => setDeleting(true)}>
                Delete customer
              </Button>
            )}
          </Card>
        </div>
      </div>
    </Page>
  );
}

function FieldGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="rounded-4xl bg-surface p-5 lg:p-7">
      {title && <h2 className="mb-4 text-xl font-bold">{title}</h2>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-4 md:grid-cols-2">{children}</div>
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-medium break-words">{children}</dd>
    </div>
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
  const shared = { label, name: key, value, hint, error };
  if (type === "enum") {
    const known = Object.fromEntries((options ?? []).map((option) => [option, option[0].toUpperCase() + option.slice(1)]));
    return <Select {...shared} options={{ "": "Not known", ...known }} onChange={(event) => onChange(event.target.value)} />;
  }
  if (key === "notes") return <Textarea {...shared} rows={2} onChange={(event) => onChange(event.target.value)} />;
  return (
    <Input
      {...shared}
      type={type === "date" ? "date" : type === "phone" ? "tel" : "text"}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
