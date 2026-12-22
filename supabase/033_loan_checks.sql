-- Loan Estimate check (loan-check.html, David 2026-12-22). NOT RUN YET. Run once in the Supabase SQL editor; safe to run again.
-- 1) licensed_states(): the states we lend in, codes only. The list comes from the Investor Directory send, never typed into a page.
-- 2) loan_check_answers: what Stephanie priced for one request (loan-checks.html). The borrower opens it with a private link.
--    Holds loan numbers only: no address, loan number, lender or file (we never get those). Deleting the lead deletes it.
-- The request itself is a normal website lead (web_leads), with the loan numbers in profile.loan_check.

create or replace function public.licensed_states()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'xpert', coalesce(data->'approved_states'->'codes', '[]'::jsonb),
    'ours', coalesce((select o->'codes' from jsonb_array_elements(
        case when jsonb_typeof(data->'approved_states'->'loan_officers') = 'array' then data->'approved_states'->'loan_officers' else '[]'::jsonb end) o
      where o->>'name' ilike '%stephanie%' limit 1), '[]'::jsonb))
  from public.lender_directory where id = 'programs';
$$;
revoke all on function public.licensed_states() from public;
grant execute on function public.licensed_states() to anon, authenticated;

create table if not exists public.loan_check_answers (
  id uuid primary key default gen_random_uuid(),            -- the private link's key
  lead_id uuid not null references public.web_leads(id) on delete cascade,
  numbers jsonb not null check (length(numbers::text) < 4000),  -- theirs, as they sent them
  answer jsonb not null check (length(answer::text) < 2000),    -- rate, apr, points, fees, note
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
create index if not exists loan_check_answers_lead_idx on public.loan_check_answers (lead_id, created_at desc);
alter table public.loan_check_answers enable row level security;
drop policy if exists "staff manage loan check answers" on public.loan_check_answers;
create policy "staff manage loan check answers" on public.loan_check_answers
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
revoke all on public.loan_check_answers from anon, authenticated;
grant select, insert, delete on public.loan_check_answers to authenticated;
grant all on public.loan_check_answers to service_role;

-- The borrower's one read: a single answer, by its key, for 30 days. Notes the first time it's opened (not by staff).
create or replace function public.loan_check_answer(p_key uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.loan_check_answers; who text;
begin
  select * into r from public.loan_check_answers where id = p_key and created_at > now() - interval '30 days';
  if not found then return null; end if;
  if r.seen_at is null and not coalesce(public.is_staff(), false) then update public.loan_check_answers set seen_at = now() where id = r.id; end if;
  select first_name into who from public.web_leads where id = r.lead_id;
  return jsonb_build_object('first_name', who, 'numbers', r.numbers, 'answer', r.answer, 'created_at', r.created_at);
end $$;
revoke all on function public.loan_check_answer(uuid) from public;
grant execute on function public.loan_check_answer(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
