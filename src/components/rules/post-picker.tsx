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

  if (error) return <div className="mt-3"><Notice tone="error">{error}</Notice></div>;
  if (!posts) return <p className="mt-3 text-muted">Loading posts...</p>;
  if (posts.length === 0) return <p className="mt-3 text-muted">This account has no posts yet.</p>;

  return (
    <ul className="mt-3 max-h-80 divide-y divide-line overflow-y-auto rounded-md border border-line">
      {posts.map((post) => (
        <li key={post.id}>
          <label className="flex items-center gap-3 p-3">
            <input
              type="checkbox"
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
                className="size-12 rounded object-cover"
              />
            )}
            <span className="min-w-0">
              <span className="block truncate">{post.caption || "No caption"}</span>
              <span className="text-muted">
                {post.mediaType === "REEL" ? "Reel" : "Post"}, {formatIst(post.postedAt)}
              </span>
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}
