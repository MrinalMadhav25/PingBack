import "server-only";
import { ApiError } from "@/lib/api-error";
import { env } from "@/lib/env";
import { createServerSupabase } from "@/lib/supabase/server";

export function isAdminEmail(email: unknown): boolean {
  return typeof email === "string" && email.toLowerCase() === env().ADMIN_EMAIL;
}

/** The security boundary for every admin route. The proxy redirect is only a convenience. */
export async function requireAdmin(): Promise<{ email: string }> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const email = data?.claims?.email;
  if (!data?.claims) throw new ApiError("UNAUTHENTICATED", "Please sign in.");
  if (!isAdminEmail(email)) throw new ApiError("FORBIDDEN", "This account has no access.");
  return { email: email as string };
}
