"use client";

import { useState } from "react";
import { Button, Notice } from "@/components/ui";
import { usePolling } from "@/components/use-polling";
import { api, type Json } from "@/lib/client-api";
import type { WaitingChat } from "@/lib/services/conversations";
import { formatIst } from "@/lib/time";

type Chat = Json<WaitingChat>;

const pauseText: Record<NonNullable<Chat["pauseReason"]>, string> = {
  MANUAL: "You paused the bot",
  HUMAN_REPLY: "You replied yourself",
  ASKED_HUMAN: "Asked for a person",
  COMPLAINT: "Complaint",
  REFUND: "Refund",
  ALLERGY: "Allergy question",
  BOT_UNSURE: "The bot was unsure twice",
  BOT_ERROR: "The bot could not answer",
};
const endText: Record<NonNullable<Chat["aiEndReason"]>, string> = {
  FINISHED: "A message could not be sent",
  OFF_TOPIC: "Closed: off topic",
  STUCK: "Closed: going in circles",
  LIMIT: "Closed: too many replies today",
  ABUSIVE: "Closed: abusive language",
};

function reasonOf(chat: Chat): string {
  if (chat.botPaused && chat.pauseReason) return pauseText[chat.pauseReason];
  return chat.aiEndReason ? endText[chat.aiEndReason] : "A message could not be sent";
}

const nameOf = ({ contact }: Chat) =>
  contact.username ? `@${contact.username}` : (contact.displayName ?? "Instagram user");

export function WaitingChats() {
  const [chats, setChats] = useState<Chat[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    try {
      setChats((await api<{ items: Chat[] }>("/api/conversations?filter=attention")).items);
      setError(null);
    } catch (reason) {
      setError((reason as Error).message);
    }
  }
  usePolling(load, 10_000);

  async function resume(id: string) {
    setBusyId(id);
    try {
      await api(`/api/conversations/${id}`, { method: "PATCH", body: { botPaused: false } });
      await load();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mt-6 space-y-6 text-sm">
      {error && <Notice tone="error">{error}</Notice>}
      {!chats && !error && <p>Loading...</p>}
      {chats?.length === 0 && <p>No chats are waiting for you.</p>}
      {chats?.map((chat) => (
        <section key={chat.id} className="rounded-lg border border-line bg-surface p-6">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1 basis-56">
              <h2 className="font-semibold break-words">{nameOf(chat)}</h2>
              <p className="text-danger">{reasonOf(chat)}</p>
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
            <Button look="secondary" disabled={busyId !== null} onClick={() => resume(chat.id)}>
              {busyId === chat.id ? "Resuming..." : "Resume bot"}
            </Button>
          </div>
          <ul className="mt-4 space-y-3 border-t border-line pt-4">
            {chat.messages.map((message) => (
              <li key={message.id}>
                <p className="text-muted">
                  {message.sender === "CUSTOMER" ? "Customer" : message.sender === "BOT" ? "Bot" : "You"},{" "}
                  {formatIst(message.sentAt)}
                  {message.status === "FAILED" && <span className="text-danger"> (not sent)</span>}
                </p>
                <p className="whitespace-pre-wrap break-words">{message.text}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
