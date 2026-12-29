"use client";

import { useState } from "react";
import { Card, Notice, Select } from "@/components/ui";
import { api, type Json } from "@/lib/client-api";
import type { Settings } from "@/lib/services/settings";

type Account = NonNullable<Json<Settings>["account"]>;
type Props = { account: Account; onChanged: () => Promise<void> };

const choices: Record<string, string> = {
  "0": "Off",
  "60": "Every minute",
  "120": "Every 2 minutes",
  "300": "Every 5 minutes",
  "900": "Every 15 minutes",
  "3600": "Every hour",
};
const withCurrent = (seconds: number) => ({ ...choices, [seconds]: choices[seconds] ?? `Every ${seconds} seconds` });

/** Instagram normally reports new comments and DMs by itself. These checks find what it missed. */
export function PollingCard({ account, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(kind: "comment" | "dm", value: string) {
    const seconds = Number(value);
    const body = { [`${kind}PollEnabled`]: seconds > 0, ...(seconds > 0 && { [`${kind}PollSeconds`]: seconds }) };
    setBusy(true);
    setError(null);
    try {
      await api("/api/settings", { method: "PATCH", body });
      await onChanged();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Backup checks">
      <p className="text-muted">
        Instagram reports new comments and DMs by itself. These checks find any that it missed, so keep them on.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Select
          label="Check comments"
          name="commentPoll"
          disabled={busy}
          options={withCurrent(account.commentPollSeconds)}
          value={account.commentPollEnabled ? account.commentPollSeconds : 0}
          onChange={(event) => change("comment", event.target.value)}
        />
        <Select
          label="Check DMs"
          name="dmPoll"
          disabled={busy}
          options={withCurrent(account.dmPollSeconds)}
          value={account.dmPollEnabled ? account.dmPollSeconds : 0}
          onChange={(event) => change("dm", event.target.value)}
        />
      </div>
      {error && (
        <div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
    </Card>
  );
}
