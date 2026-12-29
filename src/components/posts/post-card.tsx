"use client";

import { useState } from "react";
import { Thumbnail } from "@/components/posts/thumbnail";
import { RetryButton } from "@/components/retry-button";
import { Badge, Button, buttonClass, ConfirmBox, ErrorText } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { postStatusLabels, postTypeLabels } from "@/config/labels";
import { postStatusLooks } from "@/config/tones";
import type { DeliveryStatus, PublishStep } from "@/generated/prisma/enums";
import { api, type Json } from "@/lib/client-api";
import type { PostItem } from "@/lib/services/posts";
import { formatIst } from "@/lib/time";

export type Post = Json<PostItem>;

const stepLabels: Record<PublishStep, string> = {
  NONE: "Starting",
  CREATE_CHILDREN: "Sending the files to Instagram",
  WAIT_CHILDREN: "Instagram is preparing the files",
  CREATE_PARENT: "Sending the post to Instagram",
  WAIT_PARENT: "Instagram is preparing the post",
  PUBLISH: "Publishing",
  CONFIRM: "Checking whether it is live",
  DONE: "Done",
};

const steps = Object.keys(stepLabels) as PublishStep[];

const commentLabels: Record<DeliveryStatus, string> = {
  NOT_NEEDED: "will be added after publishing",
  PENDING: "waiting",
  SENDING: "being added",
  SENT: "added",
  UNKNOWN: "checking whether it was added",
  FAILED: "failed",
  SKIPPED: "skipped",
};

type CardProps = { post: Post; onOpen: () => void; onChanged: () => Promise<void> };
const questions = {
  publish: { text: "Publish this on Instagram now?", yes: "Yes, publish", no: "Not yet" },
  cancel: { text: "Cancel this post? It will not be published.", yes: "Yes, cancel it", no: "Keep it" },
  delete: { text: "Delete this post from PingBack?", yes: "Yes, delete", no: "Keep" },
};
type Question = keyof typeof questions;

export function PostCard({ post, onOpen, onChanged }: CardProps) {
  const [asking, setAsking] = useState<Question | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const path = `/api/posts/${encodeURIComponent(post.id)}`;
  const isWaiting = post.status === "DRAFT" || post.status === "SCHEDULED";
  const time = post.publishedAt ?? post.scheduledAt;

  async function run(suffix: string, method = "POST") {
    setBusy(true);
    setError(null);
    try {
      await api(path + suffix, { method });
      setAsking(null);
      await onChanged();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const answer = { publish: () => run("/publish"), cancel: () => run("/cancel"), delete: () => run("", "DELETE") };

  return (
    <article className="flex h-full flex-col gap-4 rounded-4xl bg-surface p-4 lg:p-5">
      <div className="flex gap-4">
        <Thumbnail media={post.media[0]} count={post.media.length} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="text-lg leading-tight font-bold">{postTypeLabels[post.type]}</h2>
            <Badge {...postStatusLooks[post.status]}>{postStatusLabels[post.status]}</Badge>
          </div>
          {time && <p className="text-sm text-muted">{formatIst(time)} IST</p>}
          {post.caption && <p className="line-clamp-3 break-words whitespace-pre-wrap">{post.caption}</p>}
        </div>
      </div>
      {post.status === "PROCESSING" && (
        <div className="flex flex-col gap-1.5">
          <p className="font-medium text-accent-deep">{stepLabels[post.step]}...</p>
          <div aria-hidden className="grid grid-cols-8 gap-1">
            {steps.map((step, index) => (
              <span key={step} className={`h-1.5 rounded-full ${index <= steps.indexOf(post.step) ? "bg-accent" : "bg-sunk"}`} />
            ))}
          </div>
        </div>
      )}
      {post.error && <ErrorText>{post.error}</ErrorText>}
      {post.firstComment && post.status !== "CANCELLED" && (
        <p className="flex items-start gap-2 text-sm text-muted">
          <Icon name="chat" className="mt-0.5 size-4" />
          <span className="min-w-0 break-words">
            First comment: {commentLabels[post.firstCommentStatus]}
            {post.firstCommentError && `. ${post.firstCommentError}`}
          </span>
        </p>
      )}
      {error && (
        <div role="alert">
          <ErrorText>{error}</ErrorText>
        </div>
      )}
      {asking ? (
        <div className="mt-auto">
          <ConfirmBox
            question={questions[asking].text}
            yes={questions[asking].yes}
            no={questions[asking].no}
            look={asking === "publish" ? "primary" : "confirm"}
            busy={busy}
            onYes={answer[asking]}
            onNo={() => setAsking(null)}
          />
        </div>
      ) : (
        <div className="mt-auto flex flex-wrap items-center gap-2 empty:hidden">
          {post.permalink && (
            <a href={post.permalink} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
              <Icon name="external" className="size-4" />
              Open in Instagram
            </a>
          )}
          {isWaiting && (
            <>
              <Button look="secondary" icon="pencil" disabled={busy} onClick={onOpen}>
                Edit
              </Button>
              <Button disabled={busy} onClick={() => setAsking("publish")}>
                Publish now
              </Button>
            </>
          )}
          {post.status === "SCHEDULED" && (
            <Button look="quiet" className="px-3" disabled={busy} onClick={() => setAsking("cancel")}>
              Cancel post
            </Button>
          )}
          {post.status === "FAILED" && <RetryButton path={`${path}/retry`} about={postTypeLabels[post.type]} />}
          {post.status === "PUBLISHED" && post.firstCommentStatus === "FAILED" && (
            <RetryButton path={`${path}/first-comment/retry`} about="First comment" />
          )}
          {["DRAFT", "FAILED", "CANCELLED"].includes(post.status) && (
            <Button look="quiet" icon="bin" className="px-3" disabled={busy} onClick={() => setAsking("delete")}>
              Delete
            </Button>
          )}
        </div>
      )}
    </article>
  );
}
