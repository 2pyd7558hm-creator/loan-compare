-- TEST scheduling window (schedule-preview.html + the schedule-test function). Made-up details only. Nothing here touches the live
-- leads table or the live chat. Run once in the Supabase SQL editor. Safe to run again.
-- To remove the whole test: drop table public.sched_test_bookings, public.sched_test_google; drop function public.sched_test_hold;

create table if not exists public.sched_test_bookings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  request_id uuid not null,
  first_name text not null, phone text not null, email text not null, topic text not null default '',
  start_at timestamptz not null, end_at timestamptz not null check (end_at > start_at),
  status text not null default 'held' check (status in ('held', 'checking', 'booked', 'released')),
  mail_status text not null default '',
  -- The lock: the database itself refuses a second live booking that overlaps
  constraint sched_test_one_at_a_time exclude using gist (tstzrange(start_at, end_at) with &&) where (status <> 'released')
);
create unique index if not exists sched_test_request_idx on public.sched_test_bookings (request_id) where status <> 'released';

-- One row: the test calendar's connection. The Google permission is stored scrambled; only the function can unscramble it.
create table if not exists public.sched_test_google (
  id int primary key default 1 check (id = 1),
  token text, calendar_id text,
  busy_ids text[] not null default '{primary}', -- calendars that decide what's open; can be one shared as "See only free/busy"
  staff_guest text not null default '',         -- our side's guest on each appointment (hidden from the visitor); a test address only
  state_hash text, state_until timestamptz, lost_told date
);
alter table public.sched_test_bookings enable row level security;
alter table public.sched_test_google enable row level security;
revoke all on public.sched_test_bookings, public.sched_test_google from public, anon, authenticated;
grant all on public.sched_test_bookings, public.sched_test_google to service_role;

-- Takes the time for this request, or returns nothing if someone else has it. The same request gets its own row back.
create or replace function public.sched_test_hold(p_request uuid, p_start timestamptz, p_end timestamptz, p_name text, p_phone text, p_email text, p_topic text)
returns setof public.sched_test_bookings language plpgsql security definer set search_path = public as $$
begin
  -- A hold whose request died before reaching the calendar step
  update sched_test_bookings set status = 'released' where status = 'held' and created_at < now() - interval '2 minutes';
  return query select * from sched_test_bookings where request_id = p_request and status <> 'released';
  if found then return; end if;
  begin
    return query insert into sched_test_bookings (request_id, start_at, end_at, first_name, phone, email, topic)
      values (p_request, p_start, p_end, p_name, p_phone, p_email, p_topic) returning *;
  exception when exclusion_violation or unique_violation then return;
  end;
end $$;
revoke all on function public.sched_test_hold(uuid, timestamptz, timestamptz, text, text, text, text) from public, anon, authenticated;
grant execute on function public.sched_test_hold(uuid, timestamptz, timestamptz, text, text, text, text) to service_role;
