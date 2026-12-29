"use client";

import { useState } from "react";
import { RetryButton } from "@/components/retry-button";
import { Badge, Button, Chips, EmptyState, Loading, Notice, RefreshFailed, type Tone } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { usePolledData } from "@/components/use-polling";
import { api, type Json } from "@/lib/client-api";
import type { ActivityFilter, ActivityItem } from "@/lib/services/activity";
import { formatIst } from "@/lib/time";

type Item = Json<ActivityItem>;
type CommentPage = { items: Item[]; nextCursor: string | null };

const PAGE_SIZE = 30;
const MAX_SHOWN = 90;

const filters: [ActivityFilter, string][] = [
  ["all", "All comments"],
  ["matched", "Matched a rule"],
  ["problem", "Needs a look"],
  ["ignored", "Not answered"],
];

const outcomes: Record<Item["outcome"], string> = {
  PENDING: "Being checked",
  MATCHED: "Matched",
  NO_MATCH: "No rule matched",
  IGNORED_OWN: "Your own comment",
  IGNORED_REPLY: "A reply inside a thread",
  IGNORED_OLD: "Made before the rule was turned on",
  SKIPPED_BOT_OFF: "The bot was paused",
};

const deliveries: Record<Item["dmStatus"], { text: string; tone: Tone }> = {
  NOT_NEEDED: { text: "Not needed", tone: "plain" },
  PENDING: { text: "Waiting", tone: "plain" },
  SENDING: { text: "Sending", tone: "plain" },
  SENT: { text: "Sent", tone: "ok" },
  UNKNOWN: { text: "Not confirmed", tone: "warn" },
  FAILED: { text: "Failed", tone: "danger" },
  SKIPPED: { text: "Skipped", tone: "warn" },
};

export function ActivityView() {
  const [filter, setFilter] = useState<ActivityFilter>("all");
  return (
    <>
      <Chips label="Show" options={filters} value={filter} onChange={setFilter} />
      <ActivityList key={filter} filter={filter} />
    </>
  );
}

function ActivityList({ filter }: { filter: ActivityFilter }) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const load = (size = limit) => api<CommentPage>(`/api/comments?filter=${filter}&limit=${size}`);
  const { data: page, at, error, reload } = usePolledData(load, 5_000);

  if (!page) return error ? <Notice tone="error">{error}</Notice> : <Loading />;
  return (
    <>
      {error && <RefreshFailed error={error} at={at} />}
      {page.items.length === 0 && (
        <EmptyState icon="activity">
          {filter === "all" ? "No comments yet. New ones appear here within seconds." : "Nothing here."}
        </EmptyState>
      )}
      <ul className="flex flex-col gap-3">
        {page.items.map((item) => (
          <li
            key={item.id}
            className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-4xl bg-surface p-5 lg:p-7 xl:grid-cols-2 xl:gap-8"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <strong className="min-w-0 truncate text-lg font-semibold">
                  {item.username ? `@${item.username}` : "Someone"}
                </strong>
                <span className="text-sm text-muted">{formatIst(item.commentedAt)}</span>
              </p>
              {item.source === "POLLING" && <p className="text-sm text-muted">Found by the backup check</p>}
              <p className="mt-1 w-fit max-w-full rounded-3xl rounded-tl-md bg-sunk px-4 py-2 break-words whitespace-pre-wrap">
                {item.text || "(no text)"}
              </p>
              {item.media?.permalink && (
                <a
                  href={item.media.permalink}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-11 items-center gap-2 self-start font-semibold text-accent"
                >
                  <Icon name="external" className="size-4" />
                  Open the post
                </a>
              )}
            </div>
            {item.outcome === "MATCHED" ? (
              <div className="flex min-w-0 flex-col gap-3">
                <p className="flex items-start gap-2 font-semibold">
                  <Icon name="bolt" className="mt-0.5 size-5 text-accent" />
                  <span className="min-w-0 break-words">
                    Rule: {item.rule?.name ?? "deleted rule"}
                    {item.matchedKeyword && `, keyword "${item.matchedKeyword}"`}
                  </span>
                </p>
                <dl className="grid grid-cols-2 gap-4">
                  <Delivery id={item.id} target="public" status={item.publicReplyStatus} error={item.publicReplyError} />
                  <Delivery id={item.id} target="dm" status={item.dmStatus} error={item.dmError} />
                </dl>
              </div>
            ) : (
              <p className="flex items-start gap-2 text-muted">
                <Icon name="info" className="mt-0.5 size-5" />
                {outcomes[item.outcome]}
              </p>
            )}
          </li>
        ))}
      </ul>
      {page.nextCursor && limit < MAX_SHOWN && (
        <Button
          look="secondary"
          className="self-center px-5"
          onClick={() => {
            setLimit(limit + PAGE_SIZE);
            void reload(() => load(limit + PAGE_SIZE));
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
    <div className="min-w-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1.5 flex flex-col items-start gap-1.5">
        <Badge tone={tone}>
          <span className="size-2 rounded-full bg-current" />
          {text}
        </Badge>
        {error && <span className="max-w-full text-sm font-medium break-words">{error}</span>}
        {status === "FAILED" && <RetryButton path={`/api/comments/${id}/retry`} body={{ target }} about={label} />}
      </dd>
    </div>
  );
}
