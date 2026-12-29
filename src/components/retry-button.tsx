"use client";

import { useState } from "react";
import { Button, ErrorText } from "@/components/ui";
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
    <div className="flex flex-wrap items-center gap-2">
      <Button icon="retry" aria-label={`Retry: ${about}`} disabled={busy} onClick={retry}>
        {busy ? "Retrying..." : "Retry"}
      </Button>
      {error && (
        <div role="alert">
          <ErrorText>{error}</ErrorText>
        </div>
      )}
    </div>
  );
}
