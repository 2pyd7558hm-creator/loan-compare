-- Partner agents (David 2026-12-22): each real estate agent we work with gets their own page of our calculators,
-- compare.thatmortgagecouple.com/a/<slug>, with their photo and Stephanie's. Staff add agents on partners.html.
--
-- The page reads only the agent's public card (name, brokerage, phone, license, photo) through partner_page(), which also
-- counts the visit. The agent's email is never sent to the page. Leads from the page note the agent (web_leads.partner_slug);
-- the agent is emailed only when the buyer ticks "Let <agent> know too" (web_leads.partner_told).
--
-- Run once in the Supabase SQL editor (paste all of it, click Run). Safe to run again.

create table if not exists public.partner_agents (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  name text not null check (length(name) between 2 and 80),
  broker text, email text, phone text, license text,
  photo text check (photo is null or length(photo) < 300000),   -- small JPEG as a data URL, same as File details > Buyer's agent
  page_on boolean not null default true,
  visits integer not null default 0,
  leads integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.partner_agents enable row level security;

drop policy if exists "staff manage partner agents" on public.partner_agents;
create policy "staff manage partner agents" on public.partner_agents
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

revoke all on public.partner_agents from anon, authenticated;
grant select, insert, update, delete on public.partner_agents to authenticated;
grant all on public.partner_agents to service_role;

-- The agent page's one read: the public card of an agent whose page is on, and one more visit counted.
create or replace function public.partner_page(p_slug text, p_count boolean default true)
returns json language plpgsql security definer set search_path = public as $$
declare r public.partner_agents;
begin
  select * into r from public.partner_agents where slug = lower(p_slug) and page_on;
  if not found then return null; end if;
  if p_count then update public.partner_agents set visits = visits + 1 where id = r.id; end if;
  return json_build_object('slug', r.slug, 'name', r.name, 'broker', r.broker, 'phone', r.phone, 'license', r.license, 'photo', r.photo);
end $$;
revoke all on function public.partner_page(text, boolean) from public;
grant execute on function public.partner_page(text, boolean) to anon, authenticated;

alter table public.web_leads add column if not exists partner_slug text;
alter table public.web_leads add column if not exists partner_told boolean not null default false;

notify pgrst, 'reload schema';
