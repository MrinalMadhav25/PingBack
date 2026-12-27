import type { Metadata } from "next";
import { ActivityView } from "@/components/activity/activity-view";

export const metadata: Metadata = { title: "Activity | PingBack" };

export default function ActivityPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Activity</h1>
      <p className="mt-1 text-sm text-muted">Comments from other people, and what PingBack did.</p>
      <ActivityView />
    </>
  );
}
