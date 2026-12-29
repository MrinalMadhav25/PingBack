import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Frame } from "@/app/dashboard/frame";
import { KickTimer } from "@/app/dashboard/kick-timer";

export const metadata: Metadata = { title: "Dashboard | PingBack" };

// This shell holds no private data. Pages load theirs from API routes that check the login.
export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <KickTimer />
      <Frame>{children}</Frame>
    </>
  );
}
