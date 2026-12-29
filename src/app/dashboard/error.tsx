"use client";

import { Button } from "@/components/ui";
import { Icon } from "@/components/ui/icon";

/** Shown in place of a page that crashed. The menu keeps working. */
export default function DashboardError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="flex w-full max-w-7xl flex-1 flex-col px-4 py-5 lg:px-10 lg:py-8">
      <div role="alert" className="flex flex-1 flex-col items-start justify-center gap-5 rounded-4xl bg-surface p-6 lg:p-14">
        <span className="grid size-16 place-items-center rounded-full bg-danger-soft text-danger-deep">
          <Icon name="warning" className="size-8" />
        </span>
        <h1 className="max-w-2xl text-3xl leading-tight font-bold tracking-tight lg:text-4xl">This page stopped working</h1>
        <p className="max-w-xl text-lg">Your data is safe, and the bot keeps running. Try again, or open another page.</p>
        <Button icon="retry" className="min-h-14 px-8 text-lg" onClick={() => retry()}>
          Try again
        </Button>
      </div>
    </main>
  );
}
