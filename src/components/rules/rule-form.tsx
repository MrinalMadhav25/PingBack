"use client";

import { useState, type FormEvent } from "react";
import { PostPicker } from "@/components/rules/post-picker";
import { Button, Input, Notice, Select, Textarea } from "@/components/ui";
import { MAX_DM_BYTES, MAX_PUBLIC_REPLIES } from "@/config/limits";
import { api, ClientApiError } from "@/lib/client-api";
import type { RuleInput } from "@/lib/rule-input";
import { byteLength } from "@/lib/text";

const matchOptions = {
  CONTAINS: "Contains the keyword anywhere",
  EXACT_WORD: "Has the keyword as a whole word",
  ANY: "Any comment",
};

const split = (text: string, by: RegExp) => text.split(by).map((part) => part.trim()).filter(Boolean);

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
  const [keywords, setKeywords] = useState(start.keywords.join(", "));
  const [allMedia, setAllMedia] = useState(start.allMedia);
  const [mediaIds, setMediaIds] = useState(start.mediaIds);
  const [replies, setReplies] = useState(start.publicReplies.join("\n"));
  const [dmText, setDmText] = useState(start.dmText);
  const [priority, setPriority] = useState(String(start.priority));
  const [error, setError] = useState<ClientApiError | null>(null);
  const [saving, setSaving] = useState(false);

  // A list error can point at one entry, such as "keywords.2".
  const fieldError = (field: string) =>
    Object.entries(error?.fields ?? {}).find(([key]) => key === field || key.startsWith(`${field}.`))?.[1];
  const dmBytes = byteLength(dmText.trim());

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const body: RuleInput = {
      name,
      enabled,
      matchType,
      keywords: matchType === "ANY" ? [] : split(keywords, /[,\n]/),
      allMedia,
      mediaIds: allMedia ? [] : mediaIds,
      publicReplies: split(replies, /\n/),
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
    <form onSubmit={onSubmit} className="mt-6 space-y-5 rounded-lg border border-line bg-surface p-5">
      <h2 className="font-semibold">{ruleId ? "Edit rule" : "New rule"}</h2>
      <Input
        label="Name"
        hint="Only you see this."
        error={fieldError("name")}
        value={name}
        onChange={(event) => setName(event.target.value)}
        required
      />
      <Select
        label="A comment matches when it"
        options={matchOptions}
        value={matchType}
        onChange={(event) => setMatchType(event.target.value as RuleInput["matchType"])}
      />
      {matchType !== "ANY" && (
        <Textarea
          label="Keywords"
          hint="Separate them with commas. Capital letters do not matter."
          error={fieldError("keywords")}
          rows={2}
          value={keywords}
          onChange={(event) => setKeywords(event.target.value)}
        />
      )}
      <fieldset className="text-sm">
        <legend className="font-medium">Posts</legend>
        <label className="mt-2 flex items-center gap-2">
          <input type="radio" name="posts" checked={allMedia} onChange={() => setAllMedia(true)} />
          All posts and Reels, including new ones
        </label>
        <label className="mt-1 flex items-center gap-2">
          <input type="radio" name="posts" checked={!allMedia} onChange={() => setAllMedia(false)} />
          Only the ones I choose
        </label>
        {!allMedia && <PostPicker selected={mediaIds} onChange={setMediaIds} />}
        {fieldError("mediaIds") && <p className="mt-1 text-danger">{fieldError("mediaIds")}</p>}
      </fieldset>
      <Textarea
        label="Public replies"
        hint={`One per line, up to ${MAX_PUBLIC_REPLIES}. PingBack picks one at random.`}
        error={fieldError("publicReplies")}
        rows={4}
        value={replies}
        onChange={(event) => setReplies(event.target.value)}
        required
      />
      <Textarea
        label="DM text"
        hint={`${dmBytes} of ${MAX_DM_BYTES} bytes. Hindi letters and emoji use 3 to 4 bytes each.`}
        error={dmBytes > MAX_DM_BYTES ? `${dmBytes} bytes. Instagram allows ${MAX_DM_BYTES}.` : fieldError("dmText")}
        rows={10}
        value={dmText}
        onChange={(event) => setDmText(event.target.value)}
        required
      />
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
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
        Turn this rule on. It answers only comments made after that.
      </label>
      {error && <Notice tone="error">{error.message}</Notice>}
      <div className="flex gap-2">
        <Button type="submit" disabled={saving || dmBytes > MAX_DM_BYTES}>
          {saving ? "Saving..." : "Save rule"}
        </Button>
        <Button look="secondary" disabled={saving} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
