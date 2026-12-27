import Link from "next/link";
import { Card } from "@/components/ui";

export default function DashboardPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Home</h1>
      <div className="mt-6">
        <Card title="Getting started">
          <p>
            Connect your Instagram account in{" "}
            <Link href="/dashboard/settings" className="underline">
              Settings
            </Link>
            . Chats, leads, and posts will appear here as they are built.
          </p>
        </Card>
      </div>
    </>
  );
}
