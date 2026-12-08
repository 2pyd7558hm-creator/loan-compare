-- One client panel (2026-12-08): each client keeps its own workspace assistant conversation.
-- Staff only: get_shared_comparison returns client_name, title, data and updated_at, so this never reaches a client's link.
alter table public.comparisons add column if not exists assistant_log jsonb;
notify pgrst, 'reload schema';
