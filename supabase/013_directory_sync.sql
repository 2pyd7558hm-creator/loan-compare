-- Automatic lender directory updates (edge function directory-sync).
-- Replaces the private lender_directory row 'programs' in one transaction, keeping the old one as 'programs_previous'
-- so it can be put back. Only the server role can run it.
create or replace function public.replace_lender_directory(new_data jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  if jsonb_typeof(new_data->'programs') <> 'array' or jsonb_array_length(new_data->'programs') < 100 then
    raise exception 'refusing a directory with fewer than 100 programs';
  end if;
  insert into public.lender_directory (id, data, updated_at)
    select 'programs_previous', data, updated_at from public.lender_directory where id = 'programs'
  on conflict (id) do update set data = excluded.data, updated_at = excluded.updated_at;
  insert into public.lender_directory (id, data, updated_at) values ('programs', new_data, now())
  on conflict (id) do update set data = excluded.data, updated_at = now();
  return jsonb_array_length(new_data->'programs');
end;
$$;
revoke all on function public.replace_lender_directory(jsonb) from public, anon, authenticated;
grant execute on function public.replace_lender_directory(jsonb) to service_role;

-- To roll back to the copy before the last update, run:
--   select public.replace_lender_directory((select data from public.lender_directory where id = 'programs_previous'));
-- (this swaps them, so running it again undoes the rollback)

notify pgrst, 'reload schema';
