"use client";

import { useState } from "react";
import type { MediaKind, PostType } from "@/generated/prisma/enums";
import type { Json } from "@/lib/client-api";
import { prepareFile, uploadFile, type PreparedFile } from "@/lib/media-file";
import { mediaProblem, type MediaInfo } from "@/lib/post-rules";
import type { PostItem } from "@/lib/services/posts";

export type EditorItem = {
  key: string;
  name: string;
  /** checked: not uploaded, because it does not fit this type of post. */
  state: "working" | "ready" | "failed" | "checked";
  note: string;
  /** Set while a file uploads. */
  percent?: number;
  problem: string | null;
  url: string | null;
  kind?: MediaKind;
  info?: MediaInfo;
  prepared?: PreparedFile;
  assetId?: string;
};

type SavedMedia = Json<PostItem>["media"];

/** The files of the editor. Each one is checked first and uploaded only if Instagram would accept it. */
export function useMediaItems(type: PostType, saved: SavedMedia) {
  const [items, setItems] = useState<EditorItem[]>(() =>
    saved.map((media, index) => ({
      key: media.assetId,
      name: `File ${index + 1}`,
      state: "ready",
      note: "Uploaded",
      problem: null,
      url: media.url,
      kind: media.kind,
      info: media,
      assetId: media.assetId,
    })),
  );
  const patch = (key: string, change: Partial<EditorItem>) =>
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...change } : item)));

  async function upload(key: string, prepared: PreparedFile) {
    const done = prepared.wasPng ? "Converted from PNG to JPEG and uploaded" : "Uploaded";
    patch(key, { state: "working", note: "Uploading...", problem: null });
    try {
      const assetId = await uploadFile(prepared, (percent) => patch(key, { note: `Uploading, ${percent}%`, percent }));
      patch(key, { state: "ready", note: done, percent: undefined, assetId });
    } catch (reason) {
      patch(key, { state: "failed", percent: undefined, problem: (reason as Error).message });
    }
  }

  async function addOne(key: string, file: File) {
    let prepared: PreparedFile;
    try {
      prepared = await prepareFile(file);
    } catch (reason) {
      patch(key, { state: "failed", problem: (reason as Error).message });
      return;
    }
    const { info, blob } = prepared;
    patch(key, { prepared, info, kind: info.kind, url: URL.createObjectURL(blob) });
    if (mediaProblem(type, info)) patch(key, { state: "checked" });
    else await upload(key, prepared);
  }

  return {
    // A file can fit one type of post and not another, so this depends on the current type.
    items: items.map((item) => ({ ...item, problem: item.problem ?? (item.info ? mediaProblem(type, item.info) : null) })),
    add(files: File[]) {
      const added = files.map((file) => ({ key: crypto.randomUUID(), file }));
      setItems((current) => [
        ...current,
        ...added.map(({ key, file }): EditorItem => ({ key, name: file.name, state: "working", note: "Checking...", problem: null, url: null })),
      ]);
      // One after the other, so that several large files do not slow each other down.
      void added.reduce((before, { key, file }) => before.then(() => addOne(key, file)), Promise.resolve());
    },
    retry(item: EditorItem) {
      if (item.prepared) void upload(item.key, item.prepared);
    },
    /** Uploads files that did not fit the last type but fit this one. */
    uploadFitting(next: PostType) {
      for (const { key, state, info, prepared } of items) {
        if (state === "checked" && info && prepared && !mediaProblem(next, info)) void upload(key, prepared);
      }
    },
    move(index: number, step: -1 | 1) {
      setItems((current) => {
        const next = [...current];
        [next[index], next[index + step]] = [next[index + step], next[index]];
        return next;
      });
    },
    remove(key: string) {
      const url = items.find((item) => item.key === key)?.url;
      if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
      setItems((current) => current.filter((item) => item.key !== key));
    },
  };
}
