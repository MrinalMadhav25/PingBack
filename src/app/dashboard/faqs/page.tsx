import type { Metadata } from "next";
import { FaqsView } from "@/components/faqs/faqs-view";
import { Page } from "@/components/ui";

export const metadata: Metadata = { title: "FAQs | PingBack" };

export default function FaqsPage() {
  return (
    <Page title="FAQs" intro="The bot answers customers from this list. A change counts from the next message.">
      <FaqsView />
    </Page>
  );
}
