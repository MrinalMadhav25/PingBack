import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/lib/env";

const globalForDb = globalThis as unknown as { prisma?: PrismaClient };

/** One client per server process. It survives hot reloads in development. */
export function db(): PrismaClient {
  if (!globalForDb.prisma) {
    const adapter = new PrismaPg({
      connectionString: env().DATABASE_URL,
      max: 3,
      connectionTimeoutMillis: 10_000,
      // Encrypts the connection. Supabase signs with its own CA, which Node does not trust.
      ssl: { rejectUnauthorized: false },
    });
    globalForDb.prisma = new PrismaClient({ adapter });
  }
  return globalForDb.prisma;
}
