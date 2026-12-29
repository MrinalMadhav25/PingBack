"use client";

import { useRef, useState } from "react";
import { Button, Notice, Select, Textarea } from "@/components/ui";
import type { PostType } from "@/generated/prisma/enums";
import { captionLanguages, captionTones } from "@/lib/caption-input";
import { api, ClientApiError } from "@/lib/client-api";
import type { CaptionOption } from "@/lib/llm/captions";

const places = { caption: "In the caption", comment: "In the first comment", none: "Leave them out" };
type Place = keyof typeof places;

type Props = {
  postType: PostType;
  hasCaption: boolean;
  hasFirstComment: boolean;
  onUse: (text: { caption: string; firstComment?: string }) => void;
};

/** Fills the text boxes with an AI suggestion. Nothing is saved or published here. */
export function CaptionHelper({ postType, hasCaption, hasFirstComment, onUse }: Props) {
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [language, setLanguage] = useState("en");
  const [tone, setTone] = useState("warm");
  const [place, setPlace] = useState<Place>("caption");
  const [options, setOptions] = useState<CaptionOption[]>([]);
  const [asking, setAsking] = useState<number | null>(null);
  const [used, setUsed] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const isSending = useRef(false);

  async function suggest() {
    if (isSending.current) return;
    isSending.current = true;
    setBusy(true);
    setError(null);
    setProblem(undefined);
    try {
      const body = { postType, description, language, tone };
      const found = await api<{ options: CaptionOption[] }>("/api/captions", { method: "POST", body });
      setOptions(found.options);
      setAsking(null);
      setUsed(null);
    } catch (reason) {
      const field = reason instanceof ClientApiError ? reason.fields.description : undefined;
      if (field) setProblem(field);
      else setError((reason as Error).message);
    } finally {
      isSending.current = false;
      setBusy(false);
    }
  }

  const replaces = [hasCaption && "caption", place === "comment" && hasFirstComment && "first comment"].filter(Boolean).join(" and ");

  function use(index: number) {
    const { caption, hashtags } = options[index];
    const tags = hashtags.map((tag) => `#${tag}`).join(" ");
    if (place === "comment") onUse({ caption, firstComment: tags });
    else onUse({ caption: place === "caption" && tags ? `${caption}\n\n${tags}` : caption });
    setAsking(null);
    setUsed(index);
  }

  if (!open) {
    return (
      <Button look="secondary" onClick={() => setOpen(true)}>
        Get caption ideas
      </Button>
    );
  }
  return (
    <section aria-label="Caption ideas" className="space-y-4 rounded-md border border-line p-4">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-medium">Caption ideas</h2>
        <button type="button" onClick={() => setOpen(false)} className="text-muted hover:underline">
          Hide
        </button>
      </div>
      <Textarea
        label="What is the post about?"
        name="description"
        rows={2}
        maxLength={500}
        value={description}
        hint="For example: chocolate truffle cake for a birthday, with gold leaf. The AI cannot see your photo."
        error={problem}
        onChange={(event) => setDescription(event.target.value)}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Select label="Language" name="language" options={captionLanguages} value={language} onChange={(event) => setLanguage(event.target.value)} />
        <Select label="Tone" name="tone" options={captionTones} value={tone} onChange={(event) => setTone(event.target.value)} />
        <Select
          label="Hashtags"
          name="place"
          options={places}
          value={place}
          onChange={(event) => {
            setPlace(event.target.value as Place);
            setAsking(null);
            setUsed(null);
          }}
        />
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <Button look={options.length > 0 ? "secondary" : "primary"} disabled={busy} onClick={suggest}>
        {busy ? "Writing..." : options.length > 0 ? "Suggest others" : "Suggest captions"}
      </Button>
      <ul className={`space-y-3 ${busy ? "opacity-50" : ""}`}>
        {options.map(({ caption, hashtags }, index) => (
          <li key={index} className="rounded-md border border-line bg-background p-3">
            <p className="whitespace-pre-wrap break-words">{caption}</p>
            <p className="mt-2 break-words text-muted">{hashtags.map((tag) => `#${tag}`).join(" ")}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {asking === index ? (
                <>
                  <p>Replace the {replaces} you already have?</p>
                  <Button className="py-1" onClick={() => use(index)}>
                    Yes, replace
                  </Button>
                  <Button look="secondary" className="py-1" onClick={() => setAsking(null)}>
                    Keep mine
                  </Button>
                </>
              ) : (
                <Button
                  look="secondary"
                  className="py-1"
                  disabled={busy}
                  aria-label={`Use caption ${index + 1}`}
                  onClick={() => (replaces ? setAsking(index) : use(index))}
                >
                  Use this
                </Button>
              )}
              {used === index && <p role="status" className="text-success">Added below. You can edit it.</p>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
