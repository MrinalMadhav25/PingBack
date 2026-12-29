"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { LeadDetails, leadName } from "@/components/leads/lead-details";
import { Button, Input, Notice, Select } from "@/components/ui";
import { usePolling } from "@/components/use-polling";
import { leadStatusLabels } from "@/config/labels";
import type { LeadStatus } from "@/generated/prisma/enums";
import { api, type Json } from "@/lib/client-api";
import type { LeadItem } from "@/lib/services/leads-admin";
import { formatIst } from "@/lib/time";

type Page = { items: Json<LeadItem>[]; hasMore: boolean };

const PAGE_SIZE = 50;
const MAX_SHOWN = 200;

/** The open lead is part of the address, so other pages can link to it. */
export function LeadsView() {
  const leadId = useSearchParams().get("lead");
  const [status, setStatus] = useState<LeadStatus | "">("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const open = (id: string | null) =>
    window.history.pushState(null, "", id ? `/dashboard/leads?lead=${encodeURIComponent(id)}` : "/dashboard/leads");

  if (leadId) return <LeadDetails key={leadId} id={leadId} onBack={() => open(null)} />;

  const filter = new URLSearchParams({ ...(query && { q: query }), ...(status && { status }) }).toString();
  return (
    <div className="mt-6 space-y-6 text-sm">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1 basis-56">
          <Input
            label="Search"
            type="search"
            placeholder="Name, phone, product, or area"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="basis-40">
          <Select
            label="Status"
            options={{ "": "All", ...leadStatusLabels }}
            value={status}
            onChange={(event) => setStatus(event.target.value as LeadStatus | "")}
          />
        </div>
        <a
          href={`/api/leads/export?${filter}`}
          download
          className="rounded-md border border-line bg-surface px-4 py-2 font-medium hover:bg-background"
        >
          Export CSV
        </a>
      </div>
      <LeadList key={filter} filter={filter} onOpen={open} />
    </div>
  );
}

function LeadList({ filter, onOpen }: { filter: string; onOpen: (id: string) => void }) {
  const [page, setPage] = useState<Page | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [error, setError] = useState<string | null>(null);

  async function load(size = limit) {
    try {
      setPage(await api<Page>(`/api/leads?${filter}&limit=${size}`));
      setError(null);
    } catch (reason) {
      setError((reason as Error).message);
    }
  }
  usePolling(() => load(), 10_000);

  if (!page) return error ? <Notice tone="error">{error}</Notice> : <p>Loading...</p>;
  return (
    <>
      {error && <Notice tone="error">{error}</Notice>}
      {page.items.length === 0 && (
        <p className="text-muted">
          {filter ? "No lead matches this search." : "No leads yet. A customer becomes a lead when they name a product or leave a phone number or email."}
        </p>
      )}
      <ul className="space-y-3">
        {page.items.map((lead) => {
          const { name, productInterest, dateNeeded, phone } = lead.values;
          return (
            <li key={lead.id}>
              <button
                type="button"
                onClick={() => onOpen(lead.id)}
                className="w-full rounded-lg border border-line bg-surface p-4 text-left hover:bg-background"
              >
                <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="min-w-0 font-medium break-words">{leadName(lead)}</span>
                  {name && lead.username && <span className="text-muted">@{lead.username}</span>}
                  <span className={lead.qualifiedAt ? "text-success" : "text-muted"}>{leadStatusLabels[lead.status]}</span>
                  <span className="ml-auto text-muted">{formatIst(lead.lastContactAt)}</span>
                </span>
                <span className="mt-1 block break-words">
                  {[productInterest, dateNeeded && `for ${dateNeeded}`, phone].filter(Boolean).join(", ") || "No details yet"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {page.hasMore && limit < MAX_SHOWN && (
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
      {page.hasMore && limit >= MAX_SHOWN && <p className="text-muted">Search or export to see older leads.</p>}
    </>
  );
}
