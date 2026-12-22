-- Loan Estimate check: Stephanie gets one email per check-in ask (edge function loan-check-note). Once it's sent the ask is locked,
-- so a page can't be used to email her again and again. Same function as 038 with one more condition. Safe to run again.
create or replace function public.loan_check_checkin(p_key uuid, p_before boolean, p_rates boolean, p_closing date default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_closing is not null and (p_closing < current_date - 1 or p_closing > current_date + 730) then p_closing := null; end if;
  update public.loan_check_answers
    set checkin = jsonb_build_object('before', coalesce(p_before, false), 'rates', coalesce(p_rates, false), 'closing', p_closing, 'at', now())
    where id = p_key and answer->>'call' = 'theirs' and created_at > now() - interval '365 days' and checkin->>'mailed' is null;
  return found;
end $$;
notify pgrst, 'reload schema';
