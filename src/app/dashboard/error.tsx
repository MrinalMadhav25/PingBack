"use client";

import { Button } from "@/components/ui";

/** Shown in place of a page that crashed. The menu keeps working. */
export default function DashboardError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div role="alert">
      <h1 className="text-2xl font-semibold tracking-tight">This page stopped working</h1>
      <p className="mt-2 text-sm text-muted">Your data is safe, and the bot keeps running. Try again, or open another page.</p>
      <Button className="mt-6" onClick={() => retry()}>
        Try again
      </Button>
    </div>
  );
}
