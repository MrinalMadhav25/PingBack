import type { Metadata } from "next";
import { Suspense } from "react";
import { PostsView } from "@/components/posts/posts-view";

export const metadata: Metadata = { title: "Posts | PingBack" };

export default function PostsPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Posts</h1>
      <Suspense fallback={<p className="mt-6 text-sm">Loading...</p>}>
        <PostsView />
      </Suspense>
    </>
  );
}
