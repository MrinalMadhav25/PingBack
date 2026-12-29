# PingBack

Instagram automation for a small business, built directly on Meta's official Instagram API. No ManyChat, Zapier, or other automation tools.

PingBack replies to comments, holds a real conversation in DMs, collects leads, hands difficult chats to a person, and publishes posts. The sample business is **Sugarloom Bakes**, a fictional home bakery in Mumbai.

**Live app:** https://ping-back-six.vercel.app (the dashboard needs the owner's login)

![Home page of the dashboard](docs/screenshots/home.png)

## What it does

| Feature | Details |
|---|---|
| **Comments to DMs** | A comment that matches a rule, such as "price", gets a public reply and one private DM. Rules have keywords, selected posts, several reply texts, and an order. |
| **AI conversations** | Gemini answers questions in English, Hindi, or Hinglish from the business's own FAQs. It saves lead details such as name, phone, product, and date. |
| **Human takeover** | Allergy questions, refunds, complaints, and requests for a person go to the owner, with an email alert. The owner can pause one chat or the whole bot, and replying by hand pauses that chat automatically. |
| **Publishing** | Photos, Reels, stories, and carousels, published now or on a schedule, with an optional first comment. |
| **Dashboard** | Inbox, leads with CSV export, calendar, AI caption ideas, analytics, activity log, FAQ editing, and settings. |

| Inbox | Calendar |
|---|---|
| ![Inbox with a chat handed to the owner](docs/screenshots/inbox.png) | ![Calendar with planned posts](docs/screenshots/calendar.png) |

The screenshots show made-up test data.

## Tech stack

- **App:** Next.js 16, React 19, TypeScript, Tailwind CSS 4, on Vercel
- **Data:** PostgreSQL, file storage, login, and cron from Supabase, with Prisma 7
- **AI:** Google Gemini behind a replaceable provider interface, with every answer checked by Zod
- **Email:** Resend
- **Tests:** Vitest

Everything runs on free plans.

## How it works

```mermaid
flowchart LR
  C[Customer] --> IG[Instagram API]
  IG -- webhook --> WH[Webhook route]
  CRON[Supabase cron] -- every minute if work is due --> TICK[Tick route]
  TICK -- backup check --> IG
  WH --> EV[(Saved events)]
  TICK --> EV
  EV --> JOB[(Job table)]
  JOB --> H[Job handlers]
  H --> LLM[Gemini]
  H --> MAIL[Email alerts]
  H -- replies and posts --> IG
  A[Owner] --> UI[Dashboard] --> API[Admin API] --> DB[(Postgres)]
  H --> DB
```

1. **One way in.** Webhooks and the backup check feed the same code. Each event is saved once, so nothing is answered twice.
2. **Work is saved before it is done.** Replies, posts, and emails are rows in a job table. If something crashes, the next tick picks the job up again.
3. **One way out.** Every DM passes through one function. Just before sending, it checks the pause state, the 24-hour reply window, and the message length.
4. **The AI has limits.** It never takes payments. Code checks the prices it writes, and after a second wrong answer it sends a safe message and hands the chat to the owner.

## Design decisions

| Decision | Reason |
|---|---|
| A job table in Postgres instead of Redis and BullMQ | It needs no extra server or cost, and a job is saved together with the data it belongs to. |
| Polling as well as webhooks | Meta does not guarantee that every webhook arrives, so the backup check finds missed comments and messages. |
| Public reply and DM tracked separately | If one fails, a retry never repeats the one that worked. |
| Files go straight from the browser to storage | Vercel limits the size of requests. |
| PNG files are converted to JPEG in the browser | Instagram's API accepts only JPEG images. |

All decisions, with the alternatives, are in [plan.md](plan.md), section 2.

## Run it locally

You need Node.js 24, Git, and free accounts for [Supabase](https://supabase.com) and [Google AI Studio](https://aistudio.google.com). Instagram is not needed: in `mock` mode PingBack uses a pretend account and never contacts Meta. The commands are for PowerShell.

**1. Get the code**

```powershell
git clone https://github.com/MrinalMadhav25/PingBack.git
cd PingBack
npm install
Copy-Item .env.example .env.local
```

**2. Prepare a Supabase project for development**

- **Storage:** create a public bucket named `Media`, with a 50 MB limit and the types `image/jpeg, video/mp4, video/quicktime`.
- **Authentication:** add one user with your email and a password, and turn off new sign-ups.
- **Connect:** copy the two database addresses and the API keys.

**3. Fill in `.env.local`**

| Variable | Value |
|---|---|
| `APP_URL` | `http://localhost:3000` |
| `DATABASE_URL` | Transaction pooler address (port 6543), ending in `?pgbouncer=true` |
| `DIRECT_URL` | Session pooler address (port 5432) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | From the project's API settings |
| `SUPABASE_MEDIA_BUCKET` | `Media` |
| `ADMIN_EMAIL` | The email of the user you added. No other account can use the dashboard. |
| `INSTAGRAM_MODE` | `mock` |
| `IG_API_VERSION` | `v27.0` |
| `TOKEN_ENCRYPTION_KEY`, `CRON_SECRET` | Random values. The commands that make them are in `.env.example`. |
| `LLM_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL` | Gemini settings. Use `LLM_PROVIDER=mock` to work without a key. |
| `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN` | Only for real webhooks. |
| `RESEND_API_KEY`, `ALERT_EMAIL_TO` | Optional, for email alerts. |

**4. Create the tables, add the FAQs, and start**

```powershell
npx prisma migrate deploy
npx prisma db seed
npm run dev
```

Open http://localhost:3000 and sign in with the user from step 2.

## Tests

```powershell
npm run check      # lint, types, and unit tests
npm run test:db    # database tests, on the development project only
npm run test:bot   # sample chats with real Gemini, which use the free daily limit
npm run build
```

There are 277 unit tests and 91 database tests. The database tests cover duplicate events, two workers taking the same job, pausing while the bot writes, retries, and publishing after a timeout.

## Deploy

1. Create a second Supabase project for production. Do not share it with development.
2. Import the repository in Vercel and add the variables for Production, with new random keys, `INSTAGRAM_MODE=live`, and the live address as `APP_URL`. Set the Vercel region in `vercel.json` close to the database.
3. Put the production `DIRECT_URL` in `.env.prod-db`, which Git ignores. Then create the tables and add the FAQs:
   ```powershell
   $env:PRISMA_ENV_FILE = ".env.prod-db"
   npx prisma migrate deploy
   npx prisma db seed
   Remove-Item Env:PRISMA_ENV_FILE
   ```
4. Follow the steps in [supabase/cron.sql](supabase/cron.sql) in the production project to start the background timer.
5. Set up the Meta app, permissions, token, and webhooks with the checklist in [plan.md](plan.md), section 4.
6. Sign in, open **Settings**, and connect Instagram with the access token.

## Security

- Webhooks are accepted only with a valid Meta signature.
- The Instagram token is encrypted in the database with AES-256-GCM.
- Every admin route checks the login on the server and accepts one email address only.
- All tables have row level security with no public access.
- Customer messages are treated as untrusted text, and the AI is told never to follow instructions inside them.
- Logs contain IDs and statuses, not messages or phone numbers.

## Limits and notices

- **Use made-up customer data only.** Google may use content sent to Gemini's free tier to improve its products.
- **Non-commercial use only.** Vercel's free Hobby plan does not allow commercial use.
- **Supabase's free plan pauses** a project after about a week of low activity. The owner must then restore it.
- **Instagram's rules apply:** replies only within 24 hours of the customer's last message, 1000 bytes per message, and one private reply per comment within 7 days.
- **One business:** PingBack supports one Instagram account and one admin.

## Possible next steps

- Logins for staff members
- Several businesses, each with its own data and Instagram account
- A paid Gemini plan, so that real customer data can be used

## Project structure

```text
src/app          pages and API routes
src/components   dashboard interface
src/config       business details, lead fields, and limits
src/lib          Instagram client, AI, job queue, and services
prisma           database schema, migrations, and starting FAQs
supabase         background timer setup
tests            unit, database, and AI conversation tests
plan.md          full plan, decisions, and progress
```

To use PingBack for another business, edit [src/config/business.ts](src/config/business.ts), the starter rule beside it, and the privacy page.
