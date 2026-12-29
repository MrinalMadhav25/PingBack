"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { nameOf, quietReason } from "@/components/inbox/chat-list";
import { ReplyBox } from "@/components/inbox/reply-box";
import { Button, Notice } from "@/components/ui";
import { refreshNow, usePolling } from "@/components/use-polling";
import { leadStatusLabels } from "@/config/labels";
import { api, type Json } from "@/lib/client-api";
import type { ChatThread as Thread } from "@/lib/services/inbox";
import { formatIst } from "@/lib/time";

type ThreadJson = Json<Thread>;
type MessageJson = ThreadJson["messages"][number];

export function ChatThread({ id, onBack }: { id: string; onBack: () => void }) {
  const path = `/api/conversations/${encodeURIComponent(id)}`;
  const [loaded, setLoaded] = useState<{ thread: ThreadJson; at: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  usePolling(async () => {
    try {
      const thread = await api<ThreadJson>(path);
      setLoaded({ thread, at: Date.now() });
      setError(null);
      if (thread.conversation.unreadCount > 0) await api(path, { method: "PATCH", body: { markRead: true } });
    } catch (reason) {
      setError((reason as Error).message);
    }
  }, 3_000);

  async function change(body: { botPaused?: boolean; needsAttention?: false }) {
    setBusy(true);
    try {
      await api(path, { method: "PATCH", body });
      refreshNow();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const back = (
    <button type="button" onClick={onBack} className="mb-3 text-muted hover:underline md:hidden">
      Back to all chats
    </button>
  );
  if (!loaded) {
    return (
      <>
        {back}
        {error ? <Notice tone="error">{error}</Notice> : <p>Loading...</p>}
      </>
    );
  }

  const { conversation: chat, lead, messages } = loaded.thread;
  const quiet = quietReason(chat);
  return (
    <>
      {back}
      <div className="rounded-lg border border-line bg-surface">
        <header className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <div className="min-w-0 flex-1 basis-48">
            <h2 className="font-semibold break-words">{nameOf(chat)}</h2>
            <p className={quiet ? "text-warning" : "text-success"}>
              {quiet ? `Bot is quiet. ${quiet}` : "Bot is active in this chat"}
            </p>
          </div>
          {chat.instagramUrl && (
            <a
              href={chat.instagramUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-line px-4 py-2 font-medium hover:bg-background"
            >
              Open in Instagram
            </a>
          )}
          <Button look="secondary" disabled={busy} onClick={() => change({ botPaused: !quiet })}>
            {quiet ? "Resume in this chat" : "Pause in this chat"}
          </Button>
        </header>
        {(error || (chat.needsAttention && !chat.botPaused)) && (
          <div className="space-y-3 p-4">
            {error && <Notice tone="error">{error}</Notice>}
            {chat.needsAttention && !chat.botPaused && (
              <div className="flex flex-wrap items-center gap-3">
                <p className="min-w-0 flex-1 basis-48 text-danger">This chat needs a look from you.</p>
                <Button look="secondary" disabled={busy} onClick={() => change({ needsAttention: false })}>
                  Mark as done
                </Button>
              </div>
            )}
          </div>
        )}
        <MessageList messages={messages} />
        <ReplyBox path={path} windowClosesAt={chat.windowClosesAt} loadedAt={loaded.at} willPause={!chat.botPaused} />
      </div>
      {lead && (
        <section className="mt-6 rounded-lg border border-line bg-surface p-4">
          <div className="flex flex-wrap items-baseline gap-3">
            <h3 className="font-semibold">Customer details</h3>
            <span className="text-muted">Status: {leadStatusLabels[lead.status]}</span>
            <Link href={`/dashboard/leads?lead=${encodeURIComponent(lead.id)}`} className="underline">
              Edit lead
            </Link>
          </div>
          {lead.details.length === 0 ? (
            <p className="mt-2 text-muted">No details yet.</p>
          ) : (
            <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2">
              {lead.details.map(({ label, value }) => (
                <div key={label} className="contents">
                  <dt className="text-muted">{label}</dt>
                  <dd className="break-words">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      )}
    </>
  );
}

function MessageList({ messages }: { messages: MessageJson[] }) {
  const box = useRef<HTMLUListElement>(null);
  const newestId = messages.at(-1)?.id;
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [newestId]);

  return (
    <ul ref={box} tabIndex={0} aria-label="Messages" className="max-h-[45vh] space-y-4 overflow-y-auto p-4">
      {messages.length === 0 && <li className="text-muted">No messages yet.</li>}
      {messages.map((message) => {
        const isCustomer = message.sender === "CUSTOMER";
        return (
          <li key={message.id} className={`flex flex-col ${isCustomer ? "items-start" : "items-end"}`}>
            <p className="text-xs text-muted">
              {isCustomer ? "Customer" : message.sender === "BOT" ? "Bot" : "You"}, {formatIst(message.sentAt)}
            </p>
            <p
              className={`mt-1 max-w-[85%] rounded-lg border border-line px-3 py-2 whitespace-pre-wrap break-words ${isCustomer ? "bg-background" : ""}`}
            >
              {message.text}
              {message.attachmentUrl?.startsWith("https://") && (
                <a href={message.attachmentUrl} target="_blank" rel="noreferrer" className="mt-1 block underline">
                  Open attachment
                </a>
              )}
            </p>
            {message.reaction && <p className="mt-1">Reaction: {message.reaction}</p>}
            <DeliveryNote message={message} />
          </li>
        );
      })}
    </ul>
  );
}

function DeliveryNote({ message: { status, error } }: { message: MessageJson }) {
  if (status === "SENT") return null;
  if (status === "PENDING" || status === "SENDING") {
    return <p className="mt-1 text-xs text-muted">{error ?? "Sending..."}</p>;
  }
  return (
    <p className="mt-1 text-xs text-danger">
      {status === "UNKNOWN" ? "Not confirmed" : "Not sent"}
      {error && `: ${error}`}
    </p>
  );
}
