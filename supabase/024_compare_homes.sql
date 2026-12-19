-- "Compare homes" (David 2026-12-19): on a client's private link, the buyer adds screenshots or photos of the listings
-- they like. The draft-reader function reads each picture once (price, taxes, HOA, seller offers) and throws the picture
-- away: pictures are never stored anywhere. Only the numbers are kept here, so Stephanie can see which homes they compared
-- (in her view email and under Client views in the workspace).
--
-- compare_homes: one row per client file, the list of homes and which loan option they used.
-- listing_reads: one row per picture or pasted listing read, for the daily limits (no picture, no text, no address).
--
-- Run once in the Supabase SQL editor (paste all of it, click Run). Safe to run again.

create table if not exists public.compare_homes (
  comparison_id uuid primary key references public.comparisons(id) on delete cascade,
  homes jsonb not null default '[]'::jsonb,  -- [{ address, price, taxes, hoa, credit, credit_use, buydown, ... }]
  loan int,                                   -- which loan option (0 = A) the side-by-side used
  visitor text,                               -- "staff" when a loan officer made the list
  sent_at timestamptz,                        -- when the client tapped "Send these to Stephanie"
  updated_at timestamptz not null default now(),
  notified_at timestamptz                     -- when the latest list went out in a view email
);
alter table public.compare_homes enable row level security;

drop policy if exists "staff read compare homes" on public.compare_homes;
create policy "staff read compare homes" on public.compare_homes
  for select to authenticated using (public.is_staff());
drop policy if exists "staff write compare homes" on public.compare_homes;
create policy "staff write compare homes" on public.compare_homes
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

revoke all on public.compare_homes from anon, authenticated;
grant select, insert, update, delete on public.compare_homes to authenticated;
grant all on public.compare_homes to service_role;

create table if not exists public.listing_reads (
  id bigint generated always as identity primary key,
  comparison_id uuid references public.comparisons(id) on delete cascade,
  visitor text,
  created_at timestamptz not null default now()
);
create index if not exists listing_reads_cmp_idx on public.listing_reads (comparison_id, created_at desc);
create index if not exists listing_reads_day_idx on public.listing_reads (created_at);
alter table public.listing_reads enable row level security;
revoke all on public.listing_reads from anon, authenticated;
grant all on public.listing_reads to service_role;
