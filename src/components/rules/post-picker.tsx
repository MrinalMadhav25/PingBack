"use client";

import { useEffect, useState } from "react";
import { Notice } from "@/components/ui";
import { api, type Json } from "@/lib/client-api";
import type { listMedia } from "@/lib/services/media";
import { formatIst } from "@/lib/time";

type Post = Json<Awaited<ReturnType<typeof listMedia>>[number]>;

export function PostPicker({ selected, onChange }: { selected: string[]; onChange: (ids: string[]) => void }) {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api<Post[]>("/api/instagram/media?refresh=1").then(
      (loaded) => active && setPosts(loaded),
      (reason: Error) => active && setError(reason.message),
    );
    return () => {
      active = false;
    };
  }, []);

  if (error) return <Notice tone="error">{error}</Notice>;
  if (!posts) return <p className="text-muted">Loading posts...</p>;
  if (posts.length === 0) return <p className="text-muted">This account has no posts yet.</p>;

  return (
    <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto rounded-3xl border border-line p-2">
      {posts.map((post) => (
        <li key={post.id}>
          <label className="flex min-h-11 items-center gap-3 rounded-3xl p-2 hover:bg-sunk">
            <input
              type="checkbox"
              className="size-5 shrink-0"
              checked={selected.includes(post.id)}
              onChange={(event) =>
                onChange(event.target.checked ? [...selected, post.id] : selected.filter((id) => id !== post.id))
              }
            />
            {post.thumbnailUrl && (
              // Instagram's links expire, so an image optimizer cannot cache them.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={post.thumbnailUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="size-14 shrink-0 rounded-2xl object-cover"
              />
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{post.caption || "No caption"}</span>
              <span className="block text-sm text-muted">
                {post.mediaType === "REEL" ? "Reel" : "Post"}, {formatIst(post.postedAt)}
              </span>
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}
