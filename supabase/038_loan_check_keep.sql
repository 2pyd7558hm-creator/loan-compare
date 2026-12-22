-- Loan Estimate check, when their offer beats ours (David 2026-12-22). RUN 2026-12-22; safe to run again. Changes no saved request or price.
-- 1) loan_check_answers.checkin: what they asked for on their page (one check-in before closing, a look later if rates drop, closing date).
-- 2) loan_check_answer(): when Stephanie picked "Theirs is better", our price never leaves the database, and the page stays open a year
--    (it's their own loan, so it doesn't go stale the way a price does). Everything else still closes after 30 days.
-- 3) loan_check_checkin(): the borrower saves that ask, with their private link only.

alter table public.loan_check_answers add column if not exists checkin jsonb;

create or replace function public.loan_check_answer(p_key uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.loan_check_answers; who text; keep boolean;
begin
  select * into r from public.loan_check_answers where id = p_key;
  if not found then return null; end if;
  keep := coalesce(r.answer->>'call', '') = 'theirs';
  if r.created_at < now() - (case when keep then interval '365 days' else interval '30 days' end) then return null; end if;
  if r.seen_at is null and not coalesce(public.is_staff(), false) then update public.loan_check_answers set seen_at = now() where id = r.id; end if;
  select first_name into who from public.web_leads where id = r.lead_id;
  return jsonb_build_object('first_name', who, 'numbers', r.numbers, 'created_at', r.created_at, 'checkin', r.checkin,
    'answer', case when keep then jsonb_build_object('call', 'theirs', 'years', r.answer->'years', 'note', r.answer->'note') else r.answer end);
end $$;
revoke all on function public.loan_check_answer(uuid) from public;
grant execute on function public.loan_check_answer(uuid) to anon, authenticated;

create or replace function public.loan_check_checkin(p_key uuid, p_before boolean, p_rates boolean, p_closing date default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_closing is not null and (p_closing < current_date - 1 or p_closing > current_date + 730) then p_closing := null; end if;
  update public.loan_check_answers
    set checkin = jsonb_build_object('before', coalesce(p_before, false), 'rates', coalesce(p_rates, false), 'closing', p_closing, 'at', now())
    where id = p_key and answer->>'call' = 'theirs' and created_at > now() - interval '365 days';
  return found;
end $$;
revoke all on function public.loan_check_checkin(uuid, boolean, boolean, date) from public;
grant execute on function public.loan_check_checkin(uuid, boolean, boolean, date) to anon, authenticated;

notify pgrst, 'reload schema';
