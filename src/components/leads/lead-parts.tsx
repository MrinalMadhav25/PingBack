import { Badge } from "@/components/ui";
import { Icon } from "@/components/ui/icon";
import { leadStatusLabels } from "@/config/labels";
import { leadStatusLooks } from "@/config/tones";
import type { LeadStatus } from "@/generated/prisma/enums";
import type { Json } from "@/lib/client-api";
import type { LeadItem } from "@/lib/services/leads-admin";

type Named = Pick<Json<LeadItem>, "values" | "username" | "displayName">;

export const leadName = (lead: Named): string =>
  lead.values.name ?? (lead.username ? `@${lead.username}` : (lead.displayName ?? "A customer"));

export const LeadBadge = ({ status }: { status: LeadStatus }) => (
  <Badge {...leadStatusLooks[status]}>{leadStatusLabels[status]}</Badge>
);

/** Starts a call on a phone. A lead without a number has no button. */
export function CallLink({ lead }: { lead: Named }) {
  if (!lead.values.phone) return null;
  return (
    <a
      href={`tel:${lead.values.phone}`}
      aria-label={`Call ${leadName(lead)}`}
      className="grid size-11 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-deep"
    >
      <Icon name="phone" />
    </a>
  );
}
