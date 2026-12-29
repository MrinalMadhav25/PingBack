import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/app/login/login-form";
import { Logo } from "@/components/ui/icon";

export const metadata: Metadata = { title: "Sign in | PingBack" };

export default function LoginPage() {
  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <div className="grid shrink-0 place-items-center bg-accent py-10 lg:w-2/5 lg:py-0">
        <Logo inverted className="size-28 lg:size-72" />
      </div>
      <main className="flex flex-1 flex-col justify-center px-5 py-8 lg:px-16">
        <div className="mx-auto flex w-full max-w-md flex-col gap-6">
          <div>
            <h1 className="text-4xl font-bold tracking-tight">PingBack</h1>
            <p className="mt-2 text-lg text-muted">Sign in to manage your Instagram replies.</p>
          </div>
          <LoginForm />
          <Link
            href="/privacy"
            className="flex min-h-11 items-center self-start font-semibold text-accent underline underline-offset-4"
          >
            Privacy policy
          </Link>
        </div>
      </main>
    </div>
  );
}
