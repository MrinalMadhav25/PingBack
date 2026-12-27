"use client";

import { usePolling } from "@/components/use-polling";
import { api } from "@/lib/client-api";

/** Keeps background work moving while the dashboard is open, even if the cron stops. */
export function KickTimer() {
  usePolling(() => api("/api/jobs/kick", { method: "POST" }).then(() => {}, () => {}), 20_000);
  return null;
}
