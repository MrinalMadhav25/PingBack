-- Run by hand in the PRODUCTION Supabase project: SQL Editor > New query.
-- Run it after the first production migration and deployment. Never save real secrets in this file.

-- Step 1. Extensions.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Step 2. Store the address and secret, once. Replace both values, run, and do not save the query.
-- select vault.create_secret('https://<your-app>.vercel.app', 'app_url');
-- select vault.create_secret('<CRON_SECRET from Vercel>', 'cron_secret');

-- Step 3. Every minute, call the tick if work is due, and at least every 5 minutes.
-- Running this again replaces the schedule.
select cron.schedule('app-tick', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'app_url') || '/api/jobs/tick',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  )
  where extract(minute from now())::int % 5 = 0
     or exists (select 1 from public."Job"
          where "status" = 'QUEUED' and "runAt" <= now() at time zone 'utc')
     or exists (select 1 from public."Job"
          where "status" = 'RUNNING' and "lockedAt" < now() at time zone 'utc' - interval '3 minutes')
     or exists (select 1 from public."ScheduledPost"
          where "status" = 'SCHEDULED' and "scheduledAt" <= now() at time zone 'utc');
$$);
-- Comment checks need no condition here: they run every 5 minutes, or sooner while the dashboard is open (D41).

-- Checks:
-- select * from cron.job_run_details order by start_time desc limit 5;
-- select id, status_code, error_msg, created from net._http_response order by created desc limit 5;
-- Stop: select cron.unschedule('app-tick');
