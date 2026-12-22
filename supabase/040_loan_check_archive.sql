-- Loan Estimate check requests are kept, not deleted (David 2026-12-22: "hold these like we do quotes for 5 years", in an archive).
-- State rules we checked ask for 5 years at most where Stephanie is licensed; New Mexico asks for 6. Nothing here ever deletes on its own.
-- 1) web_leads.archived_at: archived requests leave the working lists; "Put back" clears it.
-- 2) Signed-in staff can't delete a Loan Estimate request or its answers any more. Other website leads can still be deleted.
-- RUN 2026-12-22. Safe to run again. Changes no saved request.
alter table public.web_leads add column if not exists archived_at timestamptz;

drop policy if exists "staff delete web leads" on public.web_leads;
create policy "staff delete web leads" on public.web_leads for delete to authenticated
  using (public.is_staff() and (profile->'loan_check') is null);

revoke delete on public.loan_check_answers from authenticated;

notify pgrst, 'reload schema';
