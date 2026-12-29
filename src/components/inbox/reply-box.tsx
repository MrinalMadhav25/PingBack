"use client";

import { useId, useRef, useState } from "react";
import { Button, Notice } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { refreshNow } from "@/components/use-polling";
import { MAX_DM_BYTES } from "@/config/limits";
import { api } from "@/lib/client-api";
import { byteLength } from "@/lib/text";

type Props = { path: string; windowClosesAt: string | null; loadedAt: number; willPause: boolean };

export function ReplyBox({ path, windowClosesAt, loadedAt, willPause }: Props) {
  const fieldId = useId();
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
      <div className="shrink-0 border-t border-line px-3 py-3 lg:px-6 lg:py-4">
        <p className="rounded-3xl bg-sunk p-4">
          {windowClosesAt
            ? "The 24-hour window is closed, so PingBack cannot reply until the customer writes again. You can still reply in the Instagram app."
            : "You can reply here after the customer answers. Until then, use the Instagram app."}
        </p>
      </div>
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
      className="shrink-0 border-t border-line px-3 py-3 lg:px-6 lg:py-4"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3">
        <label htmlFor={fieldId} className="font-semibold">
          Your reply
        </label>
        <p
          className={`flex items-center gap-1.5 rounded-full px-2 text-sm ${minutesLeft < 60 ? "bg-warn-soft font-semibold text-warn" : ""}`}
        >
          <Icon name="clock" className="size-4" />
          Time left to reply: {minutesLeft >= 60 && `${Math.floor(minutesLeft / 60)} h `}
          {minutesLeft % 60} min
        </p>
      </div>
      <div className="flex items-end gap-2">
        <textarea
          id={fieldId}
          name="reply"
          rows={2}
          value={text}
          disabled={busy}
          aria-invalid={isTooLong ? true : undefined}
          aria-describedby={`${fieldId}-help`}
          onChange={(event) => {
            setText(event.target.value);
            clientId.current = null;
          }}
          className={`min-w-0 flex-1 resize-none rounded-2xl bg-surface px-4 py-2 text-base disabled:bg-sunk ${isTooLong ? "border-2 border-danger" : "border border-field"}`}
        />
        <Button type="submit" icon="send" className="min-h-12 px-5 text-lg" disabled={busy || bytes === 0 || isTooLong}>
          {busy ? "Sending..." : "Send"}
        </Button>
      </div>
      <p id={`${fieldId}-help`} className={`mt-1 text-sm ${isTooLong ? "font-semibold text-danger" : "text-muted"}`}>
        {bytes} of {MAX_DM_BYTES} bytes.
        {isTooLong ? " Shorten the message." : willPause && " Sending pauses the bot in this chat."}
      </p>
      {error && (
        <div className="mt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
    </form>
  );
}
