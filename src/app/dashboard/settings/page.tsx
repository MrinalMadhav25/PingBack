import type { Metadata } from "next";
import { SettingsView } from "@/components/settings/settings-view";
import { Page } from "@/components/ui";

export const metadata: Metadata = { title: "Settings | PingBack" };

export default function SettingsPage() {
  return (
    <Page title="Settings">
      <SettingsView />
    </Page>
  );
}
