import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/ui/icon";

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <header className="bg-surface px-4 py-3 lg:px-10">
        <Link href="/login" className="inline-flex min-h-11 items-center gap-2.5">
          <Logo className="size-8" />
          <span className="text-2xl font-bold tracking-tight">PingBack</span>
        </Link>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 lg:py-12">
        <div>
          <h1 className="text-4xl leading-tight font-bold tracking-tight lg:text-5xl">{title}</h1>
          <p className="mt-2 text-muted">Last updated: 27 December 2026</p>
        </div>
        {children}
      </main>
    </>
  );
}

export function LegalSection({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-2xl leading-tight font-bold">{heading}</h2>
      <div className="flex flex-col gap-3 text-lg break-words [&_a]:font-semibold [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-4 [&_li]:mb-1.5 [&_li]:ml-6 [&_li]:list-disc [&_ol_li]:list-decimal">
        {children}
      </div>
    </section>
  );
}
