import { MAX_IMAGE_BYTES } from "@/lib/post-rules";

const MAX_WIDTH = 1440;
const QUALITIES = [0.9, 0.8, 0.7, 0.6];

/** Instagram accepts only JPEG. Runs in the browser, so it costs no server time. */
export async function pngToJpeg(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => null);
  if (!image) throw new Error("This PNG could not be read.");
  const scale = Math.min(1, MAX_WIDTH / image.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot convert the PNG.");
  // JPEG has no transparency, and without this it would turn black.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();

  let smallest: Blob | null = null;
  for (const quality of QUALITIES) {
    smallest = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (smallest && smallest.size <= MAX_IMAGE_BYTES) return smallest;
  }
  throw new Error(smallest ? "This PNG is still larger than 8 MB as a JPEG." : "This PNG could not be converted.");
}
