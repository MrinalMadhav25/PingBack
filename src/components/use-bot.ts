"use client";

import { createContext, useState } from "react";
import { refreshNow, usePolling } from "@/components/use-polling";
import { api, type Json } from "@/lib/client-api";
import type { Settings } from "@/lib/services/settings";

/** The connected Instagram username, for the parts that show it. */
export const UsernameContext = createContext<string | null>(null);

/** What the frame shows on every page, and the complete pause of the bot. */
export function useBot() {
  const [settings, setSettings] = useState<Json<Settings> | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  usePolling(async () => {
    try {
      setSettings(await api<Json<Settings>>("/api/settings"));
    } catch {
      // The page itself shows connection problems.
    }
  }, 15_000);

  async function change(botEnabled: boolean) {
    setBusy(true);
    setError(null);
    try {
      setSettings(await api<Json<Settings>>("/api/settings", { method: "PATCH", body: { botEnabled } }));
      setAsking(false);
      refreshNow();
    } catch (reason) {
      const what = botEnabled ? "The pause could not be ended." : "The bot could not be paused. It is still running.";
      setError(`${what} ${(reason as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  const account = settings?.account;
  return {
    username: account?.username ?? null,
    waitingChats: settings?.waitingChats ?? 0,
    /** null until an account is connected. */
    state: !account ? null : !account.botEnabled ? ("paused" as const) : asking ? ("asking" as const) : ("running" as const),
    busy,
    error,
    ask: () => setAsking(true),
    cancel: () => {
      setAsking(false);
      setError(null);
    },
    pause: () => change(false),
    resume: () => change(true),
  };
}
