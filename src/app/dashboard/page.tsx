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
            . Then add a rule in{" "}
            <Link href="/dashboard/rules" className="underline">
              Rules
            </Link>{" "}
            to answer comments, and follow the results in{" "}
            <Link href="/dashboard/activity" className="underline">
              Activity
            </Link>
            .
          </p>
        </Card>
      </div>
    </>
  );
}
