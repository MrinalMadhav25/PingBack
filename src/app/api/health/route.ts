import { connection } from "next/server";
import { ok } from "@/lib/api";
import { db } from "@/lib/db";

export async function GET() {
  await connection(); // Always run at request time, never during the build.
  try {
    const state = await db().systemState.findUnique({ where: { id: 1 }, select: { lastTickAt: true } });
    return ok({ ok: true, lastTickAt: state?.lastTickAt ?? null });
  } catch {
    return ok({ ok: false, lastTickAt: null }, 503);
  }
}
