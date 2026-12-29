"use client";

import { useState, type FormEvent } from "react";
import { Button, Input, Notice, Textarea } from "@/components/ui";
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

  if (!faqs) {
    return <div className="mt-6 text-sm">{error ? <Notice tone="error">{error}</Notice> : <p>Loading...</p>}</div>;
  }
  return (
    <div className="mt-6 space-y-4 text-sm">
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap items-center gap-4">
        <Button disabled={editing !== null} onClick={() => setEditing("new")}>
          Add FAQ
        </Button>
        <p className="text-muted">
          {faqs.filter((faq) => faq.enabled).length} of at most {MAX_ENABLED_FAQS} are on
        </p>
      </div>
      {editing === "new" && <FaqForm start={blank} onSaved={closeForm} onCancel={() => setEditing(null)} />}
      {faqs.length === 0 && editing === null && <p className="text-muted">No FAQs yet.</p>}
      <ul className="space-y-4">
        {faqs.map((faq, index) => (
          <li key={faq.id}>
            {editing === faq.id ? (
              <FaqForm id={faq.id} isProtected={faq.isProtected} start={faq} onSaved={closeForm} onCancel={() => setEditing(null)} />
            ) : (
              <article className="rounded-lg border border-line bg-surface p-5">
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <h2 className="min-w-0 font-semibold break-words">{faq.question}</h2>
                  <span className={faq.enabled ? "text-success" : "text-muted"}>{faq.enabled ? "On" : "Off"}</span>
                  {faq.alwaysHandover && <span className="text-warning">Always goes to you</span>}
                </div>
                <p className="mt-2 whitespace-pre-wrap break-words">{faq.answer}</p>
                {faq.warnings.map((warning) => (
                  <p key={warning} className="mt-2 text-warning">
                    {warning}
                  </p>
                ))}
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button look="secondary" disabled={busy || editing !== null} onClick={() => setEditing(faq.id)}>
                    Edit
                  </Button>
                  <Button
                    look="secondary"
                    aria-label={`Move up: ${faq.question}`}
                    disabled={busy || index === 0}
                    onClick={() => change(faq.id, { method: "PATCH", body: { move: "up" } })}
                  >
                    Up
                  </Button>
                  <Button
                    look="secondary"
                    aria-label={`Move down: ${faq.question}`}
                    disabled={busy || index === faqs.length - 1}
                    onClick={() => change(faq.id, { method: "PATCH", body: { move: "down" } })}
                  >
                    Down
                  </Button>
                  {faq.isProtected ? (
                    <p className="self-center text-muted">Stays on, because allergy answers must be safe.</p>
                  ) : (
                    <>
                      <Button
                        look="secondary"
                        disabled={busy}
                        onClick={() => change(faq.id, { method: "PATCH", body: { enabled: !faq.enabled } })}
                      >
                        {faq.enabled ? "Turn off" : "Turn on"}
                      </Button>
                      {deleting === faq.id ? (
                        <>
                          <Button look="danger" disabled={busy} onClick={() => change(faq.id, { method: "DELETE" })}>
                            Yes, delete
                          </Button>
                          <Button look="secondary" disabled={busy} onClick={() => setDeleting(null)}>
                            Keep
                          </Button>
                        </>
                      ) : (
                        <Button look="danger" disabled={busy} onClick={() => setDeleting(faq.id)}>
                          Delete
                        </Button>
                      )}
                    </>
                  )}
                </div>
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
    <form onSubmit={save} className="space-y-4 rounded-lg border border-accent bg-surface p-5">
      <Input
        label="Question"
        name="question"
        required
        maxLength={MAX_QUESTION_CHARS}
        value={question}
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
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={alwaysHandover} onChange={(event) => setAlwaysHandover(event.target.checked)} />
          After this answer, hand the chat to me
        </label>
      )}
      {problem && <Notice tone="error">{problem.message}</Notice>}
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving..." : "Save"}
        </Button>
        <Button look="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
