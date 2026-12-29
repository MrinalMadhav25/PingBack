import type { Metadata } from "next";
import { Suspense } from "react";
import { PostsView } from "@/components/posts/posts-view";
import { Loading, Page } from "@/components/ui";

export const metadata: Metadata = { title: "Posts | PingBack" };

export default function PostsPage() {
  return (
    <Suspense
      fallback={
        <Page title="Posts">
          <Loading />
        </Page>
      }
    >
      <PostsView />
    </Suspense>
  );
}
