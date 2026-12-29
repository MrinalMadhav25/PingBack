"use client";

import { useState, type FormEvent } from "react";
import { PostPicker } from "@/components/rules/post-picker";
import { BackButton, Button, Card, Choice, ErrorText, Input, Notice, Page, Textarea } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { MAX_DM_BYTES, MAX_KEYWORDS, MAX_PUBLIC_REPLIES } from "@/config/limits";
import { api, ClientApiError } from "@/lib/client-api";
import type { RuleInput } from "@/lib/rule-input";
import { byteLength } from "@/lib/text";

export const matchLabels: Record<RuleInput["matchType"], string> = {
  CONTAINS: "Contains the keyword anywhere",
  EXACT_WORD: "Has the keyword as a whole word",
  ANY: "Any comment",
};

/** The keywords plus the ones just typed. Several can be typed at once, with commas between them. */
const withTyped = (keywords: string[], typed: string) => [
  ...new Set([...keywords, ...typed.split(/[,\n]/).map((word) => word.trim()).filter(Boolean)]),
];

export function RuleForm({
  ruleId,
  start,
  onClose,
  onSaved,
}: {
  ruleId: string | null;
  start: RuleInput;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(start.name);
  const [enabled, setEnabled] = useState(start.enabled);
  const [matchType, setMatchType] = useState(start.matchType);
  const [keywords, setKeywords] = useState(start.keywords);
  const [typed, setTyped] = useState("");
  const [allMedia, setAllMedia] = useState(start.allMedia);
  const [mediaIds, setMediaIds] = useState(start.mediaIds);
  const [replies, setReplies] = useState(start.publicReplies.length ? start.publicReplies : [""]);
  const [dmText, setDmText] = useState(start.dmText);
  const [priority, setPriority] = useState(String(start.priority));
  const [error, setError] = useState<ClientApiError | null>(null);
  const [saving, setSaving] = useState(false);

  // A list error can point at one entry, such as "keywords.2".
  const fieldError = (field: string) =>
    Object.entries(error?.fields ?? {}).find(([key]) => key === field || key.startsWith(`${field}.`))?.[1];
  const dmBytes = byteLength(dmText.trim());

  function addTyped() {
    setKeywords(withTyped(keywords, typed));
    setTyped("");
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    // A keyword that was typed but not added still counts.
    addTyped();
    const body: RuleInput = {
      name,
      enabled,
      matchType,
      keywords: matchType === "ANY" ? [] : withTyped(keywords, typed),
      allMedia,
      mediaIds: allMedia ? [] : mediaIds,
      publicReplies: replies.map((reply) => reply.trim()).filter(Boolean),
      dmText,
      priority: Number(priority),
    };
    try {
      await api(ruleId ? `/api/rules/${ruleId}` : "/api/rules", { method: ruleId ? "PATCH" : "POST", body });
      await onSaved();
    } catch (reason) {
      setError(reason as ClientApiError);
      setSaving(false);
    }
  }

  return (
    <Page
      title={ruleId ? start.name || "Edit rule" : "New rule"}
      above={<BackButton onClick={onClose}>Back to rules</BackButton>}
    >
      <form onSubmit={onSubmit} className="flex max-w-4xl flex-col gap-5">
        <Card title="Rule">
          <Input
            label="Name"
            hint="Only you see this."
            error={fieldError("name")}
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </Card>

        <Card title="A comment matches when it">
          <div role="radiogroup" aria-label="A comment matches when it">
            {(Object.keys(matchLabels) as RuleInput["matchType"][]).map((value) => (
              <Choice
                key={value}
                type="radio"
                name="match"
                value={value}
                label={matchLabels[value]}
                checked={matchType === value}
                onChange={() => setMatchType(value)}
              />
            ))}
          </div>
          {matchType !== "ANY" && (
            <>
              {keywords.length > 0 && (
                <ul aria-label="Keywords" className="flex flex-wrap gap-2">
                  {keywords.map((keyword) => (
                    <li
                      key={keyword}
                      className="flex max-w-full items-center rounded-full bg-accent-soft pl-4 font-medium text-accent-deep"
                    >
                      <span className="min-w-0 break-words">{keyword}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${keyword}`}
                        onClick={() => setKeywords(keywords.filter((other) => other !== keyword))}
                        className="grid size-11 shrink-0 place-items-center rounded-full"
                      >
                        <Icon name="close" className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Input
                    label="Add a keyword"
                    value={typed}
                    onChange={(event) => setTyped(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                      event.preventDefault();
                      addTyped();
                    }}
                  />
                </div>
                <Button look="secondary" className="min-h-12 px-5" disabled={!typed.trim()} onClick={addTyped}>
                  Add
                </Button>
              </div>
              <p className="text-sm text-muted">
                {keywords.length} of {MAX_KEYWORDS} keywords. Capital letters do not matter.
              </p>
              {fieldError("keywords") && <ErrorText>{fieldError("keywords")}</ErrorText>}
            </>
          )}
        </Card>

        <Card title="Posts">
          <div role="radiogroup" aria-label="Posts">
            <Choice
              type="radio"
              name="posts"
              label="All posts and Reels, including new ones"
              checked={allMedia}
              onChange={() => setAllMedia(true)}
            />
            <Choice
              type="radio"
              name="posts"
              label="Only the ones I choose"
              checked={!allMedia}
              onChange={() => setAllMedia(false)}
            />
          </div>
          {!allMedia && <PostPicker selected={mediaIds} onChange={setMediaIds} />}
          {fieldError("mediaIds") && <ErrorText>{fieldError("mediaIds")}</ErrorText>}
        </Card>

        <Card title="Public replies">
          <p className="text-muted">Up to {MAX_PUBLIC_REPLIES}. PingBack picks one at random.</p>
          {replies.map((reply, index) => (
            <div key={index} className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Textarea
                  label={`Reply ${index + 1}`}
                  rows={2}
                  value={reply}
                  onChange={(event) =>
                    setReplies(replies.map((other, place) => (place === index ? event.target.value : other)))
                  }
                  required={index === 0}
                />
              </div>
              {replies.length > 1 && (
                <button
                  type="button"
                  aria-label={`Remove reply ${index + 1}`}
                  onClick={() => setReplies(replies.filter((_, place) => place !== index))}
                  className="grid size-11 shrink-0 place-items-center rounded-full text-danger hover:bg-danger-soft"
                >
                  <Icon name="bin" />
                </button>
              )}
            </div>
          ))}
          {fieldError("publicReplies") && <ErrorText>{fieldError("publicReplies")}</ErrorText>}
          {replies.length < MAX_PUBLIC_REPLIES && (
            <Button look="secondary" icon="plus" className="self-start px-5" onClick={() => setReplies([...replies, ""])}>
              Add a reply
            </Button>
          )}
        </Card>

        <Card title="DM">
          <Textarea
            label="DM text"
            hint={`${dmBytes} of ${MAX_DM_BYTES} bytes. Hindi letters and emoji use 3 to 4 bytes each.`}
            error={dmBytes > MAX_DM_BYTES ? `${dmBytes} bytes. Instagram allows ${MAX_DM_BYTES}.` : fieldError("dmText")}
            rows={10}
            value={dmText}
            onChange={(event) => setDmText(event.target.value)}
            required
          />
        </Card>

        <Card title="Order and status">
          <div className="max-w-xs">
            <Input
              label="Order"
              hint="Rules with a lower number are checked first."
              error={fieldError("priority")}
              type="number"
              min={1}
              max={999}
              value={priority}
              onChange={(event) => setPriority(event.target.value)}
              required
            />
          </div>
          <Choice
            type="checkbox"
            label="Turn this rule on."
            note="It answers only comments made after that."
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
          />
        </Card>

        {error && <Notice tone="error">{error.message}</Notice>}
        <div className="flex flex-wrap gap-2 rounded-4xl bg-surface p-3 lg:p-4">
          <Button type="submit" className="px-8" disabled={saving || dmBytes > MAX_DM_BYTES}>
            {saving ? "Saving..." : "Save rule"}
          </Button>
          <Button look="secondary" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Page>
  );
}
