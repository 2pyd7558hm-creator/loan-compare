-- Public website chat ("Ask That Mortgage Couple") and its lead form. Run once in the Supabase SQL editor.
-- Only the draft-reader function (with the service role) touches these tables. The public and the browser can't
-- read or write them directly. Staff can read, mark and delete website leads from leads.html.

-- Message counters for the chat's limits: per conversation, per visitor (internet address, stored only as a
-- scrambled code), and for the whole website per day and per month. Rows older than 60 days are removed automatically.
create table if not exists public.ask_usage (
  day date not null,
  kind text not null,               -- chat_session, chat_ip, chat_all, lead_session, lead_ip, lead_all
  key text not null,
  n int not null default 0,
  primary key (day, kind, key)
);
create index if not exists ask_usage_kind_key_idx on public.ask_usage (kind, key);
alter table public.ask_usage enable row level security;

-- Conversations that passed the "I'm human" check (Cloudflare Turnstile)
create table if not exists public.ask_sessions (
  id text primary key,
  ip_hash text,
  created_at timestamptz not null default now()
);
alter table public.ask_sessions enable row level security;

-- Checks every limit; if all are fine, counts this message and returns 'ok'. Otherwise returns which limit was hit.
create or replace function public.ask_gate(p_kind text, p_ip text, p_session text,
  p_session_max int, p_ip_max int, p_day_max int, p_month_max int)
returns text language plpgsql security definer set search_path = public as $$
declare
  d date := (now() at time zone 'America/Denver')::date;
  m date := date_trunc('month', (now() at time zone 'America/Denver'))::date;
  v int;
begin
  delete from ask_usage where day < d - 60;
  delete from ask_sessions where created_at < now() - interval '60 days';
  select coalesce(sum(n), 0) into v from ask_usage where kind = p_kind || '_session' and key = p_session;
  if v >= p_session_max then return 'session'; end if;
  select coalesce(sum(n), 0) into v from ask_usage where day = d and kind = p_kind || '_ip' and key = p_ip;
  if v >= p_ip_max then return 'ip'; end if;
  select coalesce(sum(n), 0) into v from ask_usage where day = d and kind = p_kind || '_all';
  if v >= p_day_max then return 'day'; end if;
  select coalesce(sum(n), 0) into v from ask_usage where day >= m and kind = p_kind || '_all';
  if v >= p_month_max then return 'month'; end if;
  insert into ask_usage (day, kind, key, n) values
    (d, p_kind || '_session', p_session, 1), (d, p_kind || '_ip', p_ip, 1), (d, p_kind || '_all', 'all', 1)
  on conflict (day, kind, key) do update set n = ask_usage.n + 1;
  return 'ok';
end $$;
revoke all on function public.ask_gate(text, text, text, int, int, int, int) from public, anon, authenticated;
grant execute on function public.ask_gate(text, text, text, int, int, int, int) to service_role;

-- Website leads: only people who ticked the consent box. We keep the exact consent wording they agreed to and when.
-- No chat transcript is stored: just the short summary for Stephanie and the rough numbers.
create table if not exists public.web_leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  first_name text,
  phone text,
  email text,
  best_time text,
  summary text,
  profile jsonb,
  consent boolean not null check (consent),
  consent_text text not null,
  consent_at timestamptz not null default now(),
  page_url text,
  ip_hash text,
  session_id text,
  status text not null default 'new' check (status in ('new', 'contacted'))
);
create index if not exists web_leads_created_idx on public.web_leads (created_at desc);
alter table public.web_leads enable row level security;
create policy "staff read web leads" on public.web_leads for select to authenticated using (public.is_staff());
create policy "staff update web leads" on public.web_leads for update to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "staff delete web leads" on public.web_leads for delete to authenticated using (public.is_staff());

revoke all on public.ask_usage, public.ask_sessions, public.web_leads from anon, authenticated;
grant select, update, delete on public.web_leads to authenticated;
grant all on public.ask_usage, public.ask_sessions, public.web_leads to service_role;
