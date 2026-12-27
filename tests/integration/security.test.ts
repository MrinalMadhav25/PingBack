import { afterAll, expect, it } from "vitest";
import { db } from "@/lib/db";

afterAll(async () => {
  await db().$disconnect();
});

type Row = { name: string; rls: boolean; policies: number };

it("locks every table against the public Supabase API", async () => {
  const tables = await db().$queryRaw<Row[]>`
    SELECT c.relname::text AS name, c.relrowsecurity AS rls,
      (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS policies
    FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'`;
  expect(tables.length).toBeGreaterThanOrEqual(17);
  expect(tables.filter((table) => !table.rls || table.policies > 0)).toEqual([]);
});

it("returns no rows to a browser holding the public key", async () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const apikey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
  for (const table of ["InstagramAccount", "Job", "Lead", "Message"]) {
    const response = await fetch(`${url}/rest/v1/${table}?select=*`, { headers: { apikey } });
    const body = await response.json();
    // Either the Data API is off or refuses, or it answers with an empty list.
    expect(response.ok ? body : []).toEqual([]);
  }
});
