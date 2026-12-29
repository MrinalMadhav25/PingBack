"use client";

import { useRef, useState } from "react";
import { Button, ConfirmBox, Notice, Select, Textarea } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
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

  return (
    <section aria-label="Caption ideas" className="flex flex-col gap-4 rounded-4xl bg-accent-soft p-5 lg:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl font-bold text-accent-deep">
          <Icon name="sparkle" />
          Caption ideas
        </h2>
        {open ? (
          <button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-full px-5 font-semibold text-accent-deep hover:bg-surface">
            Hide
          </button>
        ) : (
          <Button onClick={() => setOpen(true)}>Get caption ideas</Button>
        )}
      </div>
      {open && (
        <>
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
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-3">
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
          <Button
            look={options.length > 0 ? "secondary" : "primary"}
            icon={options.length > 0 && !busy ? "retry" : undefined}
            className="self-start px-5"
            disabled={busy}
            onClick={suggest}
          >
            {busy ? "Writing..." : options.length > 0 ? "Suggest others" : "Suggest captions"}
          </Button>
          <ul className={`grid grid-cols-[minmax(0,1fr)] gap-3 empty:hidden 2xl:grid-cols-3 ${busy ? "opacity-50" : ""}`}>
            {options.map(({ caption, hashtags }, index) => (
              <li key={index} className="flex min-w-0 flex-col gap-2 rounded-3xl bg-surface p-4">
                <p className="break-words whitespace-pre-wrap">{caption}</p>
                <p className="break-words text-accent">{hashtags.map((tag) => `#${tag}`).join(" ")}</p>
                <div className="mt-auto flex flex-col items-start gap-2">
                  {asking === index ? (
                    <ConfirmBox
                      question={`Replace the ${replaces} you already have?`}
                      yes="Yes, replace"
                      no="Keep mine"
                      look="primary"
                      busy={busy}
                      onYes={() => use(index)}
                      onNo={() => setAsking(null)}
                    />
                  ) : (
                    <Button
                      look="secondary"
                      disabled={busy}
                      aria-label={`Use caption ${index + 1}`}
                      onClick={() => (replaces ? setAsking(index) : use(index))}
                    >
                      Use this
                    </Button>
                  )}
                  {used === index && (
                    <p role="status" className="flex items-center gap-2 font-semibold text-ok">
                      <Icon name="check" />
                      Added below. You can edit it.
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
