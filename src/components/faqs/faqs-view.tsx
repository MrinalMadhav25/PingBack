"use client";

import { useState, type FormEvent } from "react";
import {
  Badge,
  Button,
  Choice,
  ConfirmBox,
  EmptyState,
  Input,
  Loading,
  Notice,
  OnOffBadge,
  Textarea,
} from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { usePolling } from "@/components/use-polling";
import { api, type ClientApiError } from "@/lib/client-api";
import { MAX_ANSWER_CHARS, MAX_ENABLED_FAQS, MAX_QUESTION_CHARS, type FaqInput, type FaqPatch } from "@/lib/faq-input";
import type { FaqItem } from "@/lib/services/faqs";

const blank: FaqInput = { question: "", answer: "", enabled: true, alwaysHandover: false };

export function FaqsView() {
  const [faqs, setFaqs] = useState<FaqItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** An ID, or "new". */
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setFaqs(await api<FaqItem[]>("/api/faqs"));
    } catch (reason) {
      setError((reason as Error).message);
    }
  }
  usePolling(load, 30_000);

  async function change(id: string, init: { method: "PATCH" | "DELETE"; body?: FaqPatch }) {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/faqs/${encodeURIComponent(id)}`, init);
      setDeleting(null);
      await load();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const closeForm = async () => {
    setEditing(null);
    await load();
  };

  if (!faqs) return error ? <Notice tone="error">{error}</Notice> : <Loading />;

  const add = (
    <Button icon="plus" disabled={editing !== null} onClick={() => setEditing("new")}>
      Add FAQ
    </Button>
  );
  return (
    <div className="flex max-w-4xl flex-col gap-4">
      {error && <Notice tone="error">{error}</Notice>}
      {faqs.length > 0 && (
        <div className="flex flex-wrap items-center gap-4">
          {add}
          <p className="font-semibold">
            {faqs.filter((faq) => faq.enabled).length} of at most {MAX_ENABLED_FAQS} are on
          </p>
        </div>
      )}
      {editing === "new" && <FaqForm start={blank} onSaved={closeForm} onCancel={() => setEditing(null)} />}
      {faqs.length === 0 && editing === null && (
        <EmptyState icon="help" action={add}>
          No FAQs yet.
        </EmptyState>
      )}
      <ul className="flex flex-col gap-4">
        {faqs.map((faq, index) => (
          <li key={faq.id}>
            {editing === faq.id ? (
              <FaqForm id={faq.id} isProtected={faq.isProtected} start={faq} onSaved={closeForm} onCancel={() => setEditing(null)} />
            ) : (
              <article className="flex flex-col gap-3 rounded-4xl bg-surface p-5 lg:p-7">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="min-w-0 text-lg leading-tight font-bold break-words">{faq.question}</h2>
                  <OnOffBadge isOn={faq.enabled} />
                  {faq.alwaysHandover && (
                    <Badge tone="warn" icon="people">
                      Always goes to you
                    </Badge>
                  )}
                </div>
                <p className="max-w-3xl break-words whitespace-pre-wrap">{faq.answer}</p>
                {faq.warnings.map((warning) => (
                  <p key={warning} className="flex items-start gap-2 font-medium text-warn">
                    <Icon name="warning" className="mt-0.5 size-5" />
                    <span className="min-w-0 break-words">{warning}</span>
                  </p>
                ))}
                {faq.isProtected && (
                  <p className="flex items-start gap-2 text-muted">
                    <Icon name="lock" className="mt-0.5 size-5" />
                    Stays on, because allergy answers must be safe.
                  </p>
                )}
                {deleting === faq.id ? (
                  <ConfirmBox
                    question="Delete this FAQ?"
                    yes="Yes, delete"
                    no="Keep"
                    busy={busy}
                    onYes={() => change(faq.id, { method: "DELETE" })}
                    onNo={() => setDeleting(null)}
                  />
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button look="secondary" icon="pencil" disabled={busy || editing !== null} onClick={() => setEditing(faq.id)}>
                      Edit
                    </Button>
                    <Button
                      look="secondary"
                      icon="up"
                      className="px-4"
                      aria-label={`Move up: ${faq.question}`}
                      disabled={busy || index === 0}
                      onClick={() => change(faq.id, { method: "PATCH", body: { move: "up" } })}
                    >
                      Up
                    </Button>
                    <Button
                      look="secondary"
                      icon="down"
                      className="px-4"
                      aria-label={`Move down: ${faq.question}`}
                      disabled={busy || index === faqs.length - 1}
                      onClick={() => change(faq.id, { method: "PATCH", body: { move: "down" } })}
                    >
                      Down
                    </Button>
                    {!faq.isProtected && (
                      <>
                        <Button
                          look={faq.enabled ? "secondary" : "primary"}
                          disabled={busy}
                          onClick={() => change(faq.id, { method: "PATCH", body: { enabled: !faq.enabled } })}
                        >
                          {faq.enabled ? "Turn off" : "Turn on"}
                        </Button>
                        <Button look="quiet" className="px-3" disabled={busy} onClick={() => setDeleting(faq.id)}>
                          Delete
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </article>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

type FormProps = {
  id?: string;
  isProtected?: boolean;
  start: FaqInput;
  onSaved: () => Promise<void>;
  onCancel: () => void;
};

function FaqForm({ id, isProtected, start, onSaved, onCancel }: FormProps) {
  const [question, setQuestion] = useState(start.question);
  const [answer, setAnswer] = useState(start.answer);
  const [alwaysHandover, setAlwaysHandover] = useState(start.alwaysHandover);
  const [problem, setProblem] = useState<ClientApiError | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      const body = { question, answer, alwaysHandover, ...(!id && { enabled: true }) };
      await api(id ? `/api/faqs/${encodeURIComponent(id)}` : "/api/faqs", { method: id ? "PATCH" : "POST", body });
      await onSaved();
    } catch (reason) {
      setProblem(reason as ClientApiError);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4 rounded-4xl border-2 border-accent bg-surface p-5 lg:p-7">
      <h2 className="text-xl font-bold">{id ? "Edit FAQ" : "New FAQ"}</h2>
      <Input
        label="Question"
        name="question"
        required
        maxLength={MAX_QUESTION_CHARS}
        value={question}
        hint={`Up to ${MAX_QUESTION_CHARS} characters.`}
        error={problem?.fields.question}
        onChange={(event) => setQuestion(event.target.value)}
      />
      <Textarea
        label="Answer"
        name="answer"
        required
        rows={4}
        maxLength={MAX_ANSWER_CHARS}
        value={answer}
        hint={`${answer.length} of ${MAX_ANSWER_CHARS} characters. The bot says this in its own words.`}
        error={problem?.fields.answer}
        onChange={(event) => setAnswer(event.target.value)}
      />
      {!isProtected && (
        <Choice
          type="checkbox"
          label="After this answer, hand the chat to me"
          checked={alwaysHandover}
          onChange={(event) => setAlwaysHandover(event.target.checked)}
        />
      )}
      {problem && <Notice tone="error">{problem.message}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="px-8" disabled={busy}>
          {busy ? "Saving..." : "Save"}
        </Button>
        <Button look="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
