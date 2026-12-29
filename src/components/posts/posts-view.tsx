"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { PostEditor } from "@/components/posts/post-editor";
import { PostPreview } from "@/components/posts/post-preview";
import { RetryButton } from "@/components/retry-button";
import { Button, Notice, Select } from "@/components/ui";
import { usePolling } from "@/components/use-polling";
import { postStatusLabels, postTypeLabels } from "@/config/labels";
import type { DeliveryStatus, PostStatus, PublishStep } from "@/generated/prisma/enums";
import { api, type Json } from "@/lib/client-api";
import type { PostItem } from "@/lib/services/posts";
import { formatIst } from "@/lib/time";

type Post = Json<PostItem>;

const tones: Partial<Record<PostStatus, string>> = {
  PUBLISHED: "text-success",
  FAILED: "text-danger",
  PROCESSING: "text-warning",
};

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

const commentLabels: Record<DeliveryStatus, string> = {
  NOT_NEEDED: "will be added after publishing",
  PENDING: "waiting",
  SENDING: "being added",
  SENT: "added",
  UNKNOWN: "checking whether it was added",
  FAILED: "failed",
  SKIPPED: "skipped",
};

/** The open post is part of the address: ?post=new or ?post=<id>. */
export function PostsView() {
  const open = useSearchParams().get("post");
  const go = (id: string | null) =>
    window.history.pushState(null, "", id ? `/dashboard/posts?post=${encodeURIComponent(id)}` : "/dashboard/posts");
  if (open) return <PostEditor key={open} id={open === "new" ? null : open} onClose={() => go(null)} />;
  return <PostList onOpen={go} />;
}

function PostList({ onOpen }: { onOpen: (id: string) => void }) {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [status, setStatus] = useState<PostStatus | "">("");
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      setPosts(await api<Post[]>("/api/posts"));
      setError(null);
    } catch (reason) {
      setError((reason as Error).message);
    }
  }
  usePolling(load, 5_000);

  const shown = posts?.filter((post) => !status || post.status === status);
  return (
    <div className="mt-6 space-y-6 text-sm">
      <div className="flex flex-wrap items-end gap-4">
        <Button onClick={() => onOpen("new")}>New post</Button>
        <div className="ml-auto basis-40">
          <Select
            label="Show"
            options={{ "": "All", ...postStatusLabels }}
            value={status}
            onChange={(event) => setStatus(event.target.value as PostStatus | "")}
          />
        </div>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {!shown && !error && <p>Loading...</p>}
      {shown?.length === 0 && (
        <p className="text-muted">
          {status ? "No posts with this status." : "No posts yet. Posts that you publish in the Instagram app are not listed."}
        </p>
      )}
      <ul className="space-y-4">
        {shown?.map((post) => (
          <li key={post.id}>
            <PostCard post={post} onOpen={() => onOpen(post.id)} onChanged={load} />
          </li>
        ))}
      </ul>
    </div>
  );
}

type CardProps = { post: Post; onOpen: () => void; onChanged: () => Promise<void> };
type Question = "publish" | "delete";

function PostCard({ post, onOpen, onChanged }: CardProps) {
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

  return (
    <article className="flex flex-wrap gap-4 rounded-lg border border-line bg-surface p-4">
      <PostPreview media={post.media[0]} count={post.media.length} />
      <div className="min-w-0 flex-1 basis-56">
        <h2 className="flex flex-wrap items-baseline gap-x-3">
          <span className="font-semibold">{postTypeLabels[post.type]}</span>
          <span className={tones[post.status] ?? "text-muted"}>{postStatusLabels[post.status]}</span>
          {time && <span className="font-normal text-muted">{formatIst(time)} IST</span>}
        </h2>
        {post.caption && <p className="mt-1 line-clamp-3 whitespace-pre-wrap break-words">{post.caption}</p>}
        {post.status === "PROCESSING" && <p className="mt-1 text-muted">{stepLabels[post.step]}...</p>}
        {post.error && <p className="mt-1 break-words text-danger">{post.error}</p>}
        {post.firstComment && post.status !== "CANCELLED" && (
          <p className="mt-1 text-muted">
            First comment: {commentLabels[post.firstCommentStatus]}
            {post.firstCommentError && `. ${post.firstCommentError}`}
          </p>
        )}
        {error && <p className="mt-2 text-danger">{error}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {asking ? (
            <>
              <p>{asking === "publish" ? "Publish this on Instagram now?" : "Delete this post from PingBack?"}</p>
              <Button
                look={asking === "publish" ? "primary" : "danger"}
                disabled={busy}
                onClick={() => (asking === "publish" ? run("/publish") : run("", "DELETE"))}
              >
                {asking === "publish" ? "Yes, publish" : "Yes, delete"}
              </Button>
              <Button look="secondary" disabled={busy} onClick={() => setAsking(null)}>
                Keep
              </Button>
            </>
          ) : (
            <>
              {post.permalink && (
                <a href={post.permalink} target="_blank" rel="noreferrer" className="underline">
                  Open in Instagram
                </a>
              )}
              {isWaiting && (
                <>
                  <Button look="secondary" disabled={busy} onClick={onOpen}>
                    Edit
                  </Button>
                  <Button look="secondary" disabled={busy} onClick={() => setAsking("publish")}>
                    Publish now
                  </Button>
                </>
              )}
              {post.status === "SCHEDULED" && (
                <Button look="secondary" disabled={busy} onClick={() => run("/cancel")}>
                  Cancel post
                </Button>
              )}
              {post.status === "FAILED" && <RetryButton path={`${path}/retry`} about={postTypeLabels[post.type]} />}
              {post.status === "PUBLISHED" && post.firstCommentStatus === "FAILED" && (
                <RetryButton path={`${path}/first-comment/retry`} about="First comment" />
              )}
              {["DRAFT", "FAILED", "CANCELLED"].includes(post.status) && (
                <Button look="danger" disabled={busy} onClick={() => setAsking("delete")}>
                  Delete
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  );
}
