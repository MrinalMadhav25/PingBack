"use client";

import { useState } from "react";
import { AlertsCard } from "@/components/settings/alerts-card";
import { BotSwitches } from "@/components/settings/bot-switches";
import { CheckAccess } from "@/components/settings/check-access";
import { PollingCard } from "@/components/settings/polling-card";
import { ConnectForm } from "@/components/settings/connect-form";
import { RetryButton } from "@/components/retry-button";
import { Card, Notice } from "@/components/ui";
import { usePolling } from "@/components/use-polling";
import { api, type Json } from "@/lib/client-api";
import type { Settings } from "@/lib/services/settings";
import { formatIst } from "@/lib/time";

type SettingsJson = Json<Settings>;

const statusText = {
  CONNECTED: "Connected",
  TOKEN_INVALID: "Needs a new token",
  DISCONNECTED: "Blocked by Meta",
};

const TICK_LATE_MS = 7 * 60_000;

export function SettingsView() {
  const [loaded, setLoaded] = useState<{ settings: SettingsJson; at: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      setLoaded({ settings: await api<SettingsJson>("/api/settings"), at: Date.now() });
      setError(null);
    } catch (reason) {
      setError((reason as Error).message);
    }
  }
  usePolling(load, 10_000);

  if (!loaded) {
    return <div className="mt-6">{error ? <Notice tone="error">{error}</Notice> : <p>Loading...</p>}</div>;
  }
  const { settings, at } = loaded;
  const { account } = settings;
  const tickIsLate = !settings.lastTickAt || at - Date.parse(settings.lastTickAt) > TICK_LATE_MS;

  return (
    <div className="mt-6 space-y-6">
      {error && <Notice tone="error">{error}</Notice>}
      {settings.mode === "mock" && (
        <Notice tone="warning">Test mode: this copy of PingBack does not contact Instagram.</Notice>
      )}

      <Card title="Instagram account">
        {account ? (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2">
            <dt className="text-muted">Account</dt>
            <dd>@{account.username}</dd>
            <dt className="text-muted">Status</dt>
            <dd>{statusText[account.status]}</dd>
            <dt className="text-muted">Token</dt>
            <dd>{account.tokenExpiresAt ? `Expires ${formatIst(account.tokenExpiresAt)}` : "Does not expire"}</dd>
            <dt className="text-muted">Last checked</dt>
            <dd>{account.tokenCheckedAt ? formatIst(account.tokenCheckedAt) : "Never"}</dd>
          </dl>
        ) : (
          <p>No account is connected yet.</p>
        )}
        {account && <CheckAccess message={account.tokenCheckError} onChecked={load} />}
        <ConnectForm isConnected={account !== null} onConnected={load} />
      </Card>

      {account && (
        <BotSwitches
          botEnabled={account.botEnabled}
          aiReplies={account.aiRepliesSince !== null}
          aiModel={settings.llm.model}
          onChanged={load}
        />
      )}
      {account && <AlertsCard ready={settings.alertsReady} enabled={account.alertsEnabled} onChanged={load} />}

      {account && <PollingCard account={account} onChanged={load} />}

      <Card title="Background work">
        <p>Last run by the timer: {settings.lastTickAt ? formatIst(settings.lastTickAt) : "Never"}</p>
        {tickIsLate && (
          <div className="mt-3">
            <Notice tone="warning">
              The timer has not run in the last 7 minutes, so PingBack works only while this dashboard is open. Check
              the schedule in Supabase under Integrations, Cron.
            </Notice>
          </div>
        )}
        {settings.lastTickError && (
          <div className="mt-3">
            <Notice tone="error">Last run failed: {settings.lastTickError}</Notice>
          </div>
        )}
        <h3 className="mt-5 font-medium">Failed jobs</h3>
        {settings.failedJobs.length === 0 ? (
          <p className="mt-1 text-muted">None.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {settings.failedJobs.map((job) => (
              <li key={job.id} className="py-2">
                <span className="font-medium">{job.type}</span>{" "}
                <span className="text-muted">
                  after {job.attempts} {job.attempts === 1 ? "try" : "tries"}
                  {job.finishedAt && `, ${formatIst(job.finishedAt)}`}
                </span>
                <p className="mb-2 break-words text-danger">{job.lastError}</p>
                <RetryButton path={`/api/jobs/${job.id}/retry`} about={job.type} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
