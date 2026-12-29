"use client";

import { useRef, useState } from "react";
import { Button, Notice, Textarea } from "@/components/ui";
import { refreshNow } from "@/components/use-polling";
import { MAX_DM_BYTES } from "@/config/limits";
import { api } from "@/lib/client-api";
import { byteLength } from "@/lib/text";

type Props = { path: string; windowClosesAt: string | null; loadedAt: number; willPause: boolean };

export function ReplyBox({ path, windowClosesAt, loadedAt, willPause }: Props) {
  const [text, setText] = useState("");
  /**
   * Stays the same until a send has a clear result, so a second click cannot send twice.
   * A ref, because two fast clicks both run before React renders again.
   */
  const clientId = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const minutesLeft = windowClosesAt ? Math.floor((Date.parse(windowClosesAt) - loadedAt) / 60_000) : 0;
  if (minutesLeft <= 0) {
    return (
      <p className="border-t border-line p-4 text-muted">
        {windowClosesAt
          ? "The 24-hour window is closed, so PingBack cannot reply until the customer writes again. You can still reply in the Instagram app."
          : "You can reply here after the customer answers. Until then, use the Instagram app."}
      </p>
    );
  }

  const bytes = byteLength(text.trim());
  const isTooLong = bytes > MAX_DM_BYTES;

  async function send() {
    clientId.current ??= crypto.randomUUID();
    setBusy(true);
    setError(null);
    try {
      const { message } = await api<{ message: { status: string } }>(`${path}/messages`, {
        method: "POST",
        body: { text, clientId: clientId.current },
      });
      clientId.current = null;
      // A failed reply stays in the box, so it can be sent again.
      if (message.status !== "FAILED" && message.status !== "SKIPPED") setText("");
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
      refreshNow();
    }
  }

  return (
    <form
      className="space-y-3 border-t border-line p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <Textarea
        label="Your reply"
        name="reply"
        rows={3}
        value={text}
        disabled={busy}
        onChange={(event) => {
          setText(event.target.value);
          clientId.current = null;
        }}
        error={isTooLong ? `${bytes} of ${MAX_DM_BYTES} bytes. Shorten the message.` : undefined}
        hint={`${bytes} of ${MAX_DM_BYTES} bytes.${willPause ? " Sending pauses the bot in this chat." : ""}`}
      />
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <p className={`min-w-0 flex-1 ${minutesLeft < 60 ? "text-warning" : "text-muted"}`}>
          Time left to reply: {minutesLeft >= 60 && `${Math.floor(minutesLeft / 60)} h `}
          {minutesLeft % 60} min
        </p>
        <Button type="submit" disabled={busy || bytes === 0 || isTooLong}>
          {busy ? "Sending..." : "Send"}
        </Button>
      </div>
    </form>
  );
}
