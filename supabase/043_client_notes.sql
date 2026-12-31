-- Staff notes on a client (David 2026-12-31): dated notes David and Stephanie add to a client's file, for anyone who isn't in the
-- CRM yet. Shown in the "Notes" drop-down of the client's file in workspace.html (client-notes.js).
--
-- Staff only. Its own table, so nothing a client link loads (comparisons.data, get_shared_comparison) ever holds a note.
-- The database fills in who wrote it and when; the page can only send the words. Notes go when the client is deleted.
--
-- Run once in the Supabase SQL editor (paste all of it, click Run). Safe to run again.

create table if not exists public.client_notes (
  id uuid primary key default gen_random_uuid(),
  comparison_id uuid not null references public.comparisons(id) on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 5000),
  author text not null default coalesce(auth.jwt() ->> 'email', ''),
  created_at timestamptz not null default now(),
  edited_by text,
  edited_at timestamptz
);
create index if not exists client_notes_cmp_idx on public.client_notes (comparison_id, created_at desc);
alter table public.client_notes enable row level security;

create or replace function public.client_notes_touch()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.body is distinct from old.body then new.edited_at = now(); new.edited_by = coalesce(auth.jwt() ->> 'email', ''); end if;
  return new;
end; $$;
drop trigger if exists client_notes_touch on public.client_notes;
create trigger client_notes_touch before update on public.client_notes for each row execute function public.client_notes_touch();

drop policy if exists "staff read client notes" on public.client_notes;
create policy "staff read client notes" on public.client_notes for select to authenticated using (public.is_staff());
drop policy if exists "staff add client notes" on public.client_notes;
create policy "staff add client notes" on public.client_notes for insert to authenticated with check (public.is_staff());
drop policy if exists "staff edit client notes" on public.client_notes;
create policy "staff edit client notes" on public.client_notes for update to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists "staff remove client notes" on public.client_notes;
create policy "staff remove client notes" on public.client_notes for delete to authenticated using (public.is_staff());

revoke all on public.client_notes from anon, authenticated;
grant select, delete on public.client_notes to authenticated;
grant insert (comparison_id, body) on public.client_notes to authenticated;
grant update (body) on public.client_notes to authenticated;

notify pgrst, 'reload schema';
