import type { Metadata } from "next";
import { AnalyticsView } from "@/components/analytics/analytics-view";
import { Page } from "@/components/ui";

export const metadata: Metadata = { title: "Analytics | PingBack" };

export default function AnalyticsPage() {
  return (
    <Page title="Analytics">
      <AnalyticsView />
    </Page>
  );
}
