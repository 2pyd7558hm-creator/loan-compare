-- Arive loans in Saved clients (edge function arive-calculators). Run once in the Supabase SQL editor. Safe to run again.
--
-- archived:        hidden from Saved clients (row, tabs and view history are kept). "Show archived" in the workspace lists them,
--                  and Restore brings one back. Arive archives a client when the loan is Funded, Adverse, withdrawn, denied or cancelled.
-- archived_reason: "Arive: LOAN_FUNDED" etc., or "Archived by staff". Arive only brings back clients that Arive archived.
-- arive_guid:      Arive's permanent loan GUID (sysGUID). One saved client per Arive loan.
-- arive:           latest loan facts from Arive (status, loan number, amount, price, rate, type, term, purpose, city/zip, dates,
--                  buyer's agent). No borrower email, phone, address or birthday is stored.
alter table public.comparisons add column if not exists archived boolean not null default false;
alter table public.comparisons add column if not exists archived_at timestamptz;
alter table public.comparisons add column if not exists archived_reason text;
alter table public.comparisons add column if not exists arive_guid text;
alter table public.comparisons add column if not exists arive jsonb;
create unique index if not exists comparisons_arive_guid_idx on public.comparisons (arive_guid) where arive_guid is not null;

-- Client link: never shows an archived client, even if sharing was left on.
create or replace function public.get_shared_comparison(token uuid)
returns table (client_name text, title text, data jsonb, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.client_name, c.title,
    case when jsonb_typeof(c.data -> 'calcs') = 'array'
      then jsonb_set(c.data, '{calcs}', coalesce(
        (select jsonb_agg(t) from jsonb_array_elements(c.data -> 'calcs') t
          where coalesce((t ->> 'shared')::boolean, true)), '[]'::jsonb))
      else c.data end,
    c.updated_at
  from public.comparisons c
  where c.share_token = token and c.shared = true and not c.archived;
$$;
revoke all on function public.get_shared_comparison(uuid) from public;
grant execute on function public.get_shared_comparison(uuid) to anon, authenticated;

-- The arive-calculators function signs in as service_role; this project doesn't grant new tables to it automatically.
grant select, insert, update on public.comparisons to service_role;
grant select on public.staff to service_role;
grant usage, select on sequence public.client_code_seq to service_role;

notify pgrst, 'reload schema';
