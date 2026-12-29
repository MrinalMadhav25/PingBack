import type { Metadata } from "next";
import { Suspense } from "react";
import { InboxView } from "@/components/inbox/inbox-view";
import { Loading, Page } from "@/components/ui";

export const metadata: Metadata = { title: "Inbox | PingBack" };

export default function InboxPage() {
  return (
    <Suspense
      fallback={
        <Page title="Inbox">
          <Loading />
        </Page>
      }
    >
      <InboxView />
    </Suspense>
  );
}
