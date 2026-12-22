-- Agent photo from a link (David 2026-12-22): Agent pages can fetch a headshot from the agent's own website or brokerage
-- page. Staff tick "Agent OK'd this photo" first; we keep where it came from and when it was OK'd.
-- Run once in the Supabase SQL editor (paste all of it, click Run). Safe to run again.
alter table public.partner_agents add column if not exists photo_source text;
alter table public.partner_agents add column if not exists photo_ok_at timestamptz;
notify pgrst, 'reload schema';
