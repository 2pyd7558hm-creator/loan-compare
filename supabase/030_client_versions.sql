-- "My version" (David 2026-12-22): on a client's private link, the client can change the home price, the down payment and
-- what matters most, and it's still there when they come back. Stephanie's plan (comparisons.data) is never changed by it.
--
-- One row per client file, prices, down payments and priorities only: no income, no debts, no contact details.
-- Written only by the draft-reader function ("mine" mode, which cleans it). Staff can read it; client links can't read the
-- table directly. It stays in the client's file after their link ends, and goes when the client is deleted.
--
-- Run once in the Supabase SQL editor (paste all of it, click Run). Safe to run again.

create table if not exists public.client_versions (
  comparison_id uuid primary key references public.comparisons(id) on delete cascade,
  version jsonb,                              -- { on, price, was_price, downs, matter, calcs, opts } (cleanVersion in draft-reader); null = started over
  updated_at timestamptz not null default now(),
  notified_at timestamptz                     -- when the latest changes went out in a view email
);
alter table public.client_versions enable row level security;

drop policy if exists "staff read client versions" on public.client_versions;
create policy "staff read client versions" on public.client_versions
  for select to authenticated using (public.is_staff());

revoke all on public.client_versions from anon, authenticated;
grant select on public.client_versions to authenticated;
grant all on public.client_versions to service_role;

notify pgrst, 'reload schema';
