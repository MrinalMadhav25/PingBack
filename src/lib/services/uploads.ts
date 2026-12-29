import "server-only";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/api-error";
import { db } from "@/lib/db";
import { UPLOAD_TYPES, type uploadDetails, type uploadInput } from "@/lib/post-rules";
import { createUpload, deleteFiles, readFileInfo } from "@/lib/storage";

const DAY_MS = 86_400_000;

export async function startUpload({ mimeType, sizeBytes }: z.infer<typeof uploadInput>) {
  // The bucket is public, because Instagram downloads from it. The random name keeps files unlisted.
  const storagePath = `posts/${randomUUID()}.${UPLOAD_TYPES[mimeType]}`;
  const { uploadUrl, publicUrl } = await createUpload(storagePath);
  const kind = mimeType === "image/jpeg" ? "IMAGE" : "VIDEO";
  const asset = await db().mediaAsset.create({ data: { storagePath, publicUrl, kind, mimeType, sizeBytes } });
  return { assetId: asset.id, uploadUrl };
}

/** Trusts the upload only after the storage confirms the file. */
export async function completeUpload(id: string, details: z.infer<typeof uploadDetails>) {
  const asset = await db().mediaAsset.findUnique({ where: { id } });
  if (!asset || asset.deletedAt) throw new ApiError("NOT_FOUND", "This upload no longer exists.");
  const file = await readFileInfo(asset.storagePath);
  if (!file) throw new ApiError("CONFLICT", "The file did not arrive. Upload it again.");
  if (file.size !== asset.sizeBytes || file.type !== asset.mimeType) {
    throw new ApiError("CONFLICT", "The file arrived damaged. Upload it again.");
  }
  await db().mediaAsset.update({ where: { id }, data: { ...details, uploadedAt: new Date() } });
  return { assetId: id, publicUrl: asset.publicUrl };
}

/** Free storage is 1 GB. Instagram has its own copy of everything that was published. */
export async function cleanUpFiles(where: Prisma.MediaAssetWhereInput = {}): Promise<void> {
  const weekAgo = new Date(Date.now() - 7 * DAY_MS);
  const unused = await db().mediaAsset.findMany({
    where: {
      AND: where,
      deletedAt: null,
      OR: [
        { items: { none: {} }, createdAt: { lt: new Date(Date.now() - DAY_MS) } },
        {
          items: {
            some: {},
            every: {
              post: {
                OR: [
                  { status: "PUBLISHED", publishedAt: { lt: weekAgo } },
                  { status: "CANCELLED", updatedAt: { lt: weekAgo } },
                ],
              },
            },
          },
        },
      ],
    },
    select: { id: true, storagePath: true },
    take: 100,
  });
  if (unused.length === 0) return;
  await deleteFiles(unused.map((asset) => asset.storagePath));
  const ids = unused.map((asset) => asset.id);
  await db().mediaAsset.deleteMany({ where: { id: { in: ids }, items: { none: {} } } });
  await db().mediaAsset.updateMany({ where: { id: { in: ids } }, data: { deletedAt: new Date() } });
}
