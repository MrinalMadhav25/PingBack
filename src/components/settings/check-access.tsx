"use client";

import { useState } from "react";
import { Button, Notice } from "@/components/ui";
import { api } from "@/lib/client-api";

/** Asks Instagram whether it still accepts PingBack. `message` is the problem from the last check. */
export function CheckAccess({ message, onChecked }: { message: string | null; onChecked: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function check() {
    setBusy(true);
    setResult(null);
    try {
      const { ok } = await api<{ ok: boolean }>("/api/settings/instagram/check", { method: "POST" });
      setResult(ok ? "Checked just now. Everything works." : "Checked just now. Instagram still refuses.");
      await onChecked();
    } catch (reason) {
      setResult((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {message && <Notice tone="error">{message}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button look="secondary" icon="retry" disabled={busy} onClick={check}>
          {busy ? "Checking..." : "Check now"}
        </Button>
        <span role="status" className="text-muted">
          {result}
        </span>
      </div>
    </div>
  );
}
