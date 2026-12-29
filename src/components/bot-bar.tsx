"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { refreshNow, usePolling } from "@/components/use-polling";
import { api, type Json } from "@/lib/client-api";
import type { Settings } from "@/lib/services/settings";

/** The complete pause: a button on every page, and a banner while it is on. */
export function BotBar() {
  const [botEnabled, setBotEnabled] = useState<boolean | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  usePolling(async () => {
    try {
      const { account } = await api<Json<Settings>>("/api/settings");
      setBotEnabled(account ? account.botEnabled : null);
    } catch {
      // The page itself shows connection problems.
    }
  }, 15_000);

  async function change(enabled: boolean) {
    setBusy(true);
    setError(null);
    try {
      await api("/api/settings", { method: "PATCH", body: { botEnabled: enabled } });
      setBotEnabled(enabled);
      setAsking(false);
      refreshNow();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (botEnabled === null) return null;
  return (
    <>
      {botEnabled && !asking && (
        <Button look="danger" className="py-1" onClick={() => setAsking(true)}>
          Pause bot
        </Button>
      )}
      {(asking || !botEnabled || error) && (
        <div
          role="status"
          className="order-last flex basis-full flex-wrap items-center gap-3 rounded-md border border-danger px-3 py-2 text-sm lg:basis-auto"
        >
          {error && <p className="basis-full text-danger">{error}</p>}
          {botEnabled ? (
            <>
              <p className="min-w-0 flex-1 basis-64">
                Pause the whole bot? It stops all comment replies and DMs. You can still reply yourself.
              </p>
              <Button look="danger" className="py-1" disabled={busy} onClick={() => change(false)}>
                Yes, pause
              </Button>
              <Button look="secondary" className="py-1" disabled={busy} onClick={() => setAsking(false)}>
                Cancel
              </Button>
            </>
          ) : (
            <>
              <p className="min-w-0 flex-1 basis-64 font-medium text-danger">Bot completely paused</p>
              <Button className="py-1" disabled={busy} onClick={() => change(true)}>
                End pause
              </Button>
            </>
          )}
        </div>
      )}
    </>
  );
}
