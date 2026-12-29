"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { PostCard, type Post } from "@/components/posts/post-card";
import { PostEditor } from "@/components/posts/post-editor";
import { Button, Chips, EmptyState, Loading, Notice, Page, RefreshFailed } from "@/components/ui";
import { usePolledData } from "@/components/use-polling";
import { postStatusLabels } from "@/config/labels";
import type { PostStatus } from "@/generated/prisma/enums";
import { isMonth } from "@/lib/calendar";
import { api } from "@/lib/client-api";

const filters = [["", "All"], ...(Object.entries(postStatusLabels) as [PostStatus, string][])] as const;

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
  const [status, setStatus] = useState<PostStatus | "">("");
  const { data: posts, at, error, reload } = usePolledData(() => api<Post[]>("/api/posts"), 5_000);

  const shown = posts?.filter((post) => !status || post.status === status);
  const newPost = (
    <Button icon="plus" onClick={() => onOpen("new")}>
      New post
    </Button>
  );
  return (
    <Page title="Posts" action={newPost}>
      <Chips label="Status" options={filters} value={status} onChange={setStatus} />
      {!shown && (error ? <Notice tone="error">{error}</Notice> : <Loading />)}
      {shown && error && <RefreshFailed error={error} at={at} />}
      {shown?.length === 0 &&
        (status ? (
          <EmptyState icon="image">No posts with this status.</EmptyState>
        ) : (
          <EmptyState icon="image" action={newPost}>
            No posts yet. Posts that you publish in the Instagram app are not listed.
          </EmptyState>
        ))}
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:gap-5 xl:grid-cols-2">
        {shown?.map((post) => (
          <li key={post.id}>
            <PostCard post={post} onOpen={() => onOpen(post.id)} onChanged={() => reload()} />
          </li>
        ))}
      </ul>
    </Page>
  );
}
