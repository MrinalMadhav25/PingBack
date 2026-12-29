"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { nameOf, quietReason } from "@/components/inbox/chat-list";
import { ReplyBox } from "@/components/inbox/reply-box";
import { LeadBadge } from "@/components/leads/lead-parts";
import { BackButton, Button, buttonClass, ErrorText, Notice } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { refreshNow, usePolling } from "@/components/use-polling";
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
    <div className="lg:hidden">
      <BackButton onClick={onBack}>Back to all chats</BackButton>
    </div>
  );
  if (!loaded) {
    return (
      <div className="flex flex-col gap-3 p-3 lg:p-6">
        {back}
        {error ? <Notice tone="error">{error}</Notice> : <p role="status">Loading...</p>}
      </div>
    );
  }

  const { conversation: chat, lead, messages } = loaded.thread;
  const quiet = quietReason(chat);
  return (
    <>
      <header className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 lg:px-6 lg:pt-5">
        <div className="flex w-full items-center justify-between lg:order-2 lg:w-auto">
          {back}
          {chat.instagramUrl && (
            <a
              href={chat.instagramUrl}
              target="_blank"
              rel="noreferrer"
              className={buttonClass("secondary", "whitespace-nowrap max-lg:border-0 max-lg:px-2 max-lg:text-accent lg:px-5")}
            >
              <Icon name="external" className="size-4" />
              Open in Instagram
            </a>
          )}
        </div>
        <div className="min-w-0 flex-1 basis-40 lg:order-1">
          <h2 className="truncate text-xl leading-tight font-bold lg:text-2xl lg:leading-tight">{nameOf(chat)}</h2>
          <p className={`text-sm leading-tight font-medium lg:text-base ${quiet ? "text-warn" : "text-ok"}`}>
            {quiet ? `Bot is quiet. ${quiet}` : "Bot is active in this chat"}
          </p>
        </div>
        <Button
          look="secondary"
          icon={quiet ? "play" : "pause"}
          className="px-4 whitespace-nowrap lg:order-3 lg:px-5"
          disabled={busy}
          onClick={() => change({ botPaused: !quiet })}
        >
          {quiet ? "Resume in this chat" : "Pause in this chat"}
        </Button>
      </header>
      {error && (
        <div className="shrink-0 px-3 pb-2 lg:px-6">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      {chat.needsAttention && !chat.botPaused && (
        <div className="mx-3 flex shrink-0 items-center justify-between gap-2 rounded-3xl bg-warn-soft py-2 pr-2 pl-4 text-warn lg:mx-6">
          <p className="leading-tight font-semibold">This chat needs a look from you.</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => change({ needsAttention: false })}
            className="flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-surface px-4 font-semibold text-ink"
          >
            <Icon name="check" className="size-4" />
            Mark as done
          </button>
        </div>
      )}
      {lead && <CustomerDetails lead={lead} />}
      <MessageList messages={messages} />
      <ReplyBox path={path} windowClosesAt={chat.windowClosesAt} loadedAt={loaded.at} willPause={!chat.botPaused} />
    </>
  );
}

function CustomerDetails({ lead }: { lead: NonNullable<ThreadJson["lead"]> }) {
  const summary = lead.details.slice(0, 4).map(({ value }) => value);
  return (
    <details className="group max-h-1/2 shrink-0 overflow-y-auto border-b border-line px-4 lg:px-6">
      <summary className="flex min-h-12 list-none items-center gap-2 font-semibold lg:min-h-14">
        <span className="shrink-0">Customer details</span>
        <LeadBadge status={lead.status} />
        <span className="hidden min-w-0 truncate font-normal text-muted lg:block">{summary.join(", ")}</span>
        <Icon name="chevron" className="ml-auto size-5 group-open:rotate-180" />
      </summary>
      {lead.details.length === 0 ? (
        <p className="text-muted">No details yet.</p>
      ) : (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 xl:grid-cols-4">
          {lead.details.map(({ label, value }) => (
            <div key={label} className="min-w-0">
              <dt className="text-sm leading-tight text-muted">{label}</dt>
              <dd className="font-medium break-words">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <Link
        href={`/dashboard/leads?lead=${encodeURIComponent(lead.id)}`}
        className="inline-flex min-h-11 items-center font-semibold text-accent"
      >
        Edit lead
      </Link>
    </details>
  );
}

const senders: Record<MessageJson["sender"], { name: string; side: string; bubble: string }> = {
  CUSTOMER: { name: "Customer", side: "self-start items-start", bubble: "rounded-bl-md bg-sunk" },
  BOT: { name: "Bot", side: "self-end items-end", bubble: "rounded-br-md bg-ok-soft text-ok" },
  HUMAN: { name: "You", side: "self-end items-end", bubble: "rounded-br-md bg-accent text-accent-ink" },
};

function MessageList({ messages }: { messages: MessageJson[] }) {
  const box = useRef<HTMLUListElement>(null);
  const newestId = messages.at(-1)?.id;
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [newestId]);

  return (
    <ul
      ref={box}
      tabIndex={0}
      aria-label="Messages"
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 py-4 -outline-offset-4 lg:px-6"
    >
      {messages.length === 0 && <li className="m-auto text-muted">No messages yet.</li>}
      {messages.map((message) => {
        const { name, side, bubble } = senders[message.sender];
        return (
          <li key={message.id} className={`flex max-w-[85%] flex-col gap-1 lg:max-w-[70%] ${side}`}>
            <p className="flex items-center gap-1.5 text-sm text-muted">
              {message.sender === "BOT" && <Icon name="bot" className="size-4" />}
              {name}, {formatIst(message.sentAt)}
            </p>
            {message.text && (
              <p className={`max-w-full rounded-3xl px-4 py-2 break-words whitespace-pre-wrap ${bubble}`}>{message.text}</p>
            )}
            {message.attachmentUrl?.startsWith("https://") && (
              <a
                href={message.attachmentUrl}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-11 items-center gap-2 font-semibold text-accent underline underline-offset-4"
              >
                <Icon name="attachment" className="size-4" />
                Open attachment
              </a>
            )}
            {message.reaction && <p className="text-sm">Reaction: {message.reaction}</p>}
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
    return <p className="text-sm text-muted">{error ?? "Sending..."}</p>;
  }
  return (
    <ErrorText tone={status === "UNKNOWN" ? "warn" : "danger"}>
      {status === "UNKNOWN" ? "Not confirmed" : "Not sent"}
      {error && `: ${error}`}
    </ErrorText>
  );
}
