-- Real website chat conversations (David 2026-12-17: "Yes that's perfect"), saved privately so real chats can be graded
-- and weak answers turned into new tests. One row per chat turn: what the visitor typed (emails, phone numbers and SSNs
-- removed, the first name kept as {name}, the same scrubbing chat.html already does before anything reaches the AI), the
-- chat's reply, and a few profile fields (goal, state, credit range). No internet addresses, no contact details.
-- Staff read only (the website chat writes with the service key). Kept 90 days: each new turn clears out older ones.
-- Never in GitHub: the data lives only in Supabase.
create table if not exists public.chat_logs (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  session_id text not null,
  turn int not null default 1,
  page text not null default '',
  visitor text not null default '',
  reply text not null default '',
  quick jsonb not null default '[]',
  card text not null default '',
  facts jsonb not null default '{}',
  showed_form boolean not null default false,
  ms int,
  error text not null default ''
);
create index if not exists chat_logs_session on public.chat_logs (session_id, turn);
create index if not exists chat_logs_created on public.chat_logs (created_at desc);
alter table public.chat_logs enable row level security;
drop policy if exists "staff read chat logs" on public.chat_logs;
create policy "staff read chat logs" on public.chat_logs for select to authenticated using (public.is_staff());
grant select on public.chat_logs to authenticated;
grant all on public.chat_logs to service_role;
grant usage on sequence public.chat_logs_id_seq to service_role;

create or replace function public.chat_logs_trim() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.chat_logs where created_at < now() - interval '90 days';
  return null;
end $$;
drop trigger if exists chat_logs_trim on public.chat_logs;
create trigger chat_logs_trim after insert on public.chat_logs for each statement execute function public.chat_logs_trim();
revoke all on function public.chat_logs_trim() from public, anon, authenticated;

notify pgrst, 'reload schema';

-- Looking back: one line per chat, newest first
-- select session_id, min(created_at) as started, count(*) as turns, bool_or(showed_form) as offered_form,
--        max(facts->>'goal') as goal, max(facts->>'state') as state
-- from chat_logs group by session_id order by started desc;
