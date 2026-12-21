-- Client file links (workspace redesign step 4b, David 2026-12-21). Run once in the Supabase SQL editor. Safe to run again.
-- 1) A backup copy of the pre-approval client list, before anything is linked (staff can't read it from the pages; it's for us)
-- 2) Each pre-approval client can point to its workspace client (comparison_id). Nothing else in their records changes.
-- 3) Starred lenders per client, shared by David and Stephanie. Staff only: client links never read this table.

create table if not exists public.preapproval_borrowers_backup_20261221 as table public.preapproval_borrowers;
alter table public.preapproval_borrowers_backup_20261221 enable row level security;
revoke all on public.preapproval_borrowers_backup_20261221 from anon, authenticated;

alter table public.preapproval_borrowers add column if not exists comparison_id uuid references public.comparisons(id) on delete set null;
create index if not exists preapproval_borrowers_cmp_idx on public.preapproval_borrowers (comparison_id);

-- Link the ones whose name matches exactly one workspace client (same letters, ignoring case and spaces)
update public.preapproval_borrowers b set comparison_id = c.id
from (select lower(regexp_replace(client_name, '\s+', ' ', 'g')) n, (array_agg(id))[1] id, count(*) k
      from public.comparisons group by 1) c
where b.comparison_id is null and lower(regexp_replace(trim(b.name), '\s+', ' ', 'g')) = trim(c.n) and c.k = 1;

create table if not exists public.client_lender_stars (
  id uuid primary key default gen_random_uuid(),
  comparison_id uuid not null references public.comparisons(id) on delete cascade,
  lender text not null,
  program text not null default '',
  starred_by text,
  created_at timestamptz not null default now(),
  unique (comparison_id, lender, program)
);
alter table public.client_lender_stars enable row level security;
drop policy if exists "staff read stars" on public.client_lender_stars;
drop policy if exists "staff add stars" on public.client_lender_stars;
drop policy if exists "staff remove stars" on public.client_lender_stars;
create policy "staff read stars" on public.client_lender_stars for select to authenticated using (public.is_staff());
create policy "staff add stars" on public.client_lender_stars for insert to authenticated with check (public.is_staff());
create policy "staff remove stars" on public.client_lender_stars for delete to authenticated using (public.is_staff());
revoke all on public.client_lender_stars from anon;
grant select, insert, delete on public.client_lender_stars to authenticated;

select (select count(*) from public.preapproval_borrowers_backup_20261221) as backed_up,
       (select count(*) from public.preapproval_borrowers where comparison_id is not null) as linked;
