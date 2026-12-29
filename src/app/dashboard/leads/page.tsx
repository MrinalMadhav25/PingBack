import type { Metadata } from "next";
import { Suspense } from "react";
import { LeadsView } from "@/components/leads/leads-view";
import { Loading, Page } from "@/components/ui";

export const metadata: Metadata = { title: "Leads | PingBack" };

export default function LeadsPage() {
  return (
    <Suspense
      fallback={
        <Page title="Leads">
          <Loading />
        </Page>
      }
    >
      <LeadsView />
    </Suspense>
  );
}
