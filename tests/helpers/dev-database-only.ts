import { db } from "@/lib/db";

// These tests write to the database, so they refuse to run anywhere but the dev project.
const DEV_PROJECT = "vhfhywgyfygabwxidkzw";

if (!process.env.DATABASE_URL?.includes(DEV_PROJECT) || process.env.INSTAGRAM_MODE !== "mock") {
  throw new Error("Database tests run only against the dev database, with INSTAGRAM_MODE=mock.");
}

// Tests must never use up the free Gemini requests.
process.env.LLM_PROVIDER = "mock";

// Tests run side by side and far from the database, so they get more connections than the app.
db(12);
