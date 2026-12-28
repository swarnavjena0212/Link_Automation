-- The clock. Run once in the Supabase SQL Editor, after the migrations and after the site is live.
-- Every minute it looks for due posts, and calls the site only when there is one.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule('sundial-due-posts', '* * * * *', $$
  select net.http_post(
    url := 'https://link-automation-iota.vercel.app/linkedin/due',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select secret from private.scheduler)),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  ) where exists (select 1 from private.due_posts)
$$);

select cron.schedule('sundial-tidy-clock-log', '0 3 * * *', $$ delete from cron.job_run_details where end_time < now() - interval '7 days' $$);
