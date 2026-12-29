import type { Metadata } from "next";
import { AnalyticsView } from "@/components/analytics/analytics-view";

export const metadata: Metadata = { title: "Analytics | PingBack" };

export default function AnalyticsPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
      <AnalyticsView />
    </>
  );
}
