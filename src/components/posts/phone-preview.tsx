"use client";

import { useContext } from "react";
import { Media } from "@/components/posts/thumbnail";
import type { EditorItem } from "@/components/posts/use-media-items";
import { Icon } from "@/components/ui/icon";
import { UsernameContext } from "@/components/use-bot";
import type { PostType } from "@/generated/prisma/enums";

type Props = { type: PostType; items: EditorItem[]; caption: string; firstComment: string };

/** Roughly what followers will see. Instagram decides the exact crop. */
export function PhonePreview({ type, items, caption, firstComment }: Props) {
  const username = useContext(UsernameContext) ?? "your_account";
  const first = items[0];
  const isTall = type === "REEL" || type === "STORY";
  const shape = `w-full ${isTall ? "aspect-9/16" : "aspect-4/5"}`;
  return (
    <aside aria-label="Preview" className="flex flex-col gap-3 xl:sticky xl:top-8">
      <h2 className="text-xl font-bold">Preview</h2>
      <div className="mx-auto w-full max-w-80 overflow-hidden rounded-4xl border-8 border-[light-dark(var(--ink),var(--line))] bg-surface">
        <p className="flex items-center gap-2 px-4 py-3 font-semibold">
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-sm text-accent-deep">
            {username.slice(0, 2).toUpperCase()}
          </span>
          <span className="min-w-0 truncate">{username}</span>
        </p>
        {first?.url && first.kind ? (
          <Media media={{ url: first.url, kind: first.kind }} className={shape} />
        ) : (
          <div className={`flex flex-col items-center justify-center gap-2 bg-sunk text-muted ${shape}`}>
            <Icon name="image" className="size-8" />
            No file yet
          </div>
        )}
        {items.length > 1 && (
          <p aria-label={`File 1 of ${items.length}`} className="flex justify-center gap-1.5 pt-3">
            {items.map(({ key }, index) => (
              <span key={key} className={`size-2 rounded-full ${index === 0 ? "bg-accent" : "bg-line"}`} />
            ))}
          </p>
        )}
        {type !== "STORY" && (caption.trim() || firstComment.trim()) && (
          <div className="flex max-h-60 flex-col gap-2 overflow-y-auto px-4 pt-3 pb-4 break-words whitespace-pre-wrap">
            {caption.trim() && <p>{caption}</p>}
            {firstComment.trim() && <p className="text-sm text-muted">{firstComment}</p>}
          </div>
        )}
      </div>
    </aside>
  );
}
