-- The weekly client activity note (David 2026-12-22), sent by the weekly-note function. This table only remembers which days
-- a note went out, so the same one is never sent twice. No client details are kept here.
--
-- Deploy the weekly-note function first. Then run this once in the Supabase SQL editor. Safe to run again.
create table if not exists public.weekly_notes (
  sent_on date primary key,
  sent_at timestamptz not null default now()
);
alter table public.weekly_notes enable row level security;
revoke all on public.weekly_notes from anon, authenticated;
grant all on public.weekly_notes to service_role;

-- Mondays, every 10 minutes from 13:00 to 14:59 UTC: that covers 7 AM Mountain in winter and summer. The function sends only
-- in the 7 AM hour, once. The key below is the public (publishable) one.
select cron.unschedule('weekly-note') where exists (select 1 from cron.job where jobname = 'weekly-note');
select cron.schedule('weekly-note', '*/10 13-14 * * 1', $job$
  select net.http_post(
    url := 'https://qrtyewmkarwtphcoqlko.supabase.co/functions/v1/weekly-note',
    headers := '{"Content-Type": "application/json", "apikey": "sb_publishable_8lBhstmey8uIbNnJelcbqQ_H8WpOHKT", "Authorization": "Bearer sb_publishable_8lBhstmey8uIbNnJelcbqQ_H8WpOHKT"}'::jsonb,
    body := '{"mode": "send"}'::jsonb,
    timeout_milliseconds := 30000
  );
$job$);

notify pgrst, 'reload schema';
