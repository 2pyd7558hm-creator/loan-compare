-- Website chat quality tests (David 2026-12-13): runs of made-up visitor conversations against the real website chat,
-- graded for speed, staying on what we do, compliance and answer style. Run by the chat-tests edge function; staff read the
-- results on chat-tests.html. Everything here is made-up test data (no real visitors), but it stays in Supabase, not GitHub,
-- because the results can quote private program details (e.g. a lender name the chat should never have said).
-- Run once in the SQL editor. Needs the pg_cron and pg_net extensions (Database > Extensions) for the night-time scheduler.

create table if not exists public.chat_test_runs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid,
  label text not null default '',
  size text not null default 'quick',          -- quick (about 40 conversations) or full (about 200)
  status text not null default 'queued',       -- queued, running, grading, done, stopped, failed
  phase text not null default 'talk',          -- talk, grade_submit, grade_wait, done
  start_after timestamptz,                     -- don't start before this (night runs)
  started_at timestamptz,
  finished_at timestamptz,
  lock_until timestamptz,
  batch_id text,
  cost_cents numeric not null default 0,       -- about what the run has spent on AI so far
  max_cost_cents numeric not null default 800,
  chat_version text not null default '',       -- what the chat function reported (for comparing runs)
  summary jsonb,
  error text
);

create table if not exists public.chat_test_convos (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.chat_test_runs(id) on delete cascade,
  idx int not null,
  persona jsonb not null,                      -- the made-up visitor (segment, facts, style, opener)
  state text not null default 'visitor',       -- visitor (next: the visitor writes), chat (next: the chat answers), done
  pending text,                                -- the visitor's next message, waiting for the chat
  turns jsonb not null default '[]'::jsonb,    -- [{u, reply, message, question, quick, rec, ms, server_ms, ai_calls, scope, show_form, ended, flags}]
  profile jsonb,
  strikes int not null default 0,
  ended_how text,                              -- form, ended, left, max_turns, error
  checks jsonb,                                -- code checks (exact, free)
  grade jsonb,                                 -- the grader's scores and issues
  cost_cents numeric not null default 0,
  updated_at timestamptz not null default now(),
  unique (run_id, idx)
);
create index if not exists chat_test_convos_run_state on public.chat_test_convos (run_id, state);

alter table public.chat_test_runs enable row level security;
alter table public.chat_test_convos enable row level security;
revoke all on public.chat_test_runs, public.chat_test_convos from anon, authenticated;
grant select on public.chat_test_runs, public.chat_test_convos to authenticated;
grant all on public.chat_test_runs, public.chat_test_convos to service_role;
drop policy if exists "staff read test runs" on public.chat_test_runs;
create policy "staff read test runs" on public.chat_test_runs for select to authenticated using (public.is_staff());
drop policy if exists "staff read test convos" on public.chat_test_convos;
create policy "staff read test convos" on public.chat_test_convos for select to authenticated using (public.is_staff());

-- Adds to a run's spend in one step (several conversations finish at once)
create or replace function public.chat_test_add_cost(p_run uuid, p_cents numeric) returns void
language sql security definer set search_path = public as $$
  update public.chat_test_runs set cost_cents = cost_cents + p_cents where id = p_run;
$$;
revoke all on function public.chat_test_add_cost(uuid, numeric) from public, anon, authenticated;
grant execute on function public.chat_test_add_cost(uuid, numeric) to service_role;

-- Night scheduler: every 2 minutes, nudge the runner only when a run is waiting or in progress (no key needed: the
-- runner's "tick" only moves along runs that staff already started, one step at a time).
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('chat-tests-tick') where exists (select 1 from cron.job where jobname = 'chat-tests-tick');
select cron.schedule('chat-tests-tick', '*/2 * * * *', $$
  select net.http_post(url := 'https://qrtyewmkarwtphcoqlko.supabase.co/functions/v1/chat-tests',
    headers := '{"Content-Type": "application/json"}'::jsonb, body := '{"action": "tick"}'::jsonb)
  where exists (select 1 from public.chat_test_runs where status in ('queued', 'running', 'grading')
    and coalesce(start_after, now()) <= now());
$$);
