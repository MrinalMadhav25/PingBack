"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ChatList, type Filter } from "@/components/inbox/chat-list";
import { ChatThread } from "@/components/inbox/chat-thread";
import { Chips, SearchField } from "@/components/ui";
import { Icon } from "@/components/ui/icon";

const filters: [Filter, string][] = [
  ["all", "All"],
  ["attention", "Needs you"],
  ["human", "Bot paused"],
  ["bot", "Bot active"],
];

/** The open chat is part of the address, so alert emails can link to it and Back works on a phone. */
export function InboxView() {
  const chatId = useSearchParams().get("chat");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const open = (id: string | null) =>
    window.history.pushState(null, "", id ? `/dashboard/inbox?chat=${encodeURIComponent(id)}` : "/dashboard/inbox");

  return (
    <main className="flex min-h-0 flex-1 lg:gap-5 lg:p-6">
      <section
        aria-label="Chats"
        className={`${chatId ? "hidden lg:flex" : "flex"} w-full min-w-0 flex-col gap-3 px-4 py-5 lg:w-92 lg:shrink-0 lg:overflow-y-auto lg:p-1`}
      >
        <h1 className="text-3xl font-bold tracking-tight lg:text-4xl">Inbox</h1>
        <SearchField
          label="Search by name"
          placeholder="Search by name"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Chips label="Filter" compact options={filters} value={filter} onChange={setFilter} />
        <ChatList key={`${filter}:${query}`} filter={filter} query={query} openId={chatId} onOpen={open} />
      </section>
      <section
        aria-label="Conversation"
        data-open-chat={chatId ? "" : undefined}
        className={`${chatId ? "flex" : "hidden lg:flex"} min-w-0 flex-1 flex-col overflow-hidden bg-surface lg:rounded-4xl`}
      >
        {chatId ? (
          <ChatThread key={chatId} id={chatId} onBack={() => open(null)} />
        ) : (
          <div className="m-auto flex flex-col items-center gap-4 p-6 text-center text-lg text-muted">
            <span className="grid size-16 place-items-center rounded-full bg-accent-soft text-accent-deep">
              <Icon name="chat" className="size-7" />
            </span>
            <p>Choose a chat to read it.</p>
          </div>
        )}
      </section>
    </main>
  );
}
