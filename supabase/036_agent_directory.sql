-- Agent list from Surefire (David 2026-12-22): Agent pages (partners.html) can find an agent from the real estate agents
-- already in Surefire, until our own CRM replaces it. Staff load the Surefire project's CSV on partners.html
-- ("Update from a Surefire file"); every load replaces the whole list. The file itself never goes in GitHub.
--
-- Staff only: no public page reads this table. An agent gets a public page only when staff add them on Agent pages
-- (that copies name, brokerage, email, mobile and license into partner_agents).
--
-- Run once in the Supabase SQL editor (paste all of it, click Run). Safe to run again.

create table if not exists public.agent_directory (
  id bigint generated always as identity primary key,
  first_name text, last_name text,
  name text not null check (length(name) between 2 and 80),
  brokerage text, city_state text, email text, mobile text, license text,
  contact_type text,
  loans_closed integer not null default 0,
  most_recent_deal text, role_on_deals text,
  dup_group text, notes text,
  surefire_id text,
  source_file text,
  imported_at timestamptz not null default now()
);
alter table public.agent_directory enable row level security;

drop policy if exists "staff manage agent directory" on public.agent_directory;
create policy "staff manage agent directory" on public.agent_directory
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

revoke all on public.agent_directory from anon, authenticated;
grant select, insert, delete on public.agent_directory to authenticated;
grant all on public.agent_directory to service_role;

notify pgrst, 'reload schema';
