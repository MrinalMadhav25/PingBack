import type { ChatEndReason, LeadStatus, PauseReason, PostStatus, PostType } from "@/generated/prisma/enums";

/** Plain words for the dashboard and the alert emails. */
export const pauseLabels: Record<PauseReason, string> = {
  MANUAL: "You paused the bot",
  HUMAN_REPLY: "You replied yourself",
  ASKED_HUMAN: "Asked for a person",
  COMPLAINT: "Complaint",
  REFUND: "Refund",
  ALLERGY: "Allergy question",
  BOT_UNSURE: "The bot was unsure twice",
  BOT_ERROR: "The bot could not answer",
};

export const endLabels: Record<ChatEndReason, string> = {
  FINISHED: "Finished",
  OFF_TOPIC: "Closed: off topic",
  STUCK: "Closed: going in circles",
  LIMIT: "Closed: too many replies today",
  ABUSIVE: "Closed: abusive language",
};

export const leadStatusLabels: Record<LeadStatus, string> = {
  NEW: "New",
  ENGAGED: "Engaged",
  QUALIFIED: "Qualified",
  HANDED_OVER: "Handed over",
  WON: "Won",
  LOST: "Lost",
};

export const postTypeLabels: Record<PostType, string> = {
  IMAGE: "Photo",
  REEL: "Reel",
  STORY: "Story",
  CAROUSEL: "Carousel",
};

export const postStatusLabels: Record<PostStatus, string> = {
  DRAFT: "Draft",
  SCHEDULED: "Scheduled",
  PROCESSING: "Publishing",
  PUBLISHED: "Published",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
};
