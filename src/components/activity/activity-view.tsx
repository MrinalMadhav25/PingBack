"use client";

import { useState } from "react";
import { RetryButton } from "@/components/retry-button";
import { Button, Notice, Select } from "@/components/ui";
import { usePolling } from "@/components/use-polling";
import { api, type Json } from "@/lib/client-api";
import type { ActivityFilter, ActivityItem } from "@/lib/services/activity";
import { formatIst } from "@/lib/time";

type Item = Json<ActivityItem>;
type Page = { items: Item[]; nextCursor: string | null };

const PAGE_SIZE = 30;
const MAX_SHOWN = 90;

const filters: Record<ActivityFilter, string> = {
  all: "All comments",
  matched: "Matched a rule",
  problem: "Needs a look",
  ignored: "Not answered",
};

const outcomes: Record<Item["outcome"], string> = {
  PENDING: "Being checked",
  MATCHED: "Matched",
  NO_MATCH: "No rule matched",
  IGNORED_OWN: "Your own comment",
  IGNORED_REPLY: "A reply inside a thread",
  IGNORED_OLD: "Made before the rule was turned on",
  SKIPPED_BOT_OFF: "The bot was paused",
};

const deliveries: Record<Item["dmStatus"], { text: string; tone: string }> = {
  NOT_NEEDED: { text: "Not needed", tone: "text-muted" },
  PENDING: { text: "Waiting", tone: "text-muted" },
  SENDING: { text: "Sending", tone: "text-muted" },
  SENT: { text: "Sent", tone: "text-success" },
  UNKNOWN: { text: "Not confirmed", tone: "text-warning" },
  FAILED: { text: "Failed", tone: "text-danger" },
  SKIPPED: { text: "Skipped", tone: "text-warning" },
};

export function ActivityView() {
  const [filter, setFilter] = useState<ActivityFilter>("all");
  return (
    <div className="mt-6 space-y-6">
      <div className="max-w-xs">
        <Select
          label="Show"
          options={filters}
          value={filter}
          onChange={(event) => setFilter(event.target.value as ActivityFilter)}
        />
      </div>
      <ActivityList key={filter} filter={filter} />
    </div>
  );
}

function ActivityList({ filter }: { filter: ActivityFilter }) {
  const [page, setPage] = useState<Page | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [error, setError] = useState<string | null>(null);

  async function load(size = limit) {
    try {
      setPage(await api<Page>(`/api/comments?filter=${filter}&limit=${size}`));
      setError(null);
    } catch (reason) {
      setError((reason as Error).message);
    }
  }
  usePolling(() => load(), 5_000);

  if (!page) return error ? <Notice tone="error">{error}</Notice> : <p>Loading...</p>;
  return (
    <>
      {error && <Notice tone="error">{error}</Notice>}
      {page.items.length === 0 && (
        <p className="text-sm text-muted">
          {filter === "all" ? "No comments yet. New ones appear here within seconds." : "Nothing here."}
        </p>
      )}
      <ul className="space-y-3">
        {page.items.map((item) => (
          <li key={item.id} className="rounded-lg border border-line bg-surface p-4 text-sm">
            <p className="text-muted">
              <span className="font-medium text-foreground">{item.username ? `@${item.username}` : "Someone"}</span>
              {", "}
              {formatIst(item.commentedAt)}
              {item.source === "POLLING" && ", found by the backup check"}
            </p>
            <p className="mt-1 whitespace-pre-wrap break-words">{item.text || "(no text)"}</p>
            {item.media?.permalink && (
              <a href={item.media.permalink} target="_blank" rel="noreferrer" className="mt-1 inline-block underline">
                Open the post
              </a>
            )}
            <p className="mt-2 break-words">
              {item.outcome === "MATCHED"
                ? `Rule: ${item.rule?.name ?? "deleted rule"}${item.matchedKeyword ? `, keyword "${item.matchedKeyword}"` : ""}`
                : outcomes[item.outcome]}
            </p>
            {item.outcome === "MATCHED" && (
              <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
                <Delivery id={item.id} target="public" status={item.publicReplyStatus} error={item.publicReplyError} />
                <Delivery id={item.id} target="dm" status={item.dmStatus} error={item.dmError} />
              </dl>
            )}
          </li>
        ))}
      </ul>
      {page.nextCursor && limit < MAX_SHOWN && (
        <Button
          look="secondary"
          onClick={() => {
            setLimit(limit + PAGE_SIZE);
            void load(limit + PAGE_SIZE);
          }}
        >
          Show more
        </Button>
      )}
    </>
  );
}

type DeliveryProps = { id: string; target: "public" | "dm"; status: Item["dmStatus"]; error: string | null };

function Delivery({ id, target, status, error }: DeliveryProps) {
  const { text, tone } = deliveries[status];
  const label = target === "public" ? "Public reply" : "DM";
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="break-words">
        <span className={tone}>{text}</span>
        {error && <span className="text-muted">. {error}</span>}
        {status === "FAILED" && (
          <span className="mt-1 block">
            <RetryButton path={`/api/comments/${id}/retry`} body={{ target }} about={label} />
          </span>
        )}
      </dd>
    </>
  );
}
