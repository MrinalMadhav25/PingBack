"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { PostCard, type Post } from "@/components/posts/post-card";
import { PostEditor } from "@/components/posts/post-editor";
import { Button, Notice, Select } from "@/components/ui";
import { usePolling } from "@/components/use-polling";
import { postStatusLabels } from "@/config/labels";
import type { PostStatus } from "@/generated/prisma/enums";
import { isMonth } from "@/lib/calendar";
import { api } from "@/lib/client-api";

/**
 * The open post is part of the address: ?post=new or ?post=<id>. The calendar adds from=<month>, to
 * return there, and date=<day> for a new post.
 */
export function PostsView() {
  const router = useRouter();
  const params = useSearchParams();
  // Next.js keeps a page alive after leaving it. The number gives the next visit a fresh editor.
  const [closedCount, setClosedCount] = useState(0);
  const open = params.get("post");
  const month = params.get("from");
  const date = params.get("date");
  const go = (id: string | null) =>
    window.history.pushState(null, "", id ? `/dashboard/posts?post=${encodeURIComponent(id)}` : "/dashboard/posts");
  function close() {
    setClosedCount(closedCount + 1);
    if (isMonth(month)) router.push(`/dashboard/calendar?month=${month}`);
    else go(null);
  }
  if (open) {
    return (
      <PostEditor
        key={`${open}:${date}:${closedCount}`}
        id={open === "new" ? null : open}
        date={date}
        backLabel={isMonth(month) ? "Back to the calendar" : "Back to all posts"}
        onClose={close}
      />
    );
  }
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
