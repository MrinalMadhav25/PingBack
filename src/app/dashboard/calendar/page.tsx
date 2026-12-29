import type { Metadata } from "next";
import { Suspense } from "react";
import { CalendarView } from "@/components/calendar/calendar-view";
import { Loading, Page } from "@/components/ui";

export const metadata: Metadata = { title: "Calendar | PingBack" };

export default function CalendarPage() {
  return (
    <Suspense
      fallback={
        <Page title="Calendar">
          <Loading />
        </Page>
      }
    >
      <CalendarView />
    </Suspense>
  );
}
