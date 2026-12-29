import { z } from "zod";
import type { MediaKind, PostType } from "@/generated/prisma/enums";

/** Instagram's limits for posts, checked in the browser before an upload and again on the server. */
const MB = 1024 * 1024;
export const MAX_IMAGE_BYTES = 8 * MB;
/** The free Supabase plan stores files up to 50 MB. */
export const MAX_VIDEO_BYTES = 50 * MB;
export const MAX_CAPTION_CHARS = 2200;
const MAX_HASHTAGS = 30;
const MAX_MENTIONS = 20;
const MAX_CAROUSEL_ITEMS = 10;
const PAST_GRACE_MS = 60_000;

export const UPLOAD_TYPES = { "image/jpeg": "jpg", "video/mp4": "mp4", "video/quicktime": "mov" } as const;
export type UploadType = keyof typeof UPLOAD_TYPES;

export type MediaInfo = {
  kind: MediaKind;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
};

const size = (bytes: number) => `${(bytes / MB).toFixed(1)} MB`;

/** Why Instagram would refuse this file in this type of post, or null. */
export function mediaProblem(type: PostType, media: MediaInfo): string | null {
  const { kind, sizeBytes, width, height, durationSec } = media;
  if (type === "IMAGE" && kind === "VIDEO") return "An image post needs a photo. Choose Reel for a video.";
  if (type === "REEL" && kind === "IMAGE") return "A Reel needs a video.";
  if (!width || !height) return "The size of this file could not be read.";
  if (kind === "IMAGE") {
    if (sizeBytes > MAX_IMAGE_BYTES) return `This photo has ${size(sizeBytes)}. Instagram allows 8 MB.`;
    if (width < 320) return `This photo is ${width} pixels wide. Instagram needs at least 320.`;
    const ratio = width / height;
    // A little tolerance, because pixels are whole numbers.
    if (type !== "STORY" && (ratio < 0.8 - 0.005 || ratio > 1.91 + 0.005)) {
      return "This photo is too tall or too wide. Crop it to between 4:5 (portrait) and 1.91:1 (landscape).";
    }
    return null;
  }
  if (sizeBytes > MAX_VIDEO_BYTES) return `This video has ${size(sizeBytes)}. PingBack can store up to 50 MB.`;
  if (width > 1920) return `This video is ${width} pixels wide. Instagram allows up to 1920.`;
  if (!durationSec) return "The length of this video could not be read.";
  if (durationSec < 3) return "This video is too short. Instagram needs at least 3 seconds.";
  if (type === "REEL" && durationSec > 15 * 60) return "A Reel can be up to 15 minutes long.";
  if (type !== "REEL" && durationSec > 60.5) return "This video can be up to 60 seconds long here. Choose Reel for a longer one.";
  return null;
}

export function countProblem(type: PostType, count: number): string | null {
  if (type === "CAROUSEL") {
    return count >= 2 && count <= MAX_CAROUSEL_ITEMS ? null : `A carousel needs 2 to ${MAX_CAROUSEL_ITEMS} photos or videos.`;
  }
  return count === 1 ? null : count === 0 ? "Add a photo or video." : "This type of post takes one file.";
}

export const countHashtags = (text: string): number => text.match(/#[\p{L}\p{M}\p{N}_]+/gu)?.length ?? 0;
const countMentions = (text: string): number => text.match(/(?<![\p{L}\p{N}._])@[a-z0-9._]+/giu)?.length ?? 0;

export function textProblems(post: { caption: string; firstComment: string }): { caption?: string; firstComment?: string } {
  const problems: { caption?: string; firstComment?: string } = {};
  for (const key of ["caption", "firstComment"] as const) {
    if (post[key].length > MAX_CAPTION_CHARS) problems[key] = `Use at most ${MAX_CAPTION_CHARS} characters.`;
    else if (countMentions(post[key]) > MAX_MENTIONS) problems[key] = `Use at most ${MAX_MENTIONS} @mentions.`;
  }
  if (countHashtags(post.caption) + countHashtags(post.firstComment) > MAX_HASHTAGS) {
    problems.caption ??= `Use at most ${MAX_HASHTAGS} hashtags in the caption and first comment together.`;
  }
  return problems;
}

export const isPast = (time: Date, now = new Date()): boolean => time.getTime() < now.getTime() - PAST_GRACE_MS;

export const postInput = z.object({
  type: z.enum(["IMAGE", "REEL", "STORY", "CAROUSEL"]),
  caption: z.string().trim().default(""),
  firstComment: z.string().trim().default(""),
  assetIds: z.array(z.string()).max(MAX_CAROUSEL_ITEMS),
  action: z.enum(["draft", "schedule", "publish"]),
  scheduledAt: z.iso.datetime({ offset: true }).optional(),
});
export type PostInput = z.infer<typeof postInput>;
/** The browser chooses the ID, so a repeated request cannot create a second post. */
export const newPostInput = postInput.extend({ id: z.uuid() });

export const uploadInput = z.object({
  mimeType: z.enum(Object.keys(UPLOAD_TYPES) as [UploadType, ...UploadType[]]),
  sizeBytes: z.number().int().positive().max(MAX_VIDEO_BYTES),
});
export const uploadDetails = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  durationSec: z.number().positive().nullable(),
});
