-- "Ask about your plan" (David 2026-12-16): on a client's private link, the client can ask the AI questions about
-- the plan on their screen. Each question and answer is kept here so Stephanie can follow up: the questions are
-- added to the view email she already gets, and staff see them under Client views in the workspace.
--
-- Only the draft-reader function (with the service role) writes here. No internet address or contact details are kept.
-- Questions are removed with the client, and automatically after 18 months.
--
-- Run once in the Supabase SQL editor (paste all of it, click Run). Safe to run again.

create table if not exists public.plan_questions (
  id uuid primary key default gen_random_uuid(),
  comparison_id uuid not null references public.comparisons(id) on delete cascade,
  visitor text,                 -- random code made up by the client's browser (same as comparison_views.visitor)
  tab text,                     -- the calculator tab they were looking at
  question text not null,
  answer text,
  follow_up text,               -- a short note for Stephanie, when the question shows something worth following up
  created_at timestamptz not null default now(),
  notified_at timestamptz       -- when it went out in a view email
);
create index if not exists plan_questions_cmp_idx on public.plan_questions (comparison_id, created_at desc);
create index if not exists plan_questions_day_idx on public.plan_questions (created_at);
alter table public.plan_questions enable row level security;

drop policy if exists "staff read plan questions" on public.plan_questions;
create policy "staff read plan questions" on public.plan_questions
  for select to authenticated using (public.is_staff());

revoke all on public.plan_questions from anon, authenticated;
grant select on public.plan_questions to authenticated;
grant all on public.plan_questions to service_role;
