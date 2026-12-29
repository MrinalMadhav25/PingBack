"use client";

import type { ReactNode } from "react";
import { AlertsCard } from "@/components/settings/alerts-card";
import { BotSwitches } from "@/components/settings/bot-switches";
import { CheckAccess } from "@/components/settings/check-access";
import { PollingCard } from "@/components/settings/polling-card";
import { ConnectForm } from "@/components/settings/connect-form";
import { RetryButton } from "@/components/retry-button";
import { Badge, Card, Loading, Notice, RefreshFailed } from "@/components/ui";
import { usePolledData } from "@/components/use-polling";
import { api, type Json } from "@/lib/client-api";
import type { Settings } from "@/lib/services/settings";
import { formatIst } from "@/lib/time";

type SettingsJson = Json<Settings>;

const statusLooks = {
  CONNECTED: { text: "Connected", tone: "ok", icon: "check" },
  TOKEN_INVALID: { text: "Needs a new token", tone: "warn", icon: "warning" },
  DISCONNECTED: { text: "Blocked by Meta", tone: "danger", icon: "lock" },
} as const;

const TICK_LATE_MS = 7 * 60_000;

export function SettingsView() {
  const { data: settings, at, error, reload } = usePolledData(() => api<SettingsJson>("/api/settings"), 10_000);
  if (!settings) return error ? <Notice tone="error">{error}</Notice> : <Loading />;
  const { account } = settings;
  const tickIsLate = !settings.lastTickAt || at - Date.parse(settings.lastTickAt) > TICK_LATE_MS;

  const status = account && statusLooks[account.status];

  return (
    <>
      {error && <RefreshFailed error={error} at={at} />}
      {settings.mode === "mock" && (
        <Notice tone="warning">Test mode: this copy of PingBack does not contact Instagram.</Notice>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-5">
          <Card title="Instagram account" icon="chat">
            {account && status ? (
              <dl>
                <Fact name="Account">@{account.username}</Fact>
                <Fact name="Status">
                  <Badge tone={status.tone} icon={status.icon}>
                    {status.text}
                  </Badge>
                </Fact>
                <Fact name="Token">
                  {account.tokenExpiresAt ? `Expires ${formatIst(account.tokenExpiresAt)}` : "Does not expire"}
                </Fact>
                <Fact name="Last checked">{account.tokenCheckedAt ? formatIst(account.tokenCheckedAt) : "Never"}</Fact>
              </dl>
            ) : (
              <p>No account is connected yet.</p>
            )}
            {account && <CheckAccess message={account.tokenCheckError} onChecked={reload} />}
            <ConnectForm isConnected={account !== null} onConnected={reload} />
          </Card>
          {account && (
            <BotSwitches
              botEnabled={account.botEnabled}
              aiReplies={account.aiRepliesSince !== null}
              aiModel={settings.llm.model}
              onChanged={reload}
            />
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          {account && <AlertsCard ready={settings.alertsReady} enabled={account.alertsEnabled} onChanged={reload} />}
          {account && <PollingCard account={account} onChanged={reload} />}
          <Card title="Background work" icon="activity">
            <p>Last run by the timer: {settings.lastTickAt ? formatIst(settings.lastTickAt) : "Never"}</p>
            {tickIsLate && (
              <Notice tone="warning">
                The timer has not run in the last 7 minutes, so PingBack works only while this dashboard is open. Check
                the schedule in Supabase under Integrations, Cron.
              </Notice>
            )}
            {settings.lastTickError && <Notice tone="error">Last run failed: {settings.lastTickError}</Notice>}
            <h3 className="text-lg font-semibold">Failed jobs</h3>
            {settings.failedJobs.length === 0 ? (
              <p className="text-muted">None.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {settings.failedJobs.map((job) => (
                  <li key={job.id} className="flex flex-col gap-2 rounded-3xl bg-page p-4">
                    <p>
                      <span className="font-semibold break-words">{job.type}</span>{" "}
                      <span className="text-muted">
                        after {job.attempts} {job.attempts === 1 ? "try" : "tries"}
                        {job.finishedAt && `, ${formatIst(job.finishedAt)}`}
                      </span>
                    </p>
                    <p className="break-words text-danger">{job.lastError}</p>
                    <RetryButton path={`/api/jobs/${job.id}/retry`} about={job.type} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-line py-2.5">
    <dt className="text-muted">{name}</dt>
    <dd className="min-w-0 font-medium break-words">{children}</dd>
  </div>
);
