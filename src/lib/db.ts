import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/lib/env";

const globalForDb = globalThis as unknown as { prisma?: PrismaClient };

/** One client per server process. It survives hot reloads in development. */
export function db(poolSize = 3): PrismaClient {
  if (!globalForDb.prisma) {
    const adapter = new PrismaPg({
      connectionString: env().DATABASE_URL,
      max: poolSize,
      connectionTimeoutMillis: 10_000,
      // Encrypts the connection. Supabase signs with its own CA, which Node does not trust.
      ssl: { rejectUnauthorized: false },
    });
    globalForDb.prisma = new PrismaClient({
      adapter,
      // During a burst, wait for a free connection instead of failing after 2 seconds.
      transactionOptions: { maxWait: 10_000, timeout: 15_000 },
    });
  }
  return globalForDb.prisma;
}
