import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/app/login/login-form";

export const metadata: Metadata = { title: "Sign in | PingBack" };

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">PingBack</h1>
      <p className="mt-1 text-sm text-muted">Sign in to manage your Instagram replies.</p>
      <LoginForm />
      <p className="mt-8 text-sm text-muted">
        <Link href="/privacy" className="underline">
          Privacy policy
        </Link>
      </p>
    </main>
  );
}
