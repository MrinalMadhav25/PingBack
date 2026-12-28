"use client";

import { useState } from "react";
import { Button, Card, Notice } from "@/components/ui";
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
    <Card title="Chats waiting for you">
      <p className="text-muted">Reply in the Instagram app first. After you resume the bot, it answers only new messages.</p>
      {error && (
        <div className="mt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      {chats?.length === 0 && <p className="mt-3">None.</p>}
      {!chats && !error && <p className="mt-3">Loading...</p>}
      <ul className="mt-2 divide-y divide-line">
        {chats?.map((chat) => (
          <li key={chat.id} className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1 basis-56">
              <p className="font-medium break-words">
                {chat.contact.username ? `@${chat.contact.username}` : (chat.contact.displayName ?? "Instagram user")}
              </p>
              <p>
                {reasonOf(chat)}
                {chat.lastMessageAt && <span className="text-muted">, {formatIst(chat.lastMessageAt)}</span>}
              </p>
              <p className="truncate text-muted">{chat.lastMessagePreview}</p>
            </div>
            <Button look="secondary" disabled={busyId !== null} onClick={() => resume(chat.id)}>
              {busyId === chat.id ? "Resuming..." : "Resume bot"}
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
