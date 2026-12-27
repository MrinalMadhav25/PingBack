// Adds the starting FAQs. Safe to run again: it never changes an FAQ that is already there.
// Run with: npx prisma db seed
import { PrismaPg } from "@prisma/adapter-pg";
import { startingFaqs } from "../src/config/business";
import { PrismaClient } from "../src/generated/prisma/client";

async function main() {
  const connectionString = process.env.DIRECT_URL;
  if (!connectionString) throw new Error("DIRECT_URL is not set.");
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString, ssl: { rejectUnauthorized: false } }),
  });
  try {
    const { count } = await db.businessFaq.createMany({
      data: startingFaqs.map((faq, position) => ({ ...faq, position })),
      skipDuplicates: true,
    });
    console.log(`Added ${count} of ${startingFaqs.length} FAQs at ${new URL(connectionString).hostname}.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
