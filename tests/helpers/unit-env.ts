// Unit tests never use real settings, so they also run without .env.local.
Object.assign(process.env, {
  APP_URL: "http://localhost:3000",
  DATABASE_URL: "postgresql://unused",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "unused",
  ADMIN_EMAIL: "Owner@Example.com",
  INSTAGRAM_MODE: "mock",
  IG_API_VERSION: "v27.0",
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
  CRON_SECRET: "x".repeat(64),
});
