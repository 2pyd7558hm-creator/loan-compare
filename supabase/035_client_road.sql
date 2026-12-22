-- Road to keys (David 2026-12-22). Run once in the Supabase SQL editor. Safe to run again.
-- What a client's private link may know about where their loan is: the steps since they went under contract, with dates,
-- plus the city, state and whether it's a refinance. Never the raw Arive record. Nothing comes back before Loan Setup, or once
-- a loan is adverse, withdrawn or back to pre-approved; a step we don't show clients (such as Suspended) is left out.
-- The steps come from comparisons.arive -> 'history', kept by the arive-calculators function.
create or replace function public.get_client_road(token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with c as (
    select arive from public.comparisons
    where share_token = token and shared = true and (not archived or link_off_at > now()) and jsonb_typeof(arive) = 'object'
  ), h as (
    select x.v ->> 's' as s, x.v ->> 'at' as at, x.n
    from c, jsonb_array_elements(case when jsonb_typeof(c.arive -> 'history') = 'array' then c.arive -> 'history'
      else jsonb_build_array(jsonb_build_object('s', c.arive ->> 'status', 'at', c.arive ->> 'receivedAt')) end) with ordinality x(v, n)
  ), steps as (
    select jsonb_agg(jsonb_build_object('s', s, 'at', at) order by n) as a from h
    where s ~ '^(LOAN_SETUP|DISCLOS|UNDERWRIT|SUBMITTED|APPROVED_WITH|CONDITIONAL|RESUBMI|CLEAR_TO_CLOSE|DOCS|LOAN_FUNDED|FUNDED|BROKER_CHECK|LOAN_FINALI|FINALI|COMMISSION)'
      and n > coalesce((select max(n) from h where s ~ '^(APPLICATION|QUALIF|PRE_?APP|ADVERSE|WITHDRAW|DENIED|DECLIN|CANCEL|INCOMPLETE|REJECT|RESCIND)'), 0)
  )
  select case when steps.a is null then null else jsonb_build_object(
    'steps', steps.a,
    'refi', coalesce((c.arive -> 'loan' ->> 'refinance')::boolean, false),
    'use', c.arive -> 'property' ->> 'use',
    'city', c.arive -> 'property' ->> 'city',
    'state', c.arive -> 'property' ->> 'state') end
  from c, steps;
$$;
revoke all on function public.get_client_road(uuid) from public;
grant execute on function public.get_client_road(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
