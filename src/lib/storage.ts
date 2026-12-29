import "server-only";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { ApiError } from "@/lib/api-error";
import { env } from "@/lib/env";

const BUCKET = "Media";

/** The secret key can change every file, so it stays on the server. */
function bucket() {
  const key = z.string().min(1).safeParse(process.env.SUPABASE_SECRET_KEY);
  if (!key.success) throw new ApiError("CONFLICT", "Uploads are not set up. Add SUPABASE_SECRET_KEY first.");
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  return createClient(env().NEXT_PUBLIC_SUPABASE_URL, key.data, options).storage.from(BUCKET);
}

/** A link that lets the browser upload this one file within 2 hours. */
export async function createUpload(path: string): Promise<{ uploadUrl: string; publicUrl: string }> {
  const files = bucket();
  const { data, error } = await files.createSignedUploadUrl(path);
  if (error) throw new ApiError("CONFLICT", `The storage did not accept a new file: ${error.message}`);
  return { uploadUrl: data.signedUrl, publicUrl: files.getPublicUrl(path).data.publicUrl };
}

export async function readFileInfo(path: string): Promise<{ size: number; type: string } | null> {
  const { data } = await bucket().info(path);
  return data ? { size: data.size ?? 0, type: data.contentType ?? "" } : null;
}

export async function deleteFiles(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await bucket().remove(paths);
  if (error) throw new Error(`Storage could not delete files: ${error.message}`);
}
