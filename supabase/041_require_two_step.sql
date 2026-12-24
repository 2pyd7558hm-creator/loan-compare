-- Two-step sign-in REQUIRED for staff data (David 2026-12-23, CRM safeguards plan).
-- DO NOT RUN until David AND Stephanie have both set up an authenticator app and signed in with a code once
-- (Supabase > Authentication > Users: each shows an MFA factor). Then set REQUIRED = true in staff-2fa.js the same day.
-- Every staff rule in this database goes through is_staff(), so this one change makes them all need the code (aal2).
-- Public pages (calculators, website chat, loan check, client links) use the service role or their own functions and are unaffected.
-- Undo (if someone is locked out): run the original body again:  select exists (select 1 from public.staff where user_id = auth.uid());
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid())
     and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;
