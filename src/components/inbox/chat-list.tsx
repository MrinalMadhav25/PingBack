"use client";

import { useState } from "react";
import { Notice } from "@/components/ui";
import { usePolling } from "@/components/use-polling";
import { endLabels, pauseLabels } from "@/config/labels";
import { api, type Json } from "@/lib/client-api";
import type { ChatFilter, ChatListItem } from "@/lib/services/inbox";
import { formatIst } from "@/lib/time";

export type Filter = ChatFilter;
type Chat = Json<ChatListItem>;

export const nameOf = (chat: Pick<Chat, "username" | "displayName">) =>
  chat.username ? `@${chat.username}` : (chat.displayName ?? "Instagram user");

/** Why the bot is quiet in this chat, or null while it answers. */
export function quietReason(chat: Pick<Chat, "botPaused" | "pauseReason" | "closedReason">): string | null {
  if (chat.botPaused) return chat.pauseReason ? pauseLabels[chat.pauseReason] : "Paused";
  return chat.closedReason && endLabels[chat.closedReason];
}

type Props = { filter: Filter; query: string; openId: string | null; onOpen: (id: string) => void };

export function ChatList({ filter, query, openId, onOpen }: Props) {
  const [chats, setChats] = useState<Chat[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  usePolling(async () => {
    try {
      const params = new URLSearchParams({ filter, q: query });
      setChats((await api<{ items: Chat[] }>(`/api/conversations?${params}`)).items);
      setError(null);
    } catch (reason) {
      setError((reason as Error).message);
    }
  }, 5_000);

  return (
    <div className="mt-4">
      {error && <Notice tone="error">{error}</Notice>}
      {!chats && !error && <p>Loading...</p>}
      {chats?.length === 0 && (
        <p className="text-muted">{query || filter !== "all" ? "No chats match." : "No chats yet."}</p>
      )}
      {chats && chats.length > 0 && (
        <ul className="max-h-[70vh] divide-y divide-line overflow-y-auto rounded-lg border border-line bg-surface">
          {chats.map((chat) => {
            const quiet = quietReason(chat);
            return (
              <li key={chat.id}>
                <button
                  type="button"
                  aria-current={chat.id === openId ? "true" : undefined}
                  onClick={() => onOpen(chat.id)}
                  className={`block w-full px-4 py-3 text-left hover:bg-background ${chat.id === openId ? "bg-background" : ""}`}
                >
                  <span className="flex items-center gap-2">
                    <span className={`min-w-0 flex-1 truncate ${chat.unreadCount ? "font-semibold" : "font-medium"}`}>
                      {nameOf(chat)}
                    </span>
                    {chat.unreadCount > 0 && (
                      <span className="rounded-full bg-accent px-2 text-xs leading-5 text-white">
                        {chat.unreadCount}
                        <span className="sr-only"> unread</span>
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-muted">{chat.lastMessagePreview ?? "No messages"}</span>
                  <span className="mt-1 flex flex-wrap gap-x-3 text-xs">
                    {chat.needsAttention && <span className="font-medium text-danger">Needs you</span>}
                    <span className={quiet ? "text-warning" : "text-success"}>{quiet ?? "Bot"}</span>
                    {chat.lastMessageAt && <span className="text-muted">{formatIst(chat.lastMessageAt)}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
