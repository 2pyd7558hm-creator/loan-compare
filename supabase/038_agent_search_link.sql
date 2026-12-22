-- Agent's own home search link (David 2026-12-22): optional; the agent page shows "Search homes with <first name>".
-- Run once in the Supabase SQL editor (paste all of it, click Run). Safe to run again.
alter table public.partner_agents add column if not exists search_url text;
alter table public.partner_agents drop constraint if exists partner_agents_search_url_https;
alter table public.partner_agents add constraint partner_agents_search_url_https
  check (search_url is null or (search_url ~ '^https://[^\s/]+\.[^\s]+$' and length(search_url) <= 300));

create or replace function public.partner_page(p_slug text, p_count boolean default true)
returns json language plpgsql security definer set search_path = public as $$
declare r public.partner_agents;
begin
  select * into r from public.partner_agents where slug = lower(p_slug) and page_on;
  if not found then return null; end if;
  if p_count then update public.partner_agents set visits = visits + 1 where id = r.id; end if;
  return json_build_object('slug', r.slug, 'name', r.name, 'broker', r.broker, 'phone', r.phone, 'license', r.license, 'photo', r.photo, 'search_url', r.search_url);
end $$;
revoke all on function public.partner_page(text, boolean) from public;
grant execute on function public.partner_page(text, boolean) to anon, authenticated;
notify pgrst, 'reload schema';
