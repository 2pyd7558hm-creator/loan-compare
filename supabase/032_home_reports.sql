-- The home report (David 2026-12-21): the page a past client opens each month, home-report.html#<token>, and Stephanie's
-- list, home-reports.html. Replaces HomeBot when it's ready.
--
-- MADE-UP CLIENTS ONLY for now: the "samples_only" rule below refuses any row that isn't a sample. Remove it only after David
-- approves the client data safety plan (two-step sign-in, daily backups) and a home value source.
--
-- The page has no sign-in. Its private link carries a random token, and it can only reach its own row through the two
-- functions here. Nothing sends email from this.
--
-- Run once in the Supabase SQL editor (paste all of it, click Run). Safe to run again: samples keep what was tried on them.

create table if not exists public.home_reports (
  id uuid primary key default gen_random_uuid(),
  token uuid not null unique default gen_random_uuid(),
  sample boolean not null default true,
  sample_key text unique,
  first_name text not null check (length(first_name) between 1 and 60),
  last_initial text not null default '' check (length(last_initial) <= 2),
  street text not null check (length(street) <= 120),
  facts jsonb not null,                       -- price, loan, rate, dates, value, nearby sales (see home-report-math.js)
  state jsonb not null default '{}'::jsonb,   -- what the client tried, saved or told us
  review text check (review in ('ok', 'skip')),  -- Stephanie's answer when an odd value waits for her
  page_on boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.home_reports drop constraint if exists samples_only;
alter table public.home_reports add constraint samples_only check (sample);

create table if not exists public.home_report_events (
  id bigint generated always as identity primary key,
  report_id uuid not null references public.home_reports(id) on delete cascade,
  kind text not null,
  detail text check (length(detail) <= 40),
  created_at timestamptz not null default now()
);
create index if not exists home_report_events_report on public.home_report_events (report_id, created_at desc);

alter table public.home_reports enable row level security;
alter table public.home_report_events enable row level security;
drop policy if exists "staff manage home reports" on public.home_reports;
create policy "staff manage home reports" on public.home_reports for all to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists "staff read home report events" on public.home_report_events;
create policy "staff read home report events" on public.home_report_events for select to authenticated using (public.is_staff());
revoke all on public.home_reports, public.home_report_events from anon, authenticated;
grant select, insert, update, delete on public.home_reports to authenticated;
grant select on public.home_report_events to authenticated;
grant all on public.home_reports, public.home_report_events to service_role;

-- The page's one read
create or replace function public.home_report(p_token uuid)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('first_name', first_name, 'street', street, 'facts', facts, 'state', state, 'sample', sample)
  from public.home_reports where token = p_token and page_on;
$$;

-- The page's one write: one thing the client did. Only these kinds, only these shapes; anything else is refused.
create or replace function public.home_report_save(p_token uuid, p_kind text, p_value text default null)
returns json language plpgsql security definer set search_path = public as $$
declare r public.home_reports; s jsonb; n numeric; today int;
begin
  select * into r from public.home_reports where token = p_token and page_on for update;
  if not found then return json_build_object('error', 'gone'); end if;
  select count(*) into today from public.home_report_events where report_id = r.id and created_at > now() - interval '1 day';
  if today >= 200 then return json_build_object('error', 'limit'); end if;
  s := r.state;
  if p_kind in ('value', 'balance', 'extra', 'plan') then
    if p_value is null or p_value !~ '^-?[0-9]{1,8}$' then return json_build_object('error', 'bad'); end if;
    n := p_value::numeric;
    if p_kind = 'value' and n between -10 and 10 then s := s || jsonb_build_object('adj', n);
    elsif p_kind = 'balance' and n between 0 and 20000000 then
      s := case when n = 0 then s - 'bal' - 'bal_at' else s || jsonb_build_object('bal', n, 'bal_at', to_char(now() at time zone 'America/Denver', 'YYYY-MM-DD')) end;
    elsif p_kind = 'extra' and n between 0 and 5000 then s := s || jsonb_build_object('extra', n);
    elsif p_kind = 'plan' and n between 0 and 5000 then
      s := case when n = 0 then s - 'plan' - 'plan_at' else s || jsonb_build_object('plan', n, 'extra', n, 'plan_at', to_char(now() at time zone 'America/Denver', 'YYYY-MM-DD')) end;
    else return json_build_object('error', 'bad'); end if;
  elsif p_kind = 'answer' and p_value in ('stay', 'project', 'move', 'curious') then s := s || jsonb_build_object('answer', p_value);
  elsif p_kind = 'often' and p_value in ('monthly', 'quarterly', 'twice', 'stop') then s := s || jsonb_build_object('often', p_value);
  elsif p_kind = 'sold' and p_value in ('yes', 'no') then s := s || jsonb_build_object('sold', p_value = 'yes');
  elsif p_kind = 'visit' and p_value in ('phone', 'computer') then null;
  elsif p_kind = 'contact' and p_value in ('text', 'call', 'keep-or-sell') then null;
  else return json_build_object('error', 'bad'); end if;
  insert into public.home_report_events (report_id, kind, detail) values (r.id, p_kind, p_value);
  update public.home_reports set state = s, updated_at = now() where id = r.id;
  return json_build_object('ok', true);
end $$;
revoke all on function public.home_report(uuid) from public;
revoke all on function public.home_report_save(uuid, text, text) from public;
grant execute on function public.home_report(uuid) to anon, authenticated;
grant execute on function public.home_report_save(uuid, text, text) to anon, authenticated;

-- Made-up clients. Streets, sales and numbers are examples.
insert into public.home_reports (sample_key, first_name, last_initial, street, facts, state) values
('jane', 'Jane', 'D', '123 Main St', '{"st":"CO","price":450000,"loan":360000,"rate":3.125,"years":30,"bought":"2021-12-10","first_pay":"2022-02-01","asof":"2027-01-01","value":612000,"last_value":610000,"low":581000,"high":643000,"values":[450000,486000,507000,548000,583000,612000],"sold":[{"st":"Elm St","beds":4,"price":598000,"days":12},{"st":"Oak Ct","beds":3,"price":575000,"days":21},{"st":"Main St","beds":4,"price":634000,"days":9}]}', '{"extra":200}'),
('dana', 'Dana', 'W', '48 Larkspur Ln', '{"st":"CO","price":520000,"loan":416000,"rate":2.875,"years":30,"bought":"2020-10-15","first_pay":"2020-12-01","asof":"2027-01-01","value":688000,"last_value":693000,"low":654000,"high":722000,"values":[528000,601000,655000,648000,671000,690000,688000],"sold":[{"st":"Larkspur Ln","beds":4,"price":679000,"days":34},{"st":"Aster Way","beds":4,"price":701000,"days":28},{"st":"Sage Ct","beds":3,"price":642000,"days":41}]}', '{"plan":300,"extra":300,"plan_at":"2026-04-12"}'),
('marcus', 'Marcus', 'B', '9 Juniper Ct', '{"st":"CO","price":450000,"loan":405000,"rate":6.375,"years":30,"bought":"2025-12-18","first_pay":"2026-02-01","asof":"2027-01-01","mi":"conv","value":463500,"last_value":462000,"low":440000,"high":487000,"sold":[{"st":"Juniper Ct","beds":3,"price":459000,"days":17},{"st":"Birch St","beds":3,"price":471000,"days":14}]}', '{}'),
('rivera', 'Ana', 'R', '2210 Prairie Ave', '{"st":"CO","price":565000,"loan":480000,"rate":7.99,"years":30,"bought":"2023-10-20","first_pay":"2023-12-01","asof":"2027-01-01","value":602000,"last_value":601000,"low":572000,"high":632000,"values":[566000,574000,589000,602000],"sold":[{"st":"Prairie Ave","beds":4,"price":610000,"days":19},{"st":"Kite Dr","beds":4,"price":594000,"days":25}]}', '{}'),
('tom', 'Tom', 'K', '77 Harbor Rd', '{"st":"NH","asof":"2027-01-01","value":540000,"last_value":538000,"low":513000,"high":567000,"sold":[{"st":"Harbor Rd","beds":3,"price":529000,"days":15}]}', '{}'),
('lee', 'Lee', 'S', '315 Pecan St', '{"st":"TX","price":390000,"loan":312000,"rate":3.5,"years":30,"bought":"2020-02-28","first_pay":"2020-04-01","asof":"2027-01-01","value":498000,"last_value":497000,"low":473000,"high":523000,"values":[389000,392000,451000,489000,480000,485000,492000,498000],"sold":[{"st":"Pecan St","beds":3,"price":489000,"days":22}]}', '{}'),
('sam', 'Sam', 'P', '640 Ridge Rd', '{"st":"CO","price":610000,"loan":488000,"rate":6.625,"years":30,"bought":"2026-05-08","first_pay":"2026-07-01","asof":"2027-01-01","value":524600,"low":472000,"high":577000,"sold":[]}', '{}')
on conflict (sample_key) do update set facts = excluded.facts, street = excluded.street, first_name = excluded.first_name, last_initial = excluded.last_initial;

notify pgrst, 'reload schema';
