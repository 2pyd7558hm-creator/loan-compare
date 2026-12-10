-- Saved lender searches (David 2026-12-10: "would saving the searches help us get better over time?" -> yes).
-- Each Lender finder (lenders.html) and workspace "Ask Lenders" search: the question (client name taken out in the workspace;
-- emails, phone and ID numbers taken out on both pages), the filters, how many programs fit, the top matches, the programs ruled
-- out by one limit, and the AI's answer. Staff only. Kept 90 days: every new search deletes the ones older than that.
-- Never in GitHub. Used to spot searches that came back empty, missing tags and data gaps to send the Investor Directory.
create table if not exists public.lender_searches (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  created_by text,
  source text not null default 'finder' check (source in ('finder', 'workspace')),
  question text not null default '',
  filters jsonb not null default '{}',
  fits int not null default 0,
  calls int not null default 0,
  top jsonb not null default '[]',
  near jsonb not null default '[]',
  answer text not null default ''
);
alter table public.lender_searches enable row level security;
drop policy if exists "staff read lender searches" on public.lender_searches;
create policy "staff read lender searches" on public.lender_searches for select to authenticated using (public.is_staff());
drop policy if exists "staff add lender searches" on public.lender_searches;
create policy "staff add lender searches" on public.lender_searches for insert to authenticated with check (public.is_staff());
grant select, insert on public.lender_searches to authenticated;
grant usage on sequence public.lender_searches_id_seq to authenticated;
grant all on public.lender_searches to service_role;

-- 90 days, then gone: each insert clears out the old ones
create or replace function public.lender_searches_trim() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.lender_searches where created_at < now() - interval '90 days';
  return null;
end $$;
drop trigger if exists lender_searches_trim on public.lender_searches;
create trigger lender_searches_trim after insert on public.lender_searches for each statement execute function public.lender_searches_trim();
revoke all on function public.lender_searches_trim() from public, anon, authenticated;

notify pgrst, 'reload schema';

-- Looking back (newest first; empty results first is a good place to start):
--   select created_at, source, question, fits, calls, near from public.lender_searches order by (fits + calls) = 0 desc, created_at desc limit 50;
