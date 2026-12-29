import type { Metadata } from "next";
import { Suspense } from "react";
import { LeadsView } from "@/components/leads/leads-view";

export const metadata: Metadata = { title: "Leads | PingBack" };

export default function LeadsPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Leads</h1>
      <Suspense fallback={<p className="mt-6 text-sm">Loading...</p>}>
        <LeadsView />
      </Suspense>
    </>
  );
}
