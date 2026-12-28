import type { Metadata } from "next";
import { WaitingChats } from "@/components/inbox/waiting-chats";

export const metadata: Metadata = { title: "Inbox | PingBack" };

export default function InboxPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Inbox</h1>
      <p className="mt-1 text-sm text-muted">
        Chats that wait for you. Reply in Instagram first. After you resume the bot, it answers only new messages.
      </p>
      <WaitingChats />
    </>
  );
}
