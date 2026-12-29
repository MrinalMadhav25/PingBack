import type { Metadata } from "next";
import { FaqsView } from "@/components/faqs/faqs-view";

export const metadata: Metadata = { title: "FAQs | PingBack" };

export default function FaqsPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">FAQs</h1>
      <p className="mt-2 text-sm text-muted">The bot answers customers from this list. A change counts from the next message.</p>
      <FaqsView />
    </>
  );
}
