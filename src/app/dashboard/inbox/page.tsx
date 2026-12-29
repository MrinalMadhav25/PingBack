import type { Metadata } from "next";
import { Suspense } from "react";
import { InboxView } from "@/components/inbox/inbox-view";

export const metadata: Metadata = { title: "Inbox | PingBack" };

export default function InboxPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Inbox</h1>
      <Suspense fallback={<p className="mt-6 text-sm">Loading...</p>}>
        <InboxView />
      </Suspense>
    </>
  );
}
