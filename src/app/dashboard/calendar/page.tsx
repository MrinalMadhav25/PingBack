import type { Metadata } from "next";
import { Suspense } from "react";
import { CalendarView } from "@/components/calendar/calendar-view";

export const metadata: Metadata = { title: "Calendar | PingBack" };

export default function CalendarPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Calendar</h1>
      <Suspense fallback={<p className="mt-6 text-sm">Loading...</p>}>
        <CalendarView />
      </Suspense>
    </>
  );
}
