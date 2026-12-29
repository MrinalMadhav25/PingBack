import type { Tone } from "@/components/ui";
import type { IconName } from "@/components/ui/icon";
import type { LeadStatus, PostStatus, PostType } from "@/generated/prisma/enums";

type Look = { tone: Tone; icon?: IconName };

/** How each status looks. The words are in labels.ts. */
export const leadStatusLooks: Record<LeadStatus, Look> = {
  NEW: { tone: "accent" },
  ENGAGED: { tone: "plain" },
  QUALIFIED: { tone: "ok" },
  HANDED_OVER: { tone: "warn" },
  WON: { tone: "ok", icon: "check" },
  LOST: { tone: "plain", icon: "close" },
};

export const postStatusLooks: Record<PostStatus, Required<Look>> = {
  DRAFT: { tone: "plain", icon: "pencil" },
  SCHEDULED: { tone: "accent", icon: "clock" },
  PROCESSING: { tone: "accent", icon: "upload" },
  PUBLISHED: { tone: "ok", icon: "check" },
  FAILED: { tone: "danger", icon: "warning" },
  CANCELLED: { tone: "plain", icon: "close" },
};

export const postTypeIcons: Record<PostType, IconName> = {
  IMAGE: "image",
  REEL: "video",
  STORY: "story",
  CAROUSEL: "copies",
};
