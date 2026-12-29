/** Meta's subcodes for publishing, in words that say what to do. Source S6 in plan.md. */
const reasons: Record<number, string> = {
  2207001: "Instagram had an internal problem. Try again.",
  2207003: "Instagram took too long to download the file. Try again.",
  2207004: "The photo is larger than 8 MB.",
  2207005: "Instagram does not support this photo format. Use a JPEG or PNG.",
  2207009: "The photo is too tall or too wide. Use between 4:5 and 1.91:1.",
  2207010: "The caption is too long. Instagram allows 2200 characters, 30 hashtags, and 20 mentions.",
  2207020: "The prepared post expired. Try again.",
  2207026: "Instagram cannot read this video. Save it as MP4 with H.264 video and AAC sound.",
  2207028: "The carousel has too few or too many items.",
  2207032: "Instagram could not prepare the post. Try again.",
  2207040: "The caption has more than 20 mentions.",
  2207042: "The daily limit for posts published by apps is reached. Try again tomorrow.",
  2207050: "Instagram has restricted this account. Open the Instagram app to see why.",
  2207051: "Instagram blocked this post as possible spam. Wait before you try again.",
  2207052: "Instagram could not download the file. Upload it again.",
  2207053: "Instagram could not process the video. Save it as MP4 with H.264 video and AAC sound.",
};

/** `detail` is the status text of a container, which contains the subcode. */
export function publishProblem(detail: string, subcode?: number): string {
  const code = subcode && reasons[subcode] ? subcode : Number(detail.match(/22070\d\d/)?.[0]);
  return reasons[code] ?? (detail ? `Instagram refused the post: ${detail.slice(0, 300)}` : "Instagram refused the post.");
}
