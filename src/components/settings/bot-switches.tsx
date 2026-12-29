"use client";

import { useState } from "react";
import { Badge, Button, Card, ConfirmBox, Notice, OnOffBadge } from "@/components/ui";
import { refreshNow } from "@/components/use-polling";
import { api } from "@/lib/client-api";

type Props = { botEnabled: boolean; aiReplies: boolean; aiModel: string | null; onChanged: () => Promise<void> };

export function BotSwitches({ botEnabled, aiReplies, aiModel, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(body: { botEnabled?: boolean; aiReplies?: boolean }) {
    setBusy(true);
    setError(null);
    try {
      await api("/api/settings", { method: "PATCH", body });
      setAsking(false);
      await onChanged();
      refreshNow();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Bot" icon="bot">
      {!botEnabled && <Notice tone="error">Everything is paused. PingBack answers no comments and no messages.</Notice>}
      <div className="flex flex-col gap-3 rounded-3xl bg-page p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-lg font-semibold">AI replies to DMs</h3>
          <OnOffBadge isOn={aiReplies} />
        </div>
        <p className="text-muted">
          {aiModel
            ? `Uses ${aiModel}. Anyone who sends a DM gets an answer, but only to messages sent after you turn it on. The AI ends chats that are finished, abusive, or going nowhere. Turning this off and on reopens them all.`
            : "Not set up yet. Add LLM_PROVIDER, GEMINI_API_KEY, and GEMINI_MODEL, then deploy again."}
        </p>
        <Button
          look={aiReplies ? "secondary" : "primary"}
          className="self-start px-5"
          disabled={busy || (!aiReplies && !aiModel)}
          onClick={() => change({ aiReplies: !aiReplies })}
        >
          {aiReplies ? "Turn off AI replies" : "Turn on AI replies"}
        </Button>
      </div>
      <div className="flex flex-col gap-3 rounded-3xl bg-page p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-lg font-semibold">Whole bot</h3>
          <Badge tone={botEnabled ? "ok" : "danger"} icon={botEnabled ? "play" : "pause"}>
            {botEnabled ? "Running" : "Paused"}
          </Badge>
        </div>
        <p className="text-muted">
          Pausing stops all comment replies and DMs at once. New messages are still saved, but the bot does not answer
          them later.
        </p>
        {asking && botEnabled ? (
          <ConfirmBox
            question="Pause the whole bot?"
            yes="Yes, pause"
            no="Cancel"
            busy={busy}
            onYes={() => change({ botEnabled: false })}
            onNo={() => setAsking(false)}
          >
            It stops all comment replies and DMs. You can still reply yourself.
          </ConfirmBox>
        ) : (
          <Button
            look={botEnabled ? "danger" : "primary"}
            icon={botEnabled ? "pause" : "play"}
            className="self-start px-5"
            disabled={busy}
            onClick={() => (botEnabled ? setAsking(true) : change({ botEnabled: true }))}
          >
            {botEnabled ? "Pause everything" : "Resume"}
          </Button>
        )}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
    </Card>
  );
}
