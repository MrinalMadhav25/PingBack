"use client";

import { Badge, Loading, Notice, RefreshFailed } from "@/components/ui";
import { usePolledData } from "@/components/use-polling";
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
  const params = new URLSearchParams({ filter, q: query });
  const { data, at, error } = usePolledData(() => api<{ items: Chat[] }>(`/api/conversations?${params}`), 5_000);

  if (!data) return error ? <Notice tone="error">{error}</Notice> : <Loading rows={5} />;
  return (
    <>
      {error && <RefreshFailed error={error} at={at} />}
      {data.items.length === 0 && (
        <p className="rounded-3xl bg-surface p-6 text-center text-muted">
          {query || filter !== "all" ? "No chats match." : "No chats yet."}
        </p>
      )}
      <ul className="flex flex-col gap-1">
        {data.items.map((chat) => {
          const quiet = quietReason(chat);
          return (
            <li key={chat.id}>
              <button
                type="button"
                aria-current={chat.id === openId ? "true" : undefined}
                onClick={() => onOpen(chat.id)}
                className="flex w-full flex-col gap-0.5 rounded-3xl px-4 py-3 text-left hover:bg-sunk aria-[current=true]:bg-accent-soft"
              >
                <span className="flex w-full items-center gap-2">
                  <strong className="min-w-0 truncate text-lg leading-tight font-semibold">{nameOf(chat)}</strong>
                  {chat.unreadCount > 0 && (
                    <span className="ml-auto shrink-0 rounded-full bg-accent px-2 text-sm font-bold text-accent-ink">
                      {chat.unreadCount}
                      <span className="sr-only"> unread</span>
                    </span>
                  )}
                </span>
                <span className="w-full truncate text-muted">{chat.lastMessagePreview ?? "No messages"}</span>
                <span className="mt-1 flex w-full flex-wrap items-center gap-1.5 text-sm">
                  {chat.needsAttention && (
                    <span className="rounded-full bg-warn px-3 py-0.5 font-semibold text-surface">Needs you</span>
                  )}
                  {quiet ? (
                    <Badge tone="warn">{quiet}</Badge>
                  ) : (
                    <Badge tone="ok" icon="bot">
                      Bot
                    </Badge>
                  )}
                  {chat.lastMessageAt && <span className="text-muted">{formatIst(chat.lastMessageAt)}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
