import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui";
import { Icon, Logo } from "@/components/ui/icon";

export const metadata: Metadata = { title: "Page not found | PingBack" };

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-5 text-center">
      <Logo className="size-28" />
      <div>
        <p className="text-lg text-muted">Page not found</p>
        <h1 className="mt-1 max-w-xl text-3xl leading-tight font-bold tracking-tight lg:text-5xl">This address does not exist.</h1>
      </div>
      <Link href="/dashboard" className={buttonClass("primary", "min-h-14 px-8 text-lg")}>
        <Icon name="home" className="size-4" />
        Go to Home
      </Link>
    </main>
  );
}
