import type { Metadata } from "next";
import { ActivityView } from "@/components/activity/activity-view";
import { Page } from "@/components/ui";

export const metadata: Metadata = { title: "Activity | PingBack" };

export default function ActivityPage() {
  return (
    <Page title="Activity" intro="Comments from other people, and what PingBack did.">
      <ActivityView />
    </Page>
  );
}
