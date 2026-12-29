"use client";

import { useEffect, useState } from "react";
import { matchLabels, RuleForm } from "@/components/rules/rule-form";
import { Button, ConfirmBox, EmptyState, Loading, Notice, OnOffBadge, Page } from "@/components/ui";
import { starterRule } from "@/config/starter-rule";
import { api, type Json } from "@/lib/client-api";
import type { RuleInput } from "@/lib/rule-input";
import type { Rule } from "@/lib/services/rules";

type RuleJson = Json<Rule>;
type Editing = { id: string | null; start: RuleInput };

const blankRule: RuleInput = {
  ...starterRule,
  name: "",
  matchType: "CONTAINS",
  keywords: [],
  publicReplies: [],
  dmText: "",
};

export function RulesView() {
  const [rules, setRules] = useState<RuleJson[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setRules(await api<RuleJson[]>("/api/rules"));
      setError(null);
    } catch (reason) {
      setError((reason as Error).message);
    }
  }

  useEffect(() => {
    let active = true;
    api<RuleJson[]>("/api/rules").then(
      (loaded) => active && setRules(loaded),
      (reason: Error) => active && setError(reason.message),
    );
    return () => {
      active = false;
    };
  }, []);

  async function change(run: () => Promise<unknown>) {
    setBusy(true);
    try {
      await run();
      setDeleting(null);
      await load();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <RuleForm
        ruleId={editing.id}
        start={editing.start}
        onClose={() => setEditing(null)}
        onSaved={async () => {
          setEditing(null);
          await load();
        }}
      />
    );
  }

  const hasRules = rules !== null && rules.length > 0;
  return (
    <Page
      title="Rules"
      intro="When a comment matches a rule, PingBack replies publicly and sends one DM. The first match wins."
      action={
        hasRules && (
          <Button icon="plus" onClick={() => setEditing({ id: null, start: blankRule })}>
            New rule
          </Button>
        )
      }
    >
      {error && (
        <>
          <Notice tone="error">{error}</Notice>
          <Button look="secondary" icon="retry" className="self-start px-5" onClick={load}>
            Try again
          </Button>
        </>
      )}
      {!rules && !error && <Loading rows={3} />}
      {rules?.length === 0 && (
        <EmptyState
          icon="bolt"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => setEditing({ id: null, start: starterRule })}>Start with the price rule</Button>
              <Button look="secondary" onClick={() => setEditing({ id: null, start: blankRule })}>
                Write my own
              </Button>
            </div>
          }
        >
          <h2 className="text-xl font-bold">No rules yet</h2>
          <p className="mt-2">
            Start with a ready-made price rule, or write your own. A new rule stays off until you turn it on.
          </p>
        </EmptyState>
      )}
      {hasRules && (
        <ol className="flex max-w-5xl flex-col gap-4">
          {rules.map((rule) => (
            <li key={rule.id} className="flex gap-4 rounded-4xl bg-surface p-5 lg:p-7">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-accent-soft text-lg font-bold text-accent-deep">
                <span className="sr-only">Order </span>
                {rule.priority}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="min-w-0 text-xl leading-tight font-bold break-words">{rule.name}</h2>
                  <OnOffBadge isOn={rule.enabled} />
                </div>
                <dl className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1fr)_12rem]">
                  <div>
                    <dt className="text-sm text-muted">{matchLabels[rule.matchType]}</dt>
                    <dd className="mt-1 flex flex-wrap gap-1.5">
                      {rule.matchType === "ANY"
                        ? "No keywords needed"
                        : rule.keywords.map((keyword) => (
                            <span key={keyword} className="max-w-full rounded-full bg-sunk px-3 py-0.5 break-words">
                              {keyword}
                            </span>
                          ))}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted">Posts</dt>
                    <dd className="mt-1 font-medium">{rule.allMedia ? "All posts" : `${rule.mediaIds.length} selected`}</dd>
                  </div>
                </dl>
                {deleting === rule.id ? (
                  <ConfirmBox
                    question="Delete this rule?"
                    yes="Yes, delete"
                    no="Keep it"
                    busy={busy}
                    onYes={() => change(() => api(`/api/rules/${rule.id}`, { method: "DELETE" }))}
                    onNo={() => setDeleting(null)}
                  >
                    Its past activity stays in the log.
                  </ConfirmBox>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      look={rule.enabled ? "secondary" : "primary"}
                      disabled={busy}
                      onClick={() =>
                        change(() => api(`/api/rules/${rule.id}`, { method: "PATCH", body: { enabled: !rule.enabled } }))
                      }
                    >
                      {rule.enabled ? "Turn off" : "Turn on"}
                    </Button>
                    <Button
                      look="secondary"
                      icon="pencil"
                      disabled={busy}
                      onClick={() => setEditing({ id: rule.id, start: toInput(rule) })}
                    >
                      Edit
                    </Button>
                    <Button look="quiet" className="px-3" disabled={busy} onClick={() => setDeleting(rule.id)}>
                      Delete
                    </Button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </Page>
  );
}

function toInput(rule: RuleJson): RuleInput {
  const { name, enabled, allMedia, mediaIds, matchType, keywords, publicReplies, dmText, priority } = rule;
  return { name, enabled, allMedia, mediaIds, matchType, keywords, publicReplies, dmText, priority };
}
