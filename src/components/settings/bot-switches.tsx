"use client";

import { useState } from "react";
import { Button, Card, Notice } from "@/components/ui";
import { refreshNow } from "@/components/use-polling";
import { api } from "@/lib/client-api";

type Props = { botEnabled: boolean; aiReplies: boolean; aiModel: string | null; onChanged: () => Promise<void> };

export function BotSwitches({ botEnabled, aiReplies, aiModel, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(body: { botEnabled?: boolean; aiReplies?: boolean }) {
    setBusy(true);
    setError(null);
    try {
      await api("/api/settings", { method: "PATCH", body });
      await onChanged();
      refreshNow();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Bot">
      <div className="space-y-5">
        {!botEnabled && (
          <Notice tone="error">Everything is paused. PingBack answers no comments and no messages.</Notice>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <p className="font-medium">
              AI replies to DMs: <span className={aiReplies ? "text-success" : "text-muted"}>{aiReplies ? "On" : "Off"}</span>
            </p>
            <p className="text-muted">
              {aiModel
                ? `Uses ${aiModel}. Anyone who sends a DM gets an answer, but only to messages sent after you turn it on. The AI ends chats that are finished, abusive, or going nowhere. Turning this off and on reopens them all.`
                : "Not set up yet. Add LLM_PROVIDER, GEMINI_API_KEY, and GEMINI_MODEL, then deploy again."}
            </p>
          </div>
          <Button
            look={aiReplies ? "secondary" : "primary"}
            disabled={busy || (!aiReplies && !aiModel)}
            onClick={() => change({ aiReplies: !aiReplies })}
          >
            {aiReplies ? "Turn off AI replies" : "Turn on AI replies"}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
          <div className="min-w-0 flex-1 basis-64">
            <p className="font-medium">
              Whole bot:{" "}
              <span className={botEnabled ? "text-success" : "text-danger"}>{botEnabled ? "Running" : "Paused"}</span>
            </p>
            <p className="text-muted">
              Pausing stops all comment replies and DMs at once. New messages are still saved, but the bot does not
              answer them later.
            </p>
          </div>
          <Button
            look={botEnabled ? "danger" : "primary"}
            disabled={busy}
            onClick={() => change({ botEnabled: !botEnabled })}
          >
            {botEnabled ? "Pause everything" : "Resume"}
          </Button>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </Card>
  );
}
