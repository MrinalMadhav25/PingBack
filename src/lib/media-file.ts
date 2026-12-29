import { api } from "@/lib/client-api";
import { pngToJpeg } from "@/lib/image-convert";
import type { MediaInfo, UploadType } from "@/lib/post-rules";

export type FileType = UploadType | "image/png";
export type PreparedFile = { blob: Blob; mimeType: UploadType; info: MediaInfo; wasPng: boolean };

/** Reads the type from the first bytes, because a file name can be wrong. */
export function detectType(bytes: Uint8Array): FileType | null {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && text(1, 4) === "PNG") return "image/png";
  if (text(4, 8) !== "ftyp") return null;
  const brand = text(8, 12);
  if (brand === "qt  ") return "video/quicktime";
  // Photos from an iPhone use the same container as MP4.
  return /^(hei|hev|mif|msf|avi)/.test(brand) ? null : "video/mp4";
}

export async function prepareFile(file: File): Promise<PreparedFile> {
  const type = detectType(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
  if (!type) throw new Error("Choose a JPEG, PNG, MP4, or MOV file.");
  const wasPng = type === "image/png";
  const mimeType: UploadType = wasPng ? "image/jpeg" : type;
  const blob = wasPng ? await pngToJpeg(file) : new Blob([file], { type: mimeType });
  if (mimeType === "image/jpeg") {
    const image = await createImageBitmap(blob).catch(() => null);
    if (!image) throw new Error("This photo could not be read.");
    const { width, height } = image;
    image.close();
    return { blob, mimeType, wasPng, info: { kind: "IMAGE", sizeBytes: blob.size, width, height, durationSec: null } };
  }
  return { blob, mimeType, wasPng, info: { kind: "VIDEO", sizeBytes: blob.size, ...(await readVideo(blob)) } };
}

function readVideo(blob: Blob): Promise<Pick<MediaInfo, "width" | "height" | "durationSec">> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement("video");
  return new Promise<Pick<MediaInfo, "width" | "height" | "durationSec">>((resolve, reject) => {
    const refuse = () => reject(new Error("This browser cannot read the video. Save it as MP4 with H.264 video."));
    video.preload = "metadata";
    video.muted = true;
    video.onerror = refuse;
    video.onloadedmetadata = () =>
      video.videoWidth && Number.isFinite(video.duration)
        ? resolve({ width: video.videoWidth, height: video.videoHeight, durationSec: video.duration })
        : refuse();
    video.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

/** The browser sends the file straight to the storage, because Vercel limits the size of a request. */
export async function uploadFile({ blob, mimeType, info }: PreparedFile, onProgress: (percent: number) => void): Promise<string> {
  const { assetId, uploadUrl } = await api<{ assetId: string; uploadUrl: string }>("/api/uploads", {
    method: "POST",
    body: { mimeType, sizeBytes: blob.size },
  });
  await new Promise<void>((resolve, reject) => {
    // fetch cannot report upload progress.
    const request = new XMLHttpRequest();
    request.open("PUT", uploadUrl);
    request.setRequestHeader("Content-Type", mimeType);
    request.upload.onprogress = (event) => onProgress(Math.round((event.loaded / event.total) * 100));
    request.onload = () =>
      request.status < 300 ? resolve() : reject(new Error("The storage did not accept the file. Try again."));
    request.onerror = () => reject(new Error("The upload was interrupted. Check your connection and try again."));
    request.send(blob);
  });
  const { width, height, durationSec } = info;
  await api(`/api/uploads/${assetId}/complete`, { method: "POST", body: { width, height, durationSec } });
  return assetId;
}
