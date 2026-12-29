"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ChatList, type Filter } from "@/components/inbox/chat-list";
import { ChatThread } from "@/components/inbox/chat-thread";

const filters: Record<Filter, string> = {
  all: "All",
  attention: "Needs you",
  human: "Bot paused",
  bot: "Bot active",
};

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
    <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 text-sm md:grid-cols-[18rem_minmax(0,1fr)]">
      <section aria-label="Chats" className={chatId ? "hidden md:block" : ""}>
        <input
          type="search"
          aria-label="Search by name"
          placeholder="Search by name"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="w-full rounded-md border border-line bg-surface px-3 py-2"
        />
        <div role="group" aria-label="Filter" className="mt-3 flex flex-wrap gap-2">
          {(Object.keys(filters) as Filter[]).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={`rounded-full border px-3 py-1 ${filter === value ? "border-accent bg-accent text-white" : "border-line bg-surface"}`}
            >
              {filters[value]}
            </button>
          ))}
        </div>
        <ChatList key={`${filter}:${query}`} filter={filter} query={query} openId={chatId} onOpen={open} />
      </section>
      <section aria-label="Conversation" className={chatId ? "min-w-0" : "hidden md:block"}>
        {chatId ? (
          <ChatThread key={chatId} id={chatId} onBack={() => open(null)} />
        ) : (
          <p className="rounded-lg border border-line bg-surface p-6 text-muted">Choose a chat to read it.</p>
        )}
      </section>
    </div>
  );
}
