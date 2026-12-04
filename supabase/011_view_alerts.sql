-- View alerts: when a client opens their private link, Stephanie gets one short email after they leave,
-- saying when they looked, for how long, on what kind of device, which parts they spent time on, and whether
-- they printed or copied anything. Staff also see "Viewed" in Saved clients and the visit list in Client file.
--
-- Only the draft-reader function (with the service role) writes visits. No internet address, location or
-- browser fingerprint is kept: just times, section names, the kind of device ("iPhone", "Windows computer")
-- and a random code the client's browser makes up, so a repeat visit from the same device can be told apart.
-- Visits are removed with the client, and automatically after 18 months.
--
-- Run once in the Supabase SQL editor (paste all of it, click Run). Safe to run again.

create table if not exists public.comparison_views (
  id uuid primary key default gen_random_uuid(),
  comparison_id uuid not null references public.comparisons(id) on delete cascade,
  visitor text,                       -- random code made up by the client's browser (not a person or device ID)
  device text,                        -- "iPhone", "Android phone", "Windows computer", ...
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  ended boolean not null default false,       -- the page said goodbye (closed, switched apps)
  seconds int not null default 0,             -- time the page was on screen
  live_seconds int not null default 0,        -- of that, time while a loan officer was presenting live
  sections jsonb not null default '{}'::jsonb, -- seconds per part of the loan comparison
  tabs jsonb not null default '{}'::jsonb,     -- seconds per calculator tab (by its title)
  actions jsonb not null default '{}'::jsonb,  -- print, copy, call, text, years tried, bottom reached
  notified_at timestamptz,            -- when the email went out (or was skipped)
  note text                           -- 'emailed', 'short', 'live', 'no email set up', 'failed: ...'
);
create index if not exists comparison_views_cmp_idx on public.comparison_views (comparison_id, started_at desc);
create index if not exists comparison_views_due_idx on public.comparison_views (last_seen_at) where notified_at is null;
alter table public.comparison_views enable row level security;

drop policy if exists "staff read comparison views" on public.comparison_views;
create policy "staff read comparison views" on public.comparison_views
  for select to authenticated using (public.is_staff());

revoke all on public.comparison_views from anon, authenticated;
grant select on public.comparison_views to authenticated;
grant all on public.comparison_views to service_role;

-- Visits that are over and haven't been emailed yet, claimed once so two runs can't send the same email.
-- Over = the page said goodbye 3+ minutes ago, or nothing heard for 10+ minutes.
-- One email per client per hour at most: a visit stays waiting while one went out for that client in the last hour.
create or replace function public.claim_due_views()
returns setof public.comparison_views
language plpgsql security definer set search_path = public as $$
begin
  delete from comparison_views where started_at < now() - interval '18 months';
  return query
  update comparison_views v set notified_at = now(), note = 'sending'
  where v.notified_at is null
    and ((v.ended and v.last_seen_at < now() - interval '3 minutes') or v.last_seen_at < now() - interval '10 minutes')
    and not exists (select 1 from comparison_views w where w.comparison_id = v.comparison_id
                    and w.note = 'emailed' and w.notified_at > now() - interval '1 hour')
  returning v.*;
end $$;
revoke all on function public.claim_due_views() from public, anon, authenticated;
grant execute on function public.claim_due_views() to service_role;

-- Every 5 minutes, ask the function to send any emails that are due. Uses only the public (publishable) key.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
select cron.unschedule('view-alerts') where exists (select 1 from cron.job where jobname = 'view-alerts');
select cron.schedule('view-alerts', '*/5 * * * *', $job$
  select net.http_post(
    url := 'https://qrtyewmkarwtphcoqlko.supabase.co/functions/v1/draft-reader',
    headers := '{"Content-Type": "application/json", "apikey": "sb_publishable_8lBhstmey8uIbNnJelcbqQ_H8WpOHKT", "Authorization": "Bearer sb_publishable_8lBhstmey8uIbNnJelcbqQ_H8WpOHKT"}'::jsonb,
    body := '{"mode": "view_flush"}'::jsonb
  );
$job$);
