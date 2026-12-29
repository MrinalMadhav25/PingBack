import { Icon } from "@/components/ui/icon";

type Media = { url: string | null; kind: "IMAGE" | "VIDEO" };

export function Media({ media, className }: { media: { url: string; kind: Media["kind"] }; className: string }) {
  return media.kind === "VIDEO" ? (
    <video src={media.url} muted playsInline preload="metadata" className={`object-cover ${className}`} />
  ) : (
    // These are local previews or files that are deleted after a week, so an optimizer does not help.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={media.url} alt="" referrerPolicy="no-referrer" className={`object-cover ${className}`} />
  );
}

type Props = { media?: Media; count?: number; className?: string };

export function Thumbnail({ media, count = 1, className = "size-24 lg:size-28" }: Props) {
  return (
    <div className={`relative shrink-0 overflow-hidden rounded-3xl bg-sunk ${className}`}>
      {media?.url ? (
        <Media media={{ url: media.url, kind: media.kind }} className="size-full" />
      ) : (
        <p className="flex h-full flex-col items-center justify-center gap-1 p-1 text-center text-xs leading-tight text-muted">
          <Icon name="image" />
          {media ? "File deleted" : "No file yet"}
        </p>
      )}
      {(count > 1 || media?.kind === "VIDEO") && (
        <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-sm font-semibold">
          <Icon name={count > 1 ? "copies" : "video"} className="size-3.5" />
          {count > 1 ? `${count} items` : <span className="sr-only">Video</span>}
        </span>
      )}
    </div>
  );
}
