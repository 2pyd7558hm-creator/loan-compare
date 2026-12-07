-- Public DTI limits per loan type (David 2026-12-07: "per loan type, from our list").
-- directory-sync saves public_dti in the private lender_directory row: numbers only, no lender or program names, e.g.
--   { "captured": "...", "conv": { "usual": 45, "programs": 18 }, "fha": {...}, "va": {...} }
-- This function hands ONLY that piece to anyone (the public affordability calculator). Everything else in the row stays private.
create or replace function public.public_dti_limits()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select data->'public_dti' from public.lender_directory where id = 'programs'), '{}'::jsonb);
$$;

revoke all on function public.public_dti_limits() from public;
grant execute on function public.public_dti_limits() to anon, authenticated;

-- Check:  select public.public_dti_limits();
