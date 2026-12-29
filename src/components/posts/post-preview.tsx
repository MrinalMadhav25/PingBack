type Props = { media?: { url: string | null; kind: "IMAGE" | "VIDEO" }; count?: number };

export function PostPreview({ media, count = 1 }: Props) {
  return (
    <div className="relative size-24 shrink-0 overflow-hidden rounded-md border border-line bg-background">
      {!media?.url ? (
        <p className="flex h-full items-center justify-center p-2 text-center text-xs text-muted">
          {media ? "File deleted" : "No file yet"}
        </p>
      ) : media.kind === "VIDEO" ? (
        <video src={media.url} muted playsInline preload="metadata" className="size-full object-cover" />
      ) : (
        // These are local previews or files that are deleted after a week, so an optimizer does not help.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={media.url} alt="" referrerPolicy="no-referrer" className="size-full object-cover" />
      )}
      {count > 1 && <span className="absolute right-1 bottom-1 rounded bg-surface px-1.5 text-xs">{count} items</span>}
    </div>
  );
}
