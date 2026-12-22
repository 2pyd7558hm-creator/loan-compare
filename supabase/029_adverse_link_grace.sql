-- Adverse and funded clients keep their link for 60 days (David 2026-12-22). Run once in the Supabase SQL editor. Safe to run again.
-- Run BEFORE deploying the matching arive-calculators function.
--
-- link_off_at: when an archived client's link stops working. Set by arive-calculators when Arive marks a loan funded, adverse,
-- withdrawn, denied etc. and the link was on. Empty = no grace period (an archived client's link is off).
alter table public.comparisons add column if not exists link_off_at timestamptz;

-- Client link: an archived client's link works only until link_off_at.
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
  where c.share_token = token and c.shared = true and (not c.archived or c.link_off_at > now());
$$;
revoke all on function public.get_shared_comparison(uuid) from public;
grant execute on function public.get_shared_comparison(uuid) to anon, authenticated;

-- Every hour: switch sharing off where the 60 days are up, so the link's chat and tools stop too.
select cron.schedule('adverse-links-off', '17 * * * *',
  $$update public.comparisons set shared = false where archived and shared and link_off_at <= now()$$);

notify pgrst, 'reload schema';

-- How many clients Arive has archived, by status (no names)
select archived_reason, count(*), count(*) filter (where (arive ->> 'sharedBeforeArchive')::boolean) as link_was_on, max(archived_at) as latest
from public.comparisons where archived group by 1;
