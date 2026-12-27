import type { Metadata } from "next";
import { RulesView } from "@/components/rules/rules-view";

export const metadata: Metadata = { title: "Rules | PingBack" };

export default function RulesPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Rules</h1>
      <p className="mt-1 text-sm text-muted">
        When a comment matches a rule, PingBack replies publicly and sends one DM. The first match wins.
      </p>
      <RulesView />
    </>
  );
}
