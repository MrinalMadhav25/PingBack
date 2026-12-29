import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found | PingBack" };

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-16">
      <p className="text-sm font-medium text-muted">PingBack</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-2 text-sm text-muted">This address does not exist.</p>
      <Link href="/dashboard" className="mt-6 inline-block text-sm underline">
        Go to Home
      </Link>
    </main>
  );
}
