"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { isAdminEmail } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";

const input = z.object({ email: z.email(), password: z.string().min(1).max(200) });

export type LoginState = { error: string; email: string } | null;

export async function signIn(_previous: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim();
  const parsed = input.safeParse({ email, password: form.get("password") });
  if (!parsed.success) return { error: "Enter your email and password.", email };

  // Same answer for a wrong email and a wrong password, so nobody can find the admin email.
  const refused = { error: "Wrong email or password.", email };
  if (!isAdminEmail(parsed.data.email)) return refused;

  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "invalid_credentials") return refused;
    console.error("login: failed", error.code ?? error.status);
    return { error: "Sign in is not available right now. Try again in a minute.", email };
  }
  redirect("/dashboard");
}

export async function signOut(): Promise<void> {
  const supabase = await createServerSupabase();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
