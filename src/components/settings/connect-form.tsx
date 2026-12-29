"use client";

import { useState, type FormEvent } from "react";
import { Button, Input, Notice } from "@/components/ui";
import { api, ClientApiError } from "@/lib/client-api";

type Choice = { id: string; username: string };

export function ConnectForm({
  isConnected,
  onConnected,
}: {
  isConnected: boolean;
  onConnected: () => Promise<void>;
}) {
  const [token, setToken] = useState("");
  const [choices, setChoices] = useState<Choice[]>([]);
  const [error, setError] = useState<ClientApiError | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function connect(igUserId?: string) {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const account = await api<{ username: string }>("/api/settings/instagram", {
        method: "POST",
        body: { token: token.trim(), igUserId },
      });
      setToken("");
      setChoices([]);
      setSuccess(`Connected @${account.username}. The token is stored encrypted.`);
      await onConnected();
    } catch (reason) {
      const failure = reason as ClientApiError;
      const accounts = (failure.details as { accounts?: Choice[] } | undefined)?.accounts;
      if (accounts) setChoices(accounts);
      setError(failure);
    } finally {
      setSaving(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void connect();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1 basis-56">
          <Input
            label={isConnected ? "Replace the access token" : "Access token"}
            hint="From the Meta app: API setup with Unified login, Generate access tokens."
            error={error?.fields.token}
            type="password"
            autoComplete="off"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            required
          />
        </div>
        {choices.length === 0 && (
          <Button type="submit" className="min-h-12 px-5 sm:mt-7.5" disabled={saving || !token.trim()}>
            {saving ? "Checking..." : isConnected ? "Replace token" : "Connect"}
          </Button>
        )}
      </div>
      {error && !error.fields.token && <Notice tone="error">{error.message}</Notice>}
      {success && <Notice tone="success">{success}</Notice>}
      {choices.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {choices.map((choice) => (
            <Button key={choice.id} disabled={saving} onClick={() => connect(choice.id)}>
              Use @{choice.username}
            </Button>
          ))}
        </div>
      )}
    </form>
  );
}
