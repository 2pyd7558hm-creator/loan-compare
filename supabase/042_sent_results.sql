-- "Send to my agent" / "Send to my child" (David 2026-12-31): the results someone chose to send from a public calculator.
--
-- lines holds only the lines they left on, as plain numbers (cleanSent in draft-reader). What they typed is never saved.
-- The person reading opens it with the private token; nobody can list or guess them. The numbers are erased when the sender stops
-- sharing or after 60 days. Agent sends stay as a lead (name + contact) until staff delete them; family sends are deleted.
-- Written only by the draft-reader function ("sent" mode). Staff see agent sends only: family ones are nobody's lead.
--
-- Run once in the Supabase SQL editor (paste all of it, click Run). Safe to run again.

create table if not exists public.sent_results (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  token uuid not null unique default gen_random_uuid(),     -- in the link
  stop_key uuid not null default gen_random_uuid(),         -- stays on the sender's device; turns the page off
  kind text not null,                                       -- which calculator
  audience text not null check (audience in ('agent', 'child', 'other')),
  first_name text,                                          -- the sender's first name
  agent_name text, agent_phone text, agent_email text,      -- agent sends only
  lines jsonb not null,
  expires_at timestamptz not null default now() + interval '60 days',
  stopped_at timestamptz,
  first_opened_at timestamptz,
  page_asked_at timestamptz,                                -- the agent tapped "Ask for my page"
  status text not null default 'new' check (status in ('new', 'contacted')),
  ip_hash text, session_id text
);
create index if not exists sent_results_created_idx on public.sent_results (created_at desc);
alter table public.sent_results enable row level security;

drop policy if exists "staff read agent sends" on public.sent_results;
create policy "staff read agent sends" on public.sent_results for select to authenticated using (public.is_staff() and audience = 'agent');
drop policy if exists "staff update agent sends" on public.sent_results;
create policy "staff update agent sends" on public.sent_results for update to authenticated using (public.is_staff() and audience = 'agent') with check (public.is_staff() and audience = 'agent');
drop policy if exists "staff delete agent sends" on public.sent_results;
create policy "staff delete agent sends" on public.sent_results for delete to authenticated using (public.is_staff() and audience = 'agent');

revoke all on public.sent_results from anon, authenticated;
grant select (id, created_at, kind, audience, first_name, agent_name, agent_phone, agent_email, lines, expires_at, stopped_at, first_opened_at, page_asked_at, status) on public.sent_results to authenticated;
grant update (status) on public.sent_results to authenticated;
grant delete on public.sent_results to authenticated;
grant all on public.sent_results to service_role;

notify pgrst, 'reload schema';
