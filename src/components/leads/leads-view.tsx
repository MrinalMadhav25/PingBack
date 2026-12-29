"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { LeadDetails } from "@/components/leads/lead-details";
import { CallLink, LeadBadge, leadName } from "@/components/leads/lead-parts";
import { Button, buttonClass, Chips, EmptyState, Loading, Notice, Page, RefreshFailed, SearchField } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { usePolledData } from "@/components/use-polling";
import { leadStatusLabels } from "@/config/labels";
import type { LeadStatus } from "@/generated/prisma/enums";
import { formatDate } from "@/lib/calendar";
import { api, type Json } from "@/lib/client-api";
import type { LeadItem } from "@/lib/services/leads-admin";
import { formatIst } from "@/lib/time";

type Lead = Json<LeadItem>;
type LeadPage = { items: Lead[]; hasMore: boolean };

const PAGE_SIZE = 50;
const MAX_SHOWN = 200;
const filters = [["", "All"], ...(Object.entries(leadStatusLabels) as [LeadStatus, string][])] as const;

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
    <Page
      title="Leads"
      action={
        <a href={`/api/leads/export?${filter}`} download className={buttonClass("secondary")}>
          <Icon name="download" className="size-4" />
          Export CSV
        </a>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="lg:max-w-md">
          <SearchField
            label="Search leads"
            placeholder="Name, phone, product, or area"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Chips label="Status" options={filters} value={status} onChange={setStatus} />
      </div>
      <LeadList key={filter} filter={filter} onOpen={open} />
    </Page>
  );
}

function LeadList({ filter, onOpen }: { filter: string; onOpen: (id: string) => void }) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const load = (size = limit) => api<LeadPage>(`/api/leads?${filter}&limit=${size}`);
  const { data: page, at, error, reload } = usePolledData(load, 10_000);

  if (!page) return error ? <Notice tone="error">{error}</Notice> : <Loading rows={6} />;
  return (
    <>
      {error && <RefreshFailed error={error} at={at} />}
      {page.items.length === 0 ? (
        <EmptyState icon={filter ? "search" : "people"}>
          {filter
            ? "No lead matches this search."
            : "No leads yet. A customer becomes a lead when they name a product or leave a phone number or email."}
        </EmptyState>
      ) : (
        <>
          <LeadTable leads={page.items} onOpen={onOpen} />
          <LeadCards leads={page.items} onOpen={onOpen} />
        </>
      )}
      {page.hasMore && limit < MAX_SHOWN && (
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
      {page.hasMore && limit >= MAX_SHOWN && (
        <p className="text-center text-muted">Search or export to see older leads.</p>
      )}
    </>
  );
}

type ListProps = { leads: Lead[]; onOpen: (id: string) => void };

const columns = [
  ["Lead", "w-[21%]"],
  ["Status", "w-[14%]"],
  ["Product", "w-[21%]"],
  ["Date needed", "w-[12%]"],
  ["Phone", "w-[14%]"],
  ["Last contact", "w-[18%]"],
];

function LeadTable({ leads, onOpen }: ListProps) {
  return (
    <div className="hidden overflow-hidden rounded-4xl bg-surface xl:block">
      <table className="w-full table-fixed text-left">
        <thead className="border-b border-line text-sm text-muted">
          <tr>
            {columns.map(([name, width]) => (
              <th key={name} scope="col" className={`px-3 py-3 font-semibold first:pl-7 last:pr-7 ${width}`}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line [&_td]:px-3 [&_td]:py-3 [&_td:last-child]:pr-7">
          {leads.map((lead) => {
            const { name, productInterest, dateNeeded, phone } = lead.values;
            return (
              // The button covers the whole row, so a click anywhere opens the lead.
              <tr key={lead.id} className="relative hover:bg-sunk">
                <th scope="row" className="py-3 pr-3 pl-7 font-normal">
                  <button
                    type="button"
                    onClick={() => onOpen(lead.id)}
                    className="flex min-h-11 w-full flex-col justify-center text-left after:absolute after:inset-0"
                  >
                    <strong className="w-full truncate text-lg leading-tight font-semibold">{leadName(lead)}</strong>
                    {name && lead.username && <span className="w-full truncate text-sm text-muted">@{lead.username}</span>}
                  </button>
                </th>
                <td>
                  <LeadBadge status={lead.status} />
                </td>
                <td className="break-words">{productInterest ?? <span className="text-muted">No product yet</span>}</td>
                <td>{dateNeeded && formatDate(dateNeeded)}</td>
                <td className="truncate">{phone}</td>
                <td className="text-sm text-muted">{formatIst(lead.lastContactAt)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function LeadCards({ leads, onOpen }: ListProps) {
  return (
    <ul className="flex flex-col gap-2 xl:hidden">
      {leads.map((lead) => {
        const { name, productInterest, dateNeeded, phone } = lead.values;
        const order = [productInterest, dateNeeded && `for ${formatDate(dateNeeded)}`].filter(Boolean).join(", ");
        return (
          <li key={lead.id} className="flex items-center gap-2 rounded-3xl bg-surface p-2 pl-4 hover:bg-sunk">
            <button type="button" onClick={() => onOpen(lead.id)} className="flex min-w-0 flex-1 flex-col gap-1 py-1 text-left">
              <span className="flex w-full flex-wrap items-center gap-x-2 gap-y-1">
                <strong className="min-w-0 truncate text-lg leading-tight font-semibold">{leadName(lead)}</strong>
                <LeadBadge status={lead.status} />
              </span>
              {name && lead.username && <span className="w-full truncate text-sm text-muted">@{lead.username}</span>}
              <span className="w-full break-words">{order || (!phone && "No details yet")}</span>
              {phone && <span className="text-sm text-muted">{phone}</span>}
              <span className="text-sm text-muted">Last contact {formatIst(lead.lastContactAt)}</span>
            </button>
            <CallLink lead={lead} />
          </li>
        );
      })}
    </ul>
  );
}
