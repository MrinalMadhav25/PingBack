"use client";

import { useState } from "react";
import { Button, Notice } from "@/components/ui";
import { api } from "@/lib/client-api";

/** Shown while Instagram refuses PingBack. */
export function CheckAccess({ message, onChecked }: { message: string; onChecked: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function check() {
    setBusy(true);
    setResult(null);
    try {
      const { ok } = await api<{ ok: boolean }>("/api/settings/instagram/check", { method: "POST" });
      if (!ok) setResult("Checked just now. Instagram still refuses.");
      await onChecked();
    } catch (reason) {
      setResult((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-3">
      <Notice tone="error">{message}</Notice>
      <div className="flex flex-wrap items-center gap-3">
        <Button look="secondary" disabled={busy} onClick={check}>
          {busy ? "Checking..." : "Check again"}
        </Button>
        <span role="status" className="text-muted">
          {result}
        </span>
      </div>
    </div>
  );
}
