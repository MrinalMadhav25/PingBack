import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  resolve: {
    alias: {
      "@": path("./src"),
      // server-only throws outside Next.js.
      "server-only": path("./tests/helpers/empty.ts"),
    },
  },
  test: {
    projects: [
      { extends: true, test: { name: "unit", include: ["tests/unit/**/*.test.ts"], setupFiles: ["tests/helpers/unit-env.ts"] } },
      {
        extends: true,
        test: {
          name: "db",
          include: ["tests/integration/**/*.test.ts"],
          setupFiles: ["tests/helpers/dev-database-only.ts"],
          // Each file opens 12 connections, and the free database closes them when there are too many.
          maxWorkers: 3,
          maxConcurrency: 12,
          testTimeout: 120_000,
          hookTimeout: 60_000,
        },
      },
      // Real Gemini requests, so only by hand and spaced out.
      { extends: true, test: { name: "bot", include: ["tests/bot/**/*.test.ts"], testTimeout: 600_000, maxConcurrency: 40 } },
    ],
  },
});
