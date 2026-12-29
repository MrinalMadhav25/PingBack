"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { refreshNow } from "@/components/use-polling";
import { api } from "@/lib/client-api";

/** `about` tells a screen reader which item the button belongs to. */
export function RetryButton({ path, body, about }: { path: string; body?: unknown; about: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function retry() {
    setBusy(true);
    setError(null);
    try {
      await api(path, { method: "POST", body });
      refreshNow();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button look="secondary" className="py-1" aria-label={`Retry: ${about}`} disabled={busy} onClick={retry}>
        {busy ? "Retrying..." : "Retry"}
      </Button>
      {error && (
        <span role="alert" className="text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
