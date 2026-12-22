-- "Decide together" (David 2026-12-22, decide-together.js): two people on the same client link answer apart, then see where
-- they agree. Which home (10 points each), and how to split some extra money a month between debts, the house, savings and life.
--
-- One row per client file. David OK'd saving a debt's kind, balance, rate and payment here (card, 2026-12-21): never a lender's
-- name, an account number or income. Written and read only by the draft-reader function ("together" mode, which cleans it).
-- Each person has a key; nobody gets the other's answers until both are done. Staff can read only the part they chose to
-- send Stephanie (sent), never the separate answers. "Start over" on the link deletes the row; so does deleting the client.
--
-- Run once in the Supabase SQL editor (paste all of it, click Run). Safe to run again.

create table if not exists public.couple_decisions (
  comparison_id uuid primary key references public.comparisons(id) on delete cascade,
  name_a text not null,
  name_b text not null,
  key_a uuid not null default gen_random_uuid(),
  key_b uuid,                                 -- null until the second person opens it
  homes jsonb,                                -- which homes they're choosing between: ["address|price", ...]
  money jsonb,                                -- { amount, debts: [{ kind, bal, rate, pay }] }
  a_home jsonb, b_home jsonb,                 -- { p: points, w: which home does better, done }
  a_money jsonb, b_money jsonb,               -- { x: the split, done }
  ours jsonb,                                 -- the plan they adjust together
  rev int not null default 0,                 -- goes up when the plan changes, so an old "Works for me" stops counting
  a_ok int, b_ok int,                         -- the rev each one said yes to
  sent jsonb,                                 -- { plan | pay | list: { at, lines } }: what they sent Stephanie
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.couple_decisions enable row level security;

drop policy if exists "staff read what couples sent" on public.couple_decisions;
create policy "staff read what couples sent" on public.couple_decisions
  for select to authenticated using (public.is_staff());

revoke all on public.couple_decisions from anon, authenticated;
grant select (comparison_id, sent) on public.couple_decisions to authenticated;
grant all on public.couple_decisions to service_role;

notify pgrst, 'reload schema';
