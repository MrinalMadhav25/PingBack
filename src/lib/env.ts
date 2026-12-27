import "server-only";
import { z } from "zod";

const schema = z.object({
  APP_URL: z.url().transform((url) => url.replace(/\/+$/, "")),
  DATABASE_URL: z.string().min(1),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  ADMIN_EMAIL: z.email().transform((email) => email.toLowerCase()),
  INSTAGRAM_MODE: z.enum(["live", "mock"]),
  IG_API_VERSION: z.string().regex(/^v\d+\.\d+$/),
  TOKEN_ENCRYPTION_KEY: z
    .string()
    .refine((key) => Buffer.from(key, "base64").length === 32, "must be 32 bytes in base64"),
  CRON_SECRET: z.string().min(32),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Validated on first use, so a build does not need the secrets. Never prints values. */
export function env(): Env {
  if (cached) return cached;
  const result = schema.safeParse(process.env);
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid environment variables. ${problems.join("; ")}`);
  }
  cached = result.data;
  return cached;
}
