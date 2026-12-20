-- "Want to see more?" on client links (David 2026-12-19): a client taps a tool Stephanie didn't include (Future Refinance,
-- Cost of waiting...) to ask her to add it. One row per tool per client file. Stephanie gets an email right away, and the
-- workspace shows "John asked to see X" with "Add it" / "Not now" when she opens the file (done_at set either way).
--
-- Run once in the Supabase SQL editor (paste all of it, click Run). Safe to run again.

create table if not exists public.more_asks (
  comparison_id uuid not null references public.comparisons(id) on delete cascade,
  kind text not null,                 -- fr, cow, rvb, amort, debt, equity, heloc...
  visitor text,                       -- "staff" when a loan officer tried the link
  asked_at timestamptz not null default now(),
  done_at timestamptz,                -- when Stephanie tapped Add it or Not now
  added boolean,
  primary key (comparison_id, kind)
);
alter table public.more_asks enable row level security;

drop policy if exists "staff read more asks" on public.more_asks;
create policy "staff read more asks" on public.more_asks
  for select to authenticated using (public.is_staff());
drop policy if exists "staff write more asks" on public.more_asks;
create policy "staff write more asks" on public.more_asks
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

revoke all on public.more_asks from anon, authenticated;
grant select, update on public.more_asks to authenticated;
grant all on public.more_asks to service_role;
