import type { ReactNode } from "react";

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-16 leading-7">
      <p className="text-sm font-medium opacity-70">PingBack</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm opacity-70">Last updated: 27 December 2026</p>
      <div className="mt-8 space-y-8">{children}</div>
    </main>
  );
}

export function LegalSection({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-xl font-semibold">{heading}</h2>
      <div className="mt-2 space-y-3 [&_a]:underline [&_li]:ml-5 [&_li]:list-disc [&_ol_li]:list-decimal">
        {children}
      </div>
    </section>
  );
}
