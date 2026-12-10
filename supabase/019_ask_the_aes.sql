-- Ask the AEs (David 2026-12-10, from the Investor Directory project's note). Staff only. Nothing here is public.
--   ae_contacts: one row per lender: the account executive (AE) from David's Approved Lender List (sent by the Investor Directory
--                through directory-sync, X-Send-Kind: ae_contacts) plus staff fixes typed on lenders.html ("Change AE").
--                The *_staff columns win over the file columns, and a new send never touches them.
--   ae_answers:  what AEs told us (yes / maybe / no + what they said), typed by staff or sent by the Investor Directory
--                (X-Send-Kind: ae_answers). The lender finder AI reads them before picking lenders.
--   ae_asks:     a record of each batch of emails written (reference TMC-yymmdd-XX, scenario, lenders), so replies can be matched.
-- No client names or personal details are stored: emails describe the scenario only.
create table if not exists public.ae_contacts (
  lender text primary key,
  sheet_name text not null default '',
  ae text not null default '',
  email text not null default '',
  phone text not null default '',
  source text not null default '',
  check_note text not null default '',
  ae_staff text,
  email_staff text,
  phone_staff text,
  staff_updated_at timestamptz,
  staff_updated_by text,
  synced_at timestamptz
);
alter table public.ae_contacts enable row level security;
drop policy if exists "staff read ae contacts" on public.ae_contacts;
create policy "staff read ae contacts" on public.ae_contacts for select to authenticated using (public.is_staff());
drop policy if exists "staff edit ae contacts" on public.ae_contacts;
create policy "staff edit ae contacts" on public.ae_contacts for all to authenticated using (public.is_staff()) with check (public.is_staff());
grant select, insert, update on public.ae_contacts to authenticated;
grant all on public.ae_contacts to service_role;

create table if not exists public.ae_answers (
  id bigserial primary key,
  lender text not null,
  verdict text not null default 'maybe' check (verdict in ('yes', 'maybe', 'no')),
  topic text not null default '',
  summary text not null,
  ref text not null default '',
  answered_on date not null default current_date,
  source text not null default 'typed in the lender finder',
  dedupe text generated always as (lower(lender) || '|' || ref || '|' || md5(summary)) stored unique,
  created_at timestamptz not null default now(),
  created_by text
);
alter table public.ae_answers enable row level security;
drop policy if exists "staff read ae answers" on public.ae_answers;
create policy "staff read ae answers" on public.ae_answers for select to authenticated using (public.is_staff());
drop policy if exists "staff edit ae answers" on public.ae_answers;
create policy "staff edit ae answers" on public.ae_answers for all to authenticated using (public.is_staff()) with check (public.is_staff());
grant select, insert, update, delete on public.ae_answers to authenticated;
grant usage on sequence public.ae_answers_id_seq to authenticated;
grant all on public.ae_answers to service_role;
grant usage on sequence public.ae_answers_id_seq to service_role;

create table if not exists public.ae_asks (
  ref text primary key,
  asked_on date not null default current_date,
  subject text not null default '',
  scenario text not null default '',
  question text not null default '',
  lenders text[] not null default '{}',
  created_at timestamptz not null default now(),
  created_by text
);
alter table public.ae_asks enable row level security;
drop policy if exists "staff ae asks" on public.ae_asks;
create policy "staff ae asks" on public.ae_asks for all to authenticated using (public.is_staff()) with check (public.is_staff());
grant select, insert on public.ae_asks to authenticated;
grant all on public.ae_asks to service_role;

notify pgrst, 'reload schema';

-- Check (should list the three tables):
--   select table_name from information_schema.tables where table_schema = 'public' and table_name like 'ae_%';
