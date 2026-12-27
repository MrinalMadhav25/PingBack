import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Prisma does not load env files itself. Production migrations set PRISMA_ENV_FILE.
const envFile = process.env.PRISMA_ENV_FILE ?? ".env.local";
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // `prisma generate` runs on Vercel without this value, so it may be empty.
  datasource: { url: process.env.DIRECT_URL ?? "" },
});
