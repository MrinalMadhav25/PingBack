"use client";

import { useEffect, useRef, useState } from "react";
import { CaptionHelper } from "@/components/posts/caption-helper";
import { PostCard, type Post } from "@/components/posts/post-card";
import { PostPreview } from "@/components/posts/post-preview";
import { useMediaItems, type EditorItem } from "@/components/posts/use-media-items";
import { Button, Input, Notice, Select, Textarea } from "@/components/ui";
import { usePolling } from "@/components/use-polling";
import { postTypeLabels } from "@/config/labels";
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
    <div className="mt-6 space-y-4 text-sm">
      <button type="button" onClick={onClose} className="text-muted hover:underline">
        {backLabel}
      </button>
      {error && <Notice tone="error">{error}</Notice>}
      {id && !post && !error && <p>Loading...</p>}
      {(!id || (post && canEdit(post))) && <PostForm post={post} date={date} onDone={onClose} />}
      {post && !canEdit(post) && <FinishedPost post={post} onEdit={setPost} onGone={onClose} />}
    </div>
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
  return <PostCard post={shown} onOpen={() => onEdit(shown)} onChanged={load} />;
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

  return (
    <div className="space-y-6 rounded-lg border border-line bg-surface p-5">
      <div className="max-w-xs">
        <Select
          label="Type"
          name="type"
          disabled={isUploading}
          options={postTypeLabels}
          value={type}
          onChange={(event) => changeType(event.target.value as PostType)}
        />
      </div>

      <section aria-label="Files">
        <h2 className="font-medium">{type === "CAROUSEL" ? "Files" : "File"}</h2>
        <p className="mt-1 text-muted">{hints[type]}</p>
        <ul className="mt-3 space-y-3">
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
        {(type === "CAROUSEL" ? media.items.length < 10 : media.items.length === 0) && (
          <label className="mt-3 inline-block cursor-pointer rounded-md border border-line px-4 py-2 font-medium focus-within:outline-2 hover:bg-background">
            {type === "CAROUSEL" ? "Add files" : "Choose file"}
            <input
              type="file"
              className="sr-only"
              accept="image/jpeg,image/png,video/mp4,video/quicktime"
              multiple={type === "CAROUSEL"}
              onChange={(event) => {
                media.add([...(event.target.files ?? [])]);
                event.target.value = ""; // So that the same file can be chosen again.
                setFields({});
              }}
            />
          </label>
        )}
        {fields.media && <p className="mt-2 text-danger">{fields.media}</p>}
      </section>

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
          <Textarea
            label="Caption"
            name="caption"
            rows={5}
            value={caption}
            hint={`${caption.length} of ${MAX_CAPTION_CHARS} characters, ${countHashtags(caption) + countHashtags(firstComment)} of 30 hashtags with the first comment.`}
            error={fields.caption}
            onChange={(event) => setCaption(event.target.value)}
          />
          <Textarea
            label="First comment (optional)"
            name="firstComment"
            rows={2}
            value={firstComment}
            hint="PingBack adds it right after publishing, for example with hashtags. You can pin it in the Instagram app."
            error={fields.firstComment}
            onChange={(event) => setFirstComment(event.target.value)}
          />
        </>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label="When"
          name="when"
          options={{ now: "Now", later: "At a set time" }}
          value={when}
          onChange={(event) => {
            setWhen(event.target.value as "now" | "later");
            setAsking(false);
          }}
        />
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
      </div>

      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        {asking ? (
          <>
            <p>Publish this on Instagram now? Everyone can see it.</p>
            <Button disabled={busy || isUploading} onClick={() => save("publish")}>
              {busy ? "Saving..." : "Yes, publish"}
            </Button>
            <Button look="secondary" disabled={busy} onClick={() => setAsking(false)}>
              Not yet
            </Button>
          </>
        ) : (
          <>
            <Button disabled={busy || isUploading} onClick={askOrSchedule}>
              {busy ? "Saving..." : when === "now" ? "Publish now" : "Schedule"}
            </Button>
            <Button look="secondary" disabled={busy || isUploading} onClick={() => save("draft")}>
              Save as draft
            </Button>
            {isUploading && <p className="text-muted">Wait for the upload to finish.</p>}
          </>
        )}
      </div>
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
    <li className="flex flex-wrap items-center gap-4">
      <PostPreview media={item.kind && { url: item.url, kind: item.kind }} />
      <div className="min-w-0 flex-1 basis-48">
        <p className="break-words font-medium">{item.name}</p>
        <p role="status" className={item.problem ? "text-danger" : "text-muted"}>
          {item.problem ?? item.note}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {canMoveUp && (
            <Button look="secondary" className="py-1" aria-label={`Move up: ${item.name}`} onClick={() => onMove(-1)}>
              Up
            </Button>
          )}
          {canMoveDown && (
            <Button look="secondary" className="py-1" aria-label={`Move down: ${item.name}`} onClick={() => onMove(1)}>
              Down
            </Button>
          )}
          {item.state === "failed" && item.prepared && (
            <Button look="secondary" className="py-1" onClick={onRetry}>
              Upload again
            </Button>
          )}
          <Button look="secondary" className="py-1" aria-label={`Remove: ${item.name}`} onClick={onRemove}>
            Remove
          </Button>
        </div>
      </div>
    </li>
  );
}
