import { z } from "zod";

export const captionLanguages = { en: "English", hi: "Hindi", hinglish: "Hinglish" } as const;
export const captionTones = {
  warm: "Warm",
  playful: "Playful",
  elegant: "Elegant",
  festive: "Festive",
  simple: "Short and simple",
} as const;

const keys = <T extends string>(labels: Record<T, string>) => Object.keys(labels) as [T, ...T[]];

export const captionInput = z.object({
  postType: z.enum(["IMAGE", "REEL", "CAROUSEL"]), // Instagram shows no caption with a story.
  description: z.string().trim().min(3, "Describe the post in a few words.").max(500, "Use at most 500 characters."),
  language: z.enum(keys(captionLanguages)),
  tone: z.enum(keys(captionTones)).default("warm"),
});
export type CaptionInput = z.infer<typeof captionInput>;
