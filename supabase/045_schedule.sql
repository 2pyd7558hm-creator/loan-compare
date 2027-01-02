-- The website's "Schedule a time to chat" window (schedule.html + the schedule function). Safe to run again.
-- Nothing works until the calendar is connected and the SCHED_ON secret is true.

create table if not exists public.sched_bookings (
  id uuid primary key default gen_random_uuid(),     -- also the id of the website lead it becomes
  created_at timestamptz not null default now(),
  request_id uuid not null,
  first_name text not null, phone text not null, email text not null, topic text not null default '', ip_hash text,
  start_at timestamptz not null, end_at timestamptz not null check (end_at > start_at),
  keep tstzrange,                                    -- the chat and the 15 minutes after it, set by the trigger below
  status text not null default 'held' check (status in ('held', 'checking', 'booked', 'released', 'cancelled')),
  lead_saved boolean not null default false, mail_status text not null default 'none', cancel_mail text not null default 'none',
  -- The lock: the database itself refuses two live chats with less than 15 minutes between them, even in the same moment
  constraint sched_one_at_a_time exclude using gist (keep with &&) where (status in ('held', 'checking', 'booked'))
);
create unique index if not exists sched_request_idx on public.sched_bookings (request_id) where status in ('held', 'checking', 'booked');
create or replace function public.sched_keep() returns trigger language plpgsql set search_path = public as $$
begin new.keep := tstzrange(new.start_at, new.end_at + interval '15 minutes'); return new; end $$;
drop trigger if exists sched_keep on public.sched_bookings;
create trigger sched_keep before insert or update of start_at, end_at on public.sched_bookings for each row execute function public.sched_keep();

-- One row: the calendar connection. The Google permission is stored scrambled; only the function can unscramble it.
create table if not exists public.sched_google (
  id int primary key default 1 check (id = 1),
  account text,                                      -- the only Google account that may be connected
  token text, calendar_id text,
  busy_ids text[] not null default '{}',             -- calendars that decide what's open, shared as "See only free/busy"
  staff_guest text not null default '',              -- our side's guest on each appointment, hidden from the visitor
  state_hash text, state_until timestamptz, lost_told date, swept_at timestamptz not null default 'epoch'
);
insert into public.sched_google (id) values (1) on conflict do nothing;
alter table public.sched_bookings enable row level security;
alter table public.sched_google enable row level security;
revoke all on public.sched_bookings, public.sched_google from public, anon, authenticated;
grant all on public.sched_bookings, public.sched_google to service_role;

-- Takes the time for this request, or returns nothing if someone else has it. The same request gets its own row back.
create or replace function public.sched_hold(p_request uuid, p_start timestamptz, p_end timestamptz, p_name text, p_phone text, p_email text, p_topic text, p_ip text)
returns setof public.sched_bookings language plpgsql security definer set search_path = public as $$
begin
  -- A hold whose request died before reaching the calendar step
  update sched_bookings set status = 'released' where status = 'held' and created_at < now() - interval '2 minutes';
  return query select * from sched_bookings where request_id = p_request and status in ('held', 'checking', 'booked');
  if found then return; end if;
  begin
    return query insert into sched_bookings (request_id, start_at, end_at, first_name, phone, email, topic, ip_hash)
      values (p_request, p_start, p_end, p_name, p_phone, p_email, p_topic, nullif(p_ip, '')) returning *;
  exception when exclusion_violation or unique_violation then return;
  end;
end $$;
-- How many upcoming chats this email or phone number already has, not counting this request
create or replace function public.sched_upcoming(p_request uuid, p_email text, p_phone text)
returns int language sql security definer set search_path = public as $$
  select count(*)::int from sched_bookings where status in ('held', 'checking', 'booked') and end_at > now() and request_id <> p_request
    and (lower(email) = lower(p_email) or right(regexp_replace(phone, '\D', '', 'g'), 10) = right(regexp_replace(p_phone, '\D', '', 'g'), 10))
$$;
revoke all on function public.sched_keep() from public, anon, authenticated;
revoke all on function public.sched_hold(uuid, timestamptz, timestamptz, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.sched_upcoming(uuid, text, text) from public, anon, authenticated;
grant execute on function public.sched_hold(uuid, timestamptz, timestamptz, text, text, text, text, text) to service_role;
grant execute on function public.sched_upcoming(uuid, text, text) to service_role;
