"use client";

import { useState } from "react";
import { Badge, Button, Card, Notice, OnOffBadge } from "@/components/ui";
import { api } from "@/lib/client-api";

type Props = { ready: boolean; enabled: boolean; onChanged: () => Promise<void> };

export function AlertsCard({ ready, enabled, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function run(action: () => Promise<unknown>, done: string | null) {
    setBusy(true);
    setResult(null);
    try {
      await action();
      if (done) setResult({ tone: "success", text: done });
    } catch (reason) {
      setResult({ tone: "error", text: (reason as Error).message });
    } finally {
      setBusy(false);
    }
  }
  const toggle = () =>
    run(async () => {
      await api("/api/settings", { method: "PATCH", body: { alertsEnabled: !enabled } });
      await onChanged();
    }, null);
  const sendTest = () =>
    run(
      () => api("/api/settings/test-alert", { method: "POST" }),
      "Test email sent. If it does not arrive, look in your spam folder.",
    );

  return (
    <Card title="Email alerts" icon="mail">
      <div className="flex items-center gap-2">
        <h3 className="text-lg font-semibold">Alerts</h3>
        {ready ? <OnOffBadge isOn={enabled} /> : <Badge tone="plain">Not set up</Badge>}
      </div>
      <p className="text-muted">
        {ready
          ? "You get an email when the bot hands a chat to you, when a lead is qualified, when a post is not published, and when Instagram stops accepting PingBack."
          : "Add RESEND_API_KEY and ALERT_EMAIL_TO, then deploy again."}
      </p>
      {ready && (
        <div className="flex flex-wrap gap-2">
          <Button look={enabled ? "secondary" : "primary"} disabled={busy} onClick={toggle}>
            {enabled ? "Turn off alerts" : "Turn on alerts"}
          </Button>
          <Button look="secondary" disabled={busy} onClick={sendTest}>
            Send test email
          </Button>
        </div>
      )}
      {result && <Notice tone={result.tone}>{result.text}</Notice>}
    </Card>
  );
}
