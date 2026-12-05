-- Staff Lender Finder (lenders.html): lets signed-in STAFF read the private lender program list, nothing else.
-- The table lender_directory stays locked (row level security on, no policies, no table grants to the website roles).
-- This one function hands back the current list only when the person asking is on the staff list (public.staff).
-- Visitors and the public chat can't use it: anon has no access, and a signed-in non-staff user gets "staff only".
create or replace function public.staff_lender_directory()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then
    raise exception 'staff only';
  end if;
  return (
    select jsonb_build_object(
      'captured', data->'captured',
      'updated_at', updated_at,
      'programs', coalesce(data->'programs', '[]'::jsonb),
      'approved_states', data->'approved_states')
    from public.lender_directory where id = 'programs'
  );
end $$;

revoke all on function public.staff_lender_directory() from public, anon;
grant execute on function public.staff_lender_directory() to authenticated;

notify pgrst, 'reload schema';

-- Check (as the SQL editor's admin role this returns "staff only", which is expected; staff see the list on lenders.html):
--   select public.staff_lender_directory();
