"use client";

import { useEffect, useRef, useState } from "react";
import { CaptionHelper } from "@/components/posts/caption-helper";
import { PostCard, type Post } from "@/components/posts/post-card";
import { PhonePreview } from "@/components/posts/phone-preview";
import { Thumbnail } from "@/components/posts/thumbnail";
import { useMediaItems, type EditorItem } from "@/components/posts/use-media-items";
import {
  BackButton,
  Button,
  buttonClass,
  Card,
  Choice,
  ConfirmBox,
  ErrorText,
  Input,
  Loading,
  MoveButton,
  Notice,
  Page,
  Textarea,
} from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { usePolling } from "@/components/use-polling";
import { postTypeLabels } from "@/config/labels";
import { postTypeIcons } from "@/config/tones";
import type { PostType } from "@/generated/prisma/enums";
import { api, ClientApiError } from "@/lib/client-api";
import { countHashtags, countProblem, isPast, MAX_CAPTION_CHARS, textProblems, type PostInput } from "@/lib/post-rules";
import { parseIst, toIstField } from "@/lib/time";

const hints: Record<PostType, string> = {
  IMAGE: "One JPEG or PNG up to 8 MB, between 4:5 portrait and 1.91:1 landscape.",
  REEL: "One MP4 or MOV up to 50 MB, 3 seconds to 15 minutes, best at 9:16. Use H.264 video and AAC sound.",
  STORY: "One photo, or a video of 3 to 60 seconds, best at 9:16. Instagram shows no caption with a story.",
  CAROUSEL: "2 to 10 photos or videos of up to 60 seconds. Instagram crops all of them like the first one.",
};

type EditorProps = { id: string | null; date: string | null; backLabel: string; onClose: () => void };

export function PostEditor({ id, date, backLabel, onClose }: EditorProps) {
  const [post, setPost] = useState<Post | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    api<Post>(`/api/posts/${encodeURIComponent(id)}`).then(
      (loaded) => active && setPost(loaded),
      (reason: Error) => active && setError(reason.message),
    );
    return () => {
      active = false;
    };
  }, [id]);

  return (
    <Page
      title={!id ? "New post" : post && !canEdit(post) ? "Post" : "Edit post"}
      above={<BackButton onClick={onClose}>{backLabel}</BackButton>}
    >
      {error && <Notice tone="error">{error}</Notice>}
      {id && !post && !error && <Loading />}
      {(!id || (post && canEdit(post))) && <PostForm post={post} date={date} onDone={onClose} />}
      {post && !canEdit(post) && <FinishedPost post={post} onEdit={setPost} onGone={onClose} />}
    </Page>
  );
}

const canEdit = (post: Post) => post.status === "DRAFT" || post.status === "SCHEDULED";

/** A post that has started or ended. It shows what happened, with the buttons that still make sense. */
function FinishedPost({ post, onEdit, onGone }: { post: Post; onEdit: (post: Post) => void; onGone: () => void }) {
  const [shown, setShown] = useState(post);
  async function load() {
    try {
      setShown(await api<Post>(`/api/posts/${encodeURIComponent(post.id)}`));
    } catch (reason) {
      if (reason instanceof ClientApiError && reason.code === "NOT_FOUND") onGone();
    }
  }
  usePolling(load, 5_000);
  return (
    <div className="max-w-3xl">
      <PostCard post={shown} onOpen={() => onEdit(shown)} onChanged={load} />
    </div>
  );
}

/** A day chosen in the calendar starts at 10 AM. Without one, or once that has passed, it is an hour from now. */
function firstTime(date: string | null): string {
  const chosen = date && parseIst(`${date}T10:00`);
  return toIstField(chosen && !isPast(chosen) ? chosen : new Date(Date.now() + 3_600_000));
}

function PostForm({ post, date, onDone }: { post: Post | null; date: string | null; onDone: () => void }) {
  const [newId] = useState(() => crypto.randomUUID());
  const [type, setType] = useState<PostType>(post?.type ?? "IMAGE");
  const media = useMediaItems(type, post?.media ?? []);
  const [caption, setCaption] = useState(post?.caption ?? "");
  const [firstComment, setFirstComment] = useState(post?.firstComment ?? "");
  const [when, setWhen] = useState<"now" | "later">(post?.scheduledAt || date ? "later" : "now");
  const [time, setTime] = useState(() => (post?.scheduledAt ? toIstField(post.scheduledAt) : firstTime(date)));
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  // State changes too late to stop a very fast second click.
  const isSending = useRef(false);

  const isStory = type === "STORY";
  const isUploading = media.items.some((item) => item.state === "working");
  const hasBadFile = media.items.some((item) => item.problem);

  function changeType(next: PostType) {
    setType(next);
    media.uploadFitting(next);
    setFields({});
    setAsking(false);
  }

  function findProblems(): Record<string, string> {
    const problems: Record<string, string> = isStory ? {} : textProblems({ caption: caption.trim(), firstComment: firstComment.trim() });
    const count = countProblem(type, media.items.length);
    if (count) problems.media = count;
    else if (hasBadFile) problems.media = "Fix or remove the files marked in red.";
    if (when === "later") {
      const date = parseIst(time);
      if (!date) problems.scheduledAt = "Choose a date and time.";
      else if (isPast(date)) problems.scheduledAt = "This time is in the past.";
    }
    return problems;
  }

  function askOrSchedule() {
    const problems = findProblems();
    setFields(problems);
    setError(null);
    if (Object.keys(problems).length > 0) return;
    if (when === "now") setAsking(true);
    else void save("schedule");
  }

  async function save(action: PostInput["action"]) {
    if (isSending.current) return;
    isSending.current = true;
    setBusy(true);
    setError(null);
    const body = {
      type,
      caption,
      firstComment,
      assetIds: media.items.flatMap((item) => item.assetId ?? []),
      action,
      ...(when === "later" && { scheduledAt: parseIst(time)?.toISOString() }),
    };
    try {
      if (post) await api(`/api/posts/${encodeURIComponent(post.id)}`, { method: "PATCH", body });
      else await api("/api/posts", { method: "POST", body: { id: newId, ...body } });
      onDone();
    } catch (reason) {
      if (reason instanceof ClientApiError) setFields(reason.fields);
      setError((reason as Error).message);
      setAsking(false);
      setBusy(false);
      isSending.current = false;
    }
  }

  const canAdd = type === "CAROUSEL" ? media.items.length < 10 : media.items.length === 0;
  function addFiles(files: File[]) {
    if (!canAdd || files.length === 0) return;
    media.add(type === "CAROUSEL" ? files : files.slice(0, 1));
    setFields({});
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:gap-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-5">
        <Card title="Type">
          <div role="group" aria-label="Type" className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {(Object.keys(postTypeLabels) as PostType[]).map((option) => (
              <button
                key={option}
                type="button"
                disabled={isUploading}
                aria-pressed={option === type}
                onClick={() => changeType(option)}
                className={`flex min-h-14 items-center justify-center gap-2 rounded-3xl border-2 font-semibold disabled:opacity-60 ${option === type ? "border-accent bg-accent-soft text-accent-deep" : "border-line bg-surface hover:bg-sunk"}`}
              >
                <Icon name={postTypeIcons[option]} />
                {postTypeLabels[option]}
              </button>
            ))}
          </div>
          <p className="text-muted">{hints[type]}</p>
        </Card>

        <Card title={type === "CAROUSEL" ? "Files" : "File"}>
          <ul className="flex flex-col gap-2 empty:hidden">
            {media.items.map((item, index) => (
              <MediaRow
                key={item.key}
                item={item}
                canMoveUp={index > 0}
                canMoveDown={index < media.items.length - 1}
                onMove={(step) => media.move(index, step)}
                onRemove={() => media.remove(item.key)}
                onRetry={() => media.retry(item)}
              />
            ))}
          </ul>
          {canAdd && <FilePicker isMultiple={type === "CAROUSEL"} onFiles={addFiles} />}
          {fields.media && <ErrorText>{fields.media}</ErrorText>}
        </Card>

        {!isStory && (
          <>
            <CaptionHelper
              postType={type}
              hasCaption={Boolean(caption.trim())}
              hasFirstComment={Boolean(firstComment.trim())}
              onUse={(text) => {
                setCaption(text.caption);
                if (text.firstComment !== undefined) setFirstComment(text.firstComment);
              }}
            />
            <Card title="Caption">
              <Textarea
                label="Caption text"
                name="caption"
                rows={4}
                value={caption}
                hint={`${caption.length} of ${MAX_CAPTION_CHARS} characters, ${countHashtags(caption) + countHashtags(firstComment)} of 30 hashtags with the first comment.`}
                error={fields.caption}
                onChange={(event) => setCaption(event.target.value)}
              />
            </Card>
            <Card title="First comment (optional)">
              <Textarea
                label="First comment text"
                name="firstComment"
                rows={2}
                value={firstComment}
                hint="PingBack adds it right after publishing, for example with hashtags. You can pin it in the Instagram app."
                error={fields.firstComment}
                onChange={(event) => setFirstComment(event.target.value)}
              />
            </Card>
          </>
        )}

        <Card title="When">
          <div role="radiogroup" aria-label="When" className="-my-2 flex flex-col">
            {([["now", "Now"], ["later", "At a set time"]] as const).map(([value, text]) => (
              <Choice
                key={value}
                type="radio"
                name="when"
                value={value}
                label={text}
                checked={when === value}
                onChange={() => {
                  setWhen(value);
                  setAsking(false);
                }}
              />
            ))}
          </div>
          {when === "later" && (
            <Input
              label="Date and time (IST)"
              name="scheduledAt"
              type="datetime-local"
              value={time}
              hint="It goes live within about 3 minutes of this time. Videos can take longer."
              error={fields.scheduledAt}
              onChange={(event) => setTime(event.target.value)}
            />
          )}
        </Card>

        <section aria-label="Save or publish" className="flex flex-col gap-3 rounded-4xl bg-surface p-5 lg:p-7">
          {error && <Notice tone="error">{error}</Notice>}
          {asking ? (
            <ConfirmBox
              question="Publish this on Instagram now?"
              yes={busy ? "Saving..." : "Yes, publish"}
              no="Not yet"
              look="primary"
              busy={busy || isUploading}
              onYes={() => save("publish")}
              onNo={() => setAsking(false)}
            >
              Everyone can see it.
            </ConfirmBox>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button icon={when === "now" ? undefined : "clock"} disabled={busy || isUploading} onClick={askOrSchedule}>
                {busy ? "Saving..." : when === "now" ? "Publish now" : "Schedule"}
              </Button>
              <Button look="secondary" disabled={busy || isUploading} onClick={() => save("draft")}>
                Save as draft
              </Button>
            </div>
          )}
          {isUploading && <p className="text-muted">Wait for the upload to finish.</p>}
        </section>
      </div>
      <PhonePreview type={type} items={media.items} caption={caption} firstComment={firstComment} />
    </div>
  );
}

function FilePicker({ isMultiple, onFiles }: { isMultiple: boolean; onFiles: (files: File[]) => void }) {
  const [isOver, setIsOver] = useState(false);
  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setIsOver(true);
      }}
      onDragLeave={() => setIsOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setIsOver(false);
        onFiles([...event.dataTransfer.files]);
      }}
      className={`flex flex-wrap items-center gap-3 rounded-3xl border-2 border-dashed p-4 ${isOver ? "border-accent bg-accent-soft" : "border-field"}`}
    >
      <label
        className={buttonClass(
          "secondary",
          "cursor-pointer px-5 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent",
        )}
      >
        <Icon name="upload" className="size-4" />
        {isMultiple ? "Add files" : "Choose file"}
        <input
          type="file"
          className="sr-only"
          accept="image/jpeg,image/png,video/mp4,video/quicktime"
          multiple={isMultiple}
          onChange={(event) => {
            onFiles([...(event.target.files ?? [])]);
            event.target.value = ""; // So that the same file can be chosen again.
          }}
        />
      </label>
      <span className="text-muted">or drop {isMultiple ? "files" : "a file"} here</span>
    </div>
  );
}

type RowProps = {
  item: EditorItem;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
  onRetry: () => void;
};

function MediaRow({ item, canMoveUp, canMoveDown, onMove, onRemove, onRetry }: RowProps) {
  return (
    <li className="flex flex-col gap-2 rounded-3xl border border-line p-3">
      <div className="flex items-center gap-3">
        <Thumbnail className="size-16" media={item.kind && { url: item.url, kind: item.kind }} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{item.name}</p>
          <div role="status">
            {item.problem ? (
              <ErrorText>{item.problem}</ErrorText>
            ) : item.state === "ready" ? (
              <p className="flex items-start gap-1.5 text-sm font-medium text-ok">
                <Icon name="check" className="mt-0.5 size-4" />
                {item.note}
              </p>
            ) : (
              <p className="text-sm text-muted">{item.note}</p>
            )}
          </div>
          {item.percent !== undefined && (
            <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-sunk">
              <div className="h-full rounded-full bg-accent" style={{ width: `${item.percent}%` }} />
            </div>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(canMoveUp || canMoveDown) && (
          <>
            <MoveButton icon="up" label={`Move up: ${item.name}`} disabled={!canMoveUp} onClick={() => onMove(-1)} />
            <MoveButton icon="down" label={`Move down: ${item.name}`} disabled={!canMoveDown} onClick={() => onMove(1)} />
          </>
        )}
        {item.state === "failed" && item.prepared && (
          <Button look="secondary" icon="retry" onClick={onRetry}>
            Upload again
          </Button>
        )}
        <Button look="quiet" icon="bin" className="px-3" aria-label={`Remove: ${item.name}`} onClick={onRemove}>
          Remove
        </Button>
      </div>
    </li>
  );
}
