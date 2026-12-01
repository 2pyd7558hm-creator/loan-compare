-- Private copy of the lender program directory for the chat's product check, plus matches on website leads.
-- The data itself is NOT in this repo (the repo is public). It is loaded separately into lender_directory (id 'programs').
-- Row level security is on with no policies, so only the server (service key) can read it: not the website, not signed-in staff pages.
create table if not exists public.lender_directory (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.lender_directory enable row level security;
revoke all on public.lender_directory from anon, authenticated;

-- Programs that may fit, saved with each website lead for Stephanie (staff-only leads page)
alter table public.web_leads add column if not exists product_matches jsonb;
