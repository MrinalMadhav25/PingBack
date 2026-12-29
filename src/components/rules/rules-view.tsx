"use client";

import { useEffect, useState } from "react";
import { RuleForm } from "@/components/rules/rule-form";
import { Button, Card, Notice } from "@/components/ui";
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

const matchLabels = { CONTAINS: "Contains", EXACT_WORD: "Whole word", ANY: "Any comment" };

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

  return (
    <div className="mt-6 space-y-6">
      {error && (
        <div className="space-y-3">
          <Notice tone="error">{error}</Notice>
          <Button look="secondary" onClick={load}>
            Try again
          </Button>
        </div>
      )}
      {!rules && !error && <p>Loading...</p>}
      {rules?.length === 0 && (
        <Card title="No rules yet">
          <p>Start with a ready-made price rule, or write your own. A new rule stays off until you turn it on.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => setEditing({ id: null, start: starterRule })}>Start with the price rule</Button>
            <Button look="secondary" onClick={() => setEditing({ id: null, start: blankRule })}>
              Write my own
            </Button>
          </div>
        </Card>
      )}
      {rules && rules.length > 0 && (
        <>
          <Button onClick={() => setEditing({ id: null, start: blankRule })}>New rule</Button>
          <ul className="space-y-4">
            {rules.map((rule) => (
              <li key={rule.id} className="rounded-lg border border-line bg-surface p-5 text-sm">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="min-w-0 break-words text-base font-semibold">{rule.name}</h2>
                  <span className={rule.enabled ? "text-success" : "text-muted"}>{rule.enabled ? "On" : "Off"}</span>
                  <div className="ml-auto flex flex-wrap gap-2">
                    <Button
                      look="secondary"
                      disabled={busy}
                      onClick={() =>
                        change(() =>
                          api(`/api/rules/${rule.id}`, { method: "PATCH", body: { enabled: !rule.enabled } }),
                        )
                      }
                    >
                      {rule.enabled ? "Turn off" : "Turn on"}
                    </Button>
                    <Button
                      look="secondary"
                      disabled={busy}
                      onClick={() => setEditing({ id: rule.id, start: toInput(rule) })}
                    >
                      Edit
                    </Button>
                    <Button look="danger" disabled={busy} onClick={() => setDeleting(rule.id)}>
                      Delete
                    </Button>
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1">
                  <dt className="text-muted">Matches</dt>
                  <dd className="break-words">
                    {matchLabels[rule.matchType]}
                    {rule.matchType !== "ANY" && `: ${rule.keywords.join(", ")}`}
                  </dd>
                  <dt className="text-muted">Posts</dt>
                  <dd>{rule.allMedia ? "All posts" : `${rule.mediaIds.length} selected`}</dd>
                  <dt className="text-muted">Order</dt>
                  <dd>{rule.priority}</dd>
                </dl>
                {deleting === rule.id && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4" role="alert">
                    <p className="mr-2">Delete this rule? Its past activity stays in the log.</p>
                    <Button
                      look="danger"
                      disabled={busy}
                      onClick={() => change(() => api(`/api/rules/${rule.id}`, { method: "DELETE" }))}
                    >
                      Yes, delete
                    </Button>
                    <Button look="secondary" disabled={busy} onClick={() => setDeleting(null)}>
                      Keep it
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function toInput(rule: RuleJson): RuleInput {
  const { name, enabled, allMedia, mediaIds, matchType, keywords, publicReplies, dmText, priority } = rule;
  return { name, enabled, allMedia, mediaIds, matchType, keywords, publicReplies, dmText, priority };
}
