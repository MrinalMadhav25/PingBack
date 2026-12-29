import type { Metadata } from "next";
import { RulesView } from "@/components/rules/rules-view";

export const metadata: Metadata = { title: "Rules | PingBack" };

export default function RulesPage() {
  return <RulesView />;
}
